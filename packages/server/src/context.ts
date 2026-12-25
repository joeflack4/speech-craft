/** Turns what the player sees into the summary and candidate list the agent chooses from. */
import {
  B, biomeAt, blockName, forwardFromYaw, raycast,
  type Candidate, type PlayerView, type Vec3, isLog,
} from '@speech-craft/shared';
import type { PipTurn } from './features/pip';
import type { GameState, WorldObject } from './state';

export interface TurnContext {
  summary: string;
  candidates: Candidate[];
  view: PlayerView;
  places: Map<string, Vec3>;
  objects: Map<string, WorldObject>;
  /** For the random parts of what gets built, so that a preview and the build come out the same. */
  seed?: number;
  /** What the player said, for requests that name several things. Set by features/pip.ts. */
  said?: string;
  /** Fighting and crafting, set by features/pip.ts. */
  pip?: PipTurn;
}

const REACH = 64;

export function timeName(t: number): string {
  if (t < 0.22 || t > 0.82) return 'night';
  if (t < 0.4) return 'morning';
  if (t < 0.68) return 'midday';
  return 'sunset';
}

/** The closest dry spot right next to water, if there is water within reach. */
function findShore(state: GameState, px: number, pz: number): Vec3 | undefined {
  const wet = (x: number, z: number) => state.get(x, state.ground(x, z), z) === B.water;
  for (let r = 2; r <= 28; r += 2) {
    for (let dx = -r; dx <= r; dx += 2) {
      for (let dz = -r; dz <= r; dz += 2) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const x = px + dx;
        const z = pz + dz;
        if (!wet(x, z)) continue;
        // Step back toward the player until on dry land, then a little more to leave room.
        const len = Math.hypot(dx, dz);
        for (let back = 2; back <= len; back++) {
          const lx = Math.round(x - (dx / len) * back);
          const lz = Math.round(z - (dz / len) * back);
          if (!wet(lx, lz)) {
            const bx = Math.round(lx - (dx / len) * 2);
            const bz = Math.round(lz - (dz / len) * 2);
            return [bx, state.ground(bx, bz) + 1, bz];
          }
        }
      }
    }
  }
  return undefined;
}

export function buildContext(state: GameState, view: PlayerView, speaker: string): TurnContext {
  const [px, py, pz] = view.pos;
  const [fx, fz] = forwardFromYaw(view.yaw);
  const places = new Map<string, Vec3>();
  const objects = new Map<string, WorldObject>();
  const candidates: Candidate[] = [];
  const dist = (p: Vec3) => Math.round(Math.hypot(p[0] + 0.5 - px, p[2] + 0.5 - pz));

  const ground = (x: number, z: number): Vec3 => [Math.floor(x), state.ground(Math.floor(x), Math.floor(z)) + 1, Math.floor(z)];
  const addPlace = (id: string, label: string, pos: Vec3, focused = false) => {
    places.set(id, pos);
    candidates.push({ id, refType: 'place', label, focused, distance: dist(pos), meta: { position: pos } });
  };

  // What is under the crosshair. Recompute from the view; only trust the client's hit if it is within reach.
  const eye: Vec3 = [px, py + 1.62, pz];
  const dir: Vec3 = [-Math.sin(view.yaw) * Math.cos(view.pitch), Math.sin(view.pitch), -Math.cos(view.yaw) * Math.cos(view.pitch)];
  const clientHit = view.hit && Math.hypot(view.hit.block[0] - px, view.hit.block[2] - pz) <= REACH ? view.hit : null;
  const hit = clientHit ?? raycast(state.world, eye, dir, REACH);

  const ahead = ground(px + fx * 7, pz + fz * 7);
  addPlace('place:crosshair', 'where the player is pointing', hit ? [hit.adjacent[0], hit.adjacent[1], hit.adjacent[2]] : ahead, true);
  addPlace('place:player', 'where the player stands', ground(px, pz));
  addPlace('place:ahead', 'a few steps in front of the player', ahead);
  addPlace('place:left', "to the player's left", ground(px + fz * 7 + fx * 3, pz - fx * 7 + fz * 3));
  addPlace('place:right', "to the player's right", ground(px - fz * 7 + fx * 3, pz + fx * 7 + fz * 3));
  addPlace('place:behind', 'behind the player', ground(px - fx * 7, pz - fz * 7));

  const shore = findShore(state, Math.floor(px), Math.floor(pz));
  if (shore) addPlace('place:water', 'by the water', shore);

  const addObject = (obj: WorldObject, focused: boolean) => {
    if (objects.has(obj.id)) return;
    objects.set(obj.id, obj);
    const centre: Vec3 = [(obj.min[0] + obj.max[0]) / 2, (obj.min[1] + obj.max[1]) / 2, (obj.min[2] + obj.max[2]) / 2];
    const d = dist(centre);
    const who = obj.natural ? '' : obj.by === speaker ? ' you built' : ' the helper built';
    candidates.push({
      id: obj.id, refType: 'object', focused, distance: d,
      label: `${obj.natural ? 'a' : 'the'} ${obj.name}${who}, ${d} blocks away`,
      meta: { position: centre, kind: obj.kind, name: obj.name, last: obj.id === state.lastBy.get(speaker) },
    });
    // A spot beside it, on the side facing the player.
    const half = Math.max(obj.max[0] - obj.min[0], obj.max[2] - obj.min[2]) / 2 + 4;
    const rx = -fz;
    const rz = fx;
    places.set(`place:near:${obj.id}`, ground(centre[0] + rx * half, centre[2] + rz * half));
    candidates.push({
      id: `place:near:${obj.id}`, refType: 'place', label: `next to the ${obj.name}`, distance: d,
      meta: { position: places.get(`place:near:${obj.id}`) },
    });
  };

  const focused = hit ? state.objectAt(hit.block) : undefined;
  if (focused) addObject(focused, true);

  const nearby = [...state.objects.values()]
    .map((o) => ({ o, d: dist([o.center[0], 0, o.center[1]]) }))
    .filter((n) => n.d <= 40)
    .sort((a, b) => a.d - b.d)
    .slice(0, 8);
  for (const n of nearby) addObject(n.o, false);
  // "It" still has to be on the list after walking away from it.
  const mine = state.objects.get(state.lastBy.get(speaker) ?? '');
  if (mine) addObject(mine, false);

  // Natural trees close by.
  const trunks: { x: number; y: number; z: number; d: number }[] = [];
  for (let x = Math.floor(px) - 20; x <= px + 20; x++) {
    for (let z = Math.floor(pz) - 20; z <= pz + 20; z++) {
      const y = state.ground(x, z) + 1;
      if (isLog(state.get(x, y, z))) trunks.push({ x, y, z, d: Math.hypot(x - px, z - pz) });
    }
  }
  let trees = 0;
  for (const t of trunks.sort((a, b) => a.d - b.d)) {
    if (trees >= 4) break;
    const tree = state.treeAt([t.x, t.y, t.z]);
    if (tree?.natural && !objects.has(tree.id)) { addObject(tree, false); trees++; }
  }

  const looking = focused ? `a ${focused.name}` : hit ? `${blockName(state.get(...hit.block)).toLowerCase()} ${dist(hit.block)} blocks away` : 'the sky';
  const names = [...objects.values()].slice(0, 5).map((o) => o.name);
  const last = state.lastObjectId ? state.objects.get(state.lastObjectId) : undefined;
  const summary = [
    `The player is in a ${biomeAt(state.seed, Math.floor(px), Math.floor(pz), state.gen)} area. It is ${timeName(state.time)}${state.weatherOn && state.weather.kind !== 'clear' ? `, with ${state.weather.kind === 'storm' ? 'a storm' : 'rain or snow'}` : ''}.`,
    `They are looking at ${looking}.`,
    names.length ? `Nearby: ${names.join(', ')}.` : 'Nothing has been built nearby.',
    last ? `The helper's last build was a ${last.name}.` : '',
  ].filter(Boolean).join(' ');

  return { summary, candidates, view, places, objects };
}
