/**
 * Villagers: who lives in each village, when they are about, how they walk, and what they say when somebody uses them.
 * The server decides all of it; no model is called. The numbers are in the shared file. They aren't saved: the same
 * village always has the same folk, made again when somebody comes by.
 */
import {
  B, BLOCKS, VILLAGER, VILLAGERS, VILLAGER_LOOKS, VILLAGER_NAMES, VILLAGER_VOICES, VILLAGER_WAYS, bodyBumps, entityKind, hash, isWet, placesNear, type Place, type Vec3,
} from '@speech-craft/shared';
import { standAt, walkTo } from '../creature-path';
import { isNight } from '../darkness';
import type { Entity, Game, GamePlayer } from '../game';
import { registerBehaviour, registerSystem } from '../hooks';

/** Every random choice goes through here, so tests can fix it. */
export const villagerDice = { roll: (): number => Math.random() };

/** Where to stroll to, from the middle of a village: along the paths and between the houses, never the well or a garden. */
const SPOTS: readonly (readonly [number, number])[] = [
  [-12, 0], [-6, 0], [6, 0], [12, 0], [-9, -3], [9, -3], [-9, 3], [9, 3], [-5, -4], [5, -4], [-5, 4], [5, 4], [-4, -7], [4, 7], [-5, 13], [5, 13], [-4, -14], [4, 14],
];
/** The four houses: their middles, and the step before each door. */
const HOUSES: readonly (readonly [number, number])[] = [[-9, -8], [9, -8], [-9, 8], [9, 8]];
/** Seconds they stand and face whoever spoke to them. */
const CHAT = 4;
/** Who hears what one says, and how close somebody is waited for. */
const HEARD = 24;
const WAIT = 3;

interface Home { village: Place; index: number }
const homeOf = (e: Entity) => e.memory.home as Home | undefined;
const all = (game: Game) => game.entities.filter((e) => e.kind === VILLAGER);
const flat = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);
/** How far (x, z) is from the edge of a village. */
const away = ({ box: [x0, z0, x1, z1] }: Place, x: number, z: number) => Math.hypot(Math.max(x0 - x, 0, x - x1 - 1), Math.max(z0 - z, 0, z - z1 - 1));

/** How many live there. The same for the same village of the same world. */
export const folkOf = (seed: number, p: Place): number => VILLAGERS.few + Math.floor(hash(seed + 700, p.x, p.z) * (VILLAGERS.most - VILLAGERS.few + 1));

/** Who the i-th of them is. No two of one village share a name, a look (up to the number of looks) or a voice. */
export function who(seed: number, p: Place, i: number): { name: string; look: number; voice: number } {
  const pick = (salt: number, of: number) => (Math.floor(hash(seed + salt, p.x, p.z) * of) + i) % of;
  return { name: VILLAGER_NAMES[pick(701, VILLAGER_NAMES.length)], look: pick(702, VILLAGER_LOOKS.length), voice: (Math.floor(hash(seed + 703, p.x, p.z) * VILLAGER_VOICES) + i * 3) % VILLAGER_VOICES };
}

const wet = (game: Game, x: number, y: number, z: number) => [y, y - 0.6, y - 1.2].some((up) => isWet(game.getBlock(Math.floor(x), Math.floor(up), Math.floor(z))));

/** The height of dry ground to stand on at (x, z), about height `y`, with room for somebody. */
function footing(game: Game, x: number, y: number, z: number): number | undefined {
  const def = entityKind(VILLAGER)!;
  const at = standAt(game, x, z, y, def);
  return at === null || wet(game, x, at, z) || bodyBumps(game.state.get, [x, at, z], def.width, def.height) ? undefined : at;
}

const doorstep = (p: Place, i: number): Vec3 => {
  const [x, z] = HOUSES[i % HOUSES.length];
  // A second one of the same house stands beside the first.
  return [p.x + x + 0.5 + Math.floor(i / HOUSES.length), p.y + 1, p.z + z - Math.sign(z) * 4 + 0.5];
};
const indoors = (p: Place, i: number): Vec3 => {
  const [x, z] = HOUSES[i % HOUSES.length];
  return [p.x + x + 0.5 + Math.floor(i / HOUSES.length), p.y + 1, p.z + z + 0.5];
};
/** Whether their door is open, so that they can walk in. They never open or shut one themselves. */
const doorOpen = (game: Game, p: Place, i: number): boolean => {
  const [x, z] = HOUSES[i % HOUSES.length];
  const [bx, by, bz] = [p.x + x, p.y + 1, p.z + z - Math.sign(z) * 3];
  const b = game.getBlock(bx, by, bz);
  return b === B.air || !!BLOCKS[b]?.shape?.open;
};

/** A place to appear: by their own door at night, anywhere along the paths by day. */
function spawnSpot(game: Game, p: Place, i: number): Vec3 | undefined {
  const tries: [number, number][] = [];
  if (isNight(game.state.time)) { const [x, , z] = doorstep(p, i); tries.push([x, z]); }
  const first = Math.floor(villagerDice.roll() * SPOTS.length);
  for (let n = 0; n < SPOTS.length; n++) { const [dx, dz] = SPOTS[(first + n + i * 3) % SPOTS.length]; tries.push([p.x + dx + 0.5, p.z + dz + 0.5]); }
  const others = all(game);
  for (const [x, z] of tries) {
    const y = footing(game, x, p.y + 1.01, z);
    if (y !== undefined && !others.some((o) => Math.hypot(o.pos[0] - x, o.pos[2] - z) < 1.2)) return [x, y, z];
  }
  return undefined;
}

/** Brings the folk of villages somebody is near, and lets go of those everybody has left. */
function comeAndGo(game: Game): void {
  const { seed, gen } = game.state;
  const about = all(game);
  for (const e of about) {
    const home = homeOf(e);
    if (!home || game.players.every((p) => away(home.village, p.pos[0], p.pos[2]) > VILLAGERS.gone)) game.despawn(e);
  }
  const done = new Set<string>();
  for (const player of game.players) {
    const [x, , z] = player.pos;
    for (const village of placesNear(seed, gen, x, z, VILLAGERS.near + 32)) {
      if (village.kind !== 'village' || done.has(village.id) || away(village, x, z) > VILLAGERS.near) continue;
      done.add(village.id);
      const here = new Set(all(game).map((e) => homeOf(e)!).filter((h) => h.village.id === village.id).map((h) => h.index));
      for (let i = 0; i < folkOf(seed, village); i++) {
        if (here.has(i) || all(game).length >= VILLAGERS.world) continue;
        const at = spawnSpot(game, village, i);
        if (!at) continue;
        const { name, look, voice } = who(seed, village, i);
        const made = game.spawn(VILLAGER, at, { yaw: villagerDice.roll() * Math.PI * 2, state: { name, look, voice } });
        if (made) made.memory.home = { village, index: i } satisfies Home;
      }
    }
  }
}

/** Walks on, but stops short of water and of any drop of more than a block. */
function stroll(game: Game, e: Entity, to: Vec3): boolean {
  walkTo(game, e, to, e.def.speed);
  const [vx, vz] = e.walk;
  const speed = Math.hypot(vx, vz);
  if (!speed || !e.onGround) return true;
  const ahead = e.def.width / 2 + 0.3;
  const [x, z] = [e.pos[0] + (vx / speed) * ahead, e.pos[2] + (vz / speed) * ahead];
  const y = standAt(game, x, z, e.pos[1], e.def);
  if (y === null ? bodyBumps(game.state.get, [x, e.pos[1], z], e.def.width, e.def.height) : y > e.pos[1] - 1.05 && !wet(game, x, y, z)) return true;
  e.walk = [0, 0];
  return false;
}

function think(e: Entity, game: Game): void {
  const home = homeOf(e);
  if (!home) return;
  const { village, index } = home;
  const m = e.memory;
  const [x, y, z] = e.pos;
  const swimming = isWet(game.getBlock(Math.floor(x), Math.floor(y + 0.2), Math.floor(z)));
  if (!swimming && e.onGround) m.dry = [x, y, z];
  // Somebody is talking to them.
  const talker = m.talk && e.age < m.talk.until ? game.players.find((p) => p.name === m.talk.name) : undefined;
  if (talker) return game.face(e, talker.pos);
  if (swimming && m.dry) return game.moveToward(e, m.dry);
  // They wait for somebody right beside them, so that a passer-by can say hello.
  const beside = game.alive.find((p) => flat(p.pos, e.pos) < WAIT && Math.abs(p.pos[1] - e.pos[1]) < 2);
  if (beside) return game.face(e, beside.pos);
  const night = isNight(game.state.time);
  if (night) {
    const goal = doorOpen(game, village, index) ? indoors(village, index) : doorstep(village, index);
    if (flat(e.pos, goal) > 0.5) { stroll(game, e, goal); return; }
    return game.face(e, [village.x + 0.5, y, village.z + 0.5]);
  }
  if (e.age >= (m.turnAt ?? 0)) {
    m.turnAt = e.age + 6 + villagerDice.roll() * 8;
    const [dx, dz] = SPOTS[Math.floor(villagerDice.roll() * SPOTS.length)];
    // Some of the time they stand about.
    m.goal = villagerDice.roll() < 0.3 ? undefined : [village.x + dx + 0.5, village.y + 1, village.z + dz + 0.5];
  }
  if (m.goal && flat(e.pos, m.goal) > 0.5 && !stroll(game, e, m.goal)) m.goal = undefined;
}

/** Nudges apart those standing in each other. */
function spread(game: Game): void {
  const list = all(game);
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const [a, b] = [list[i], list[j]];
      const [dx, dz] = [a.pos[0] - b.pos[0], a.pos[2] - b.pos[2]];
      const d = Math.hypot(dx, dz);
      if (d >= 0.7 || Math.abs(a.pos[1] - b.pos[1]) > 1) continue;
      const [ux, uz] = d > 0.01 ? [dx / d, dz / d] : [1, 0];
      a.push = [a.push[0] + ux * 0.2, a.push[1] + uz * 0.2];
      b.push = [b.push[0] - ux * 0.2, b.push[1] - uz * 0.2];
    }
  }
}

// ---------- what they say ----------

/** North is -z. */
function compass(from: Place, to: Place): string {
  const [dx, dz] = [to.x - from.x, to.z - from.z];
  const eighth = Math.round(Math.atan2(dx, -dz) / (Math.PI / 4));
  return ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][(eighth + 8) % 8];
}

function aboutNearby(seed: number, gen: number, village: Place): string[] {
  const seen = new Set<string>();
  return placesNear(seed, gen, village.x, village.z, 400).filter((p) => p.id !== village.id && !seen.has(p.kind) && !!seen.add(p.kind)).map((p) => {
    const d = Math.hypot(p.x - village.x, p.z - village.z);
    const far = d < 120 ? 'a short walk' : d < 260 ? 'a fair walk' : 'a long way';
    const way = `${far} to the ${compass(village, p)}`;
    if (p.kind === 'village') return `${p.name} is ${way}. Friendly people there.`;
    if (p.kind === 'ruins') return `There are old ruins ${way}. Nobody knows who built them.`;
    if (p.kind === 'camp') return `Somebody left a camp ${way}.`;
    if (p.kind === 'mine') return `There is an old mine ${way}. Take a light.`;
    return `They say there is a hidden room ${way}, under a ring of stones.`;
  });
}

/** Everything one of them might say now, the news of the day first. */
export function lines(game: Game, village: Place, index: number): string[] {
  const { seed, gen } = game.state;
  const about = [
    `Welcome to ${village.name}!`,
    `The well is the best spot in ${village.name}.`,
    'We grow our vegetables out by the fences.',
    'The lamps keep the dark things away from here.',
    'Those flags by the way in? We put them up ourselves.',
    'Mine is one of the houses with a wool roof.',
  ];
  const news = game.state.weather.kind !== 'clear' ? ['Wet out. The gardens love it.'] : isNight(game.state.time) ? ['It is late. I am off home soon.', 'The lamps look lovely at night.'] : ['Lovely day for a walk.'];
  const nearby = aboutNearby(seed, gen, village);
  // Turn about, so that each of them starts somewhere else.
  const turn = (list: string[]) => list.map((_, i) => list[(i + index) % list.length]);
  const [mine, far] = [turn(about), turn(nearby)];
  const rest = Array.from({ length: Math.max(mine.length, far.length) }, (_, i) => [mine[i], far[i]]).flat().filter((l): l is string => !!l);
  return [rest[0], ...news, ...rest.slice(1)];
}

function say(game: Game, e: Entity, player: GamePlayer, text: string): void {
  e.memory.talk = { name: player.name, until: e.age + CHAT };
  game.face(e, player.pos);
  const data = { id: e.id, name: e.state.name, text, voice: e.state.voice, way: Math.floor(villagerDice.roll() * VILLAGER_WAYS) };
  for (const p of game.players) if (flat(p.pos, e.pos) <= HEARD) game.tell('villagers:say', data, p);
}

function use(e: Entity, game: Game, player: GamePlayer): void {
  const home = homeOf(e);
  // A moment between, so that a held button doesn't set them chattering.
  if (!home || e.age < (e.memory.saidAt ?? -9) + 1.2) return;
  e.memory.saidAt = e.age;
  const list = lines(game, home.village, home.index);
  const n = (e.memory.said ??= 0) as number;
  e.memory.said = n + 1;
  say(game, e, player, list[n % list.length]);
}

/** Nothing hurts them. They say so. */
function startled(e: Entity, game: Game, player?: GamePlayer): void {
  if (!player || e.age < (e.memory.hopAt ?? 0)) return;
  e.memory.hopAt = e.age + 3;
  game.jump(e, 5);
  say(game, e, player, 'Hey, careful with that!');
}

registerBehaviour(VILLAGER, { tick: think, interact: use, hurt: (e, game, _amount, by) => startled(e, game, by.player) });

const scratch = (game: Game) => game.scratch('villagers', () => ({ wait: 1 }));
registerSystem({
  id: 'villagers',
  tick(game, dt) {
    spread(game);
    const s = scratch(game);
    if ((s.wait += dt) < 1) return;
    s.wait = 0;
    comeAndGo(game);
  },
});
