/**
 * Furniture in the game: the two halves of beds and wardrobes, things that fall off walls, sitting, sleeping through the
 * night and coming back to your own bed. The server decides who is sitting or lying where.
 */
import { isWet,
  B, BED_REACH, BLOCKS, DIRS, HEIGHT, SEAT_REACH, SLEEP, WARDROBE_TOP, BED_HEAD, bedtime, blockItem, bodyBumps, facingFromYaw, furnitureFacing,
  furnitureOf, furniturePartner, isSeat, onWall, unstick, wallSide, holdsUp, isReplaceable, type Vec3,
} from '@speech-craft/shared';
import { CAPS } from '../caps';
import type { Game, GamePlayer } from '../game';
import { registerClientMessage, registerSystem } from '../hooks';
import { recordOf } from '../inventory';
import { raiding } from './raid';
import { give } from './shaped-blocks';
import { forgetFall } from './survival';

/** After lying down, old positions may still arrive for this long. */
const SETTLE = 1.5;
/** Moving this far is getting up. */
const STIR = 0.7;

export interface Pose {
  kind: 'sit' | 'lie';
  /** The seat, or the foot of the bed. */
  cell: Vec3;
  /** Where the player really is, and is left when they get up. */
  stand: Vec3;
  /** The way the body faces. */
  yaw: number;
  eye: Vec3;
  since: number;
}

interface Night {
  poses: Map<GamePlayer, Pose>;
  agreed: Set<GamePlayer>;
  facing: WeakMap<GamePlayer, number>;
  /** When everyone was last found ready. */
  ready?: number;
  told: string;
}
const nightOf = (game: Game) => game.scratch<Night>('furniture', () => ({ poses: new Map(), agreed: new Set(), facing: new WeakMap(), told: 'null' }));
/** The foot of each player's own bed, by lower-case name. Saved with the world. */
const homes = (game: Game) => game.data<{ beds: Record<string, Vec3> }>('furniture', () => ({ beds: {} })).beds;
export const homeOf = (game: Game, player: GamePlayer): Vec3 | undefined => { const beds = homes(game); const name = player.name.toLowerCase(); return Object.hasOwn(beds, name) ? beds[name] : undefined; };

export const poseOf = (game: Game, player: GamePlayer): Pose | undefined => nightOf(game).poses.get(player);

const hint = (game: Game, player: GamePlayer, text: string) => game.tell('survival:hint', text, player);
const message = (player: GamePlayer, pose?: Pose) => (pose ? { id: player.id, kind: pose.kind, cell: pose.cell, yaw: pose.yaw, eye: pose.eye } : { id: player.id, kind: null });
const flat = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const middle = ([x, y, z]: Vec3): Vec3 => [x + 0.5, y, z + 0.5];
const near = (player: GamePlayer, cell: Vec3, reach: number) => flat(player.pos, middle(cell)) <= reach && Math.abs(player.pos[1] - cell[1]) <= 2.5;
/** The way a body looks when its back is toward `way`. */
const away = (way: number) => Math.atan2(DIRS[way][0], DIRS[way][1]);

/** A free place to stand next to a bed, the nearest one to `from` first. */
export function besideBed(game: Game, foot: Vec3, head: Vec3, from: Vec3 = middle(foot)): Vec3 | undefined {
  const spots: Vec3[] = [];
  for (const [x, y, z] of [foot, head]) {
    for (const [dx, dz] of DIRS) {
      if ([foot, head].some((c) => c[0] === x + dx && c[2] === z + dz)) continue;
      for (const up of [0, -1, 1]) {
        const spot: Vec3 = [x + dx + 0.5, y + up, z + dz + 0.5];
        const floor = bodyBumps(game.state.get, [spot[0], spot[1] - 0.05, spot[2]], 0.6, 0.05);
        if (floor && !bodyBumps(game.state.get, spot, 0.6, 1.8) && !isWet(game.getBlock(x + dx, y + up, z + dz))) { spots.push(spot); break; }
      }
    }
  }
  const off = (s: Vec3) => Math.hypot(s[0] - from[0], s[1] - from[1], s[2] - from[2]);
  return spots.sort((a, b) => off(a) - off(b))[0];
}

/** The two cells of the whole bed that has a part here: foot, then head. */
function bedAt(game: Game, cell: Vec3): [Vec3, Vec3] | undefined {
  const id = game.getBlock(...cell);
  const piece = furnitureOf(id)?.piece;
  if (piece !== 'bed' && piece !== 'bed_head') return undefined;
  const other = furniturePartner(game.state.get, id, cell);
  return other && (piece === 'bed' ? [cell, other] : [other, cell]);
}

const spooky = (game: Game, cell: Vec3) => game.entities.some((e) => e.faction === 'hostile' && !e.def.flies && !e.def.item && !e.def.planted
  && Math.hypot(e.pos[0] - cell[0] - 0.5, e.pos[1] - cell[1], e.pos[2] - cell[2] - 0.5) <= SLEEP.spooky);

function settle(game: Game, player: GamePlayer, pose: Pose): void {
  nightOf(game).poses.set(player, pose);
  game.tell('furniture:pose', message(player, pose));
}

/** Gets a player up, onto a free spot. */
export function getUp(game: Game, player: GamePlayer, why?: string): void {
  const night = nightOf(game);
  const pose = night.poses.get(player);
  if (!pose) return;
  night.poses.delete(player);
  game.tell('furniture:pose', message(player));
  if (why) hint(game, player, why);
  // Something may have been built where they got in.
  if (flat(player.pos, pose.stand) > STIR || !bodyBumps(game.state.get, player.pos, 0.6, 1.8)) return;
  const bed = pose.kind === 'lie' ? bedAt(game, pose.cell) : undefined;
  const pos: Vec3 = (bed && besideBed(game, ...bed, player.pos)) ?? [...player.pos];
  unstick(game.state.get, pos, 0.6, 1.8);
  player.pos = pos;
  forgetFall(player);
  game.send(player, { type: 'teleport', pos });
}

function sit(game: Game, player: GamePlayer, cell: Vec3): void {
  const [x, y, z] = cell;
  if (!near(player, cell, SEAT_REACH)) return hint(game, player, 'Come a little closer to sit there.');
  if ([...nightOf(game).poses].some(([other, p]) => other !== player && String(p.cell) === String(cell))) return hint(game, player, 'Someone is sitting there.');
  if (y + 1 < HEIGHT && bodyBumps(game.state.get, [x + 0.5, y + 1, z + 0.5], 0.5, 0.5)) return hint(game, player, "There's no room to sit there.");
  const id = game.getBlock(...cell);
  let way = furnitureFacing(game.state.get, cell);
  // A bench has no back, so you face whichever side you came from.
  if (furnitureOf(id)!.piece === 'bench') way = way % 2 ? (player.pos[0] > x + 0.5 ? 3 : 1) : (player.pos[2] > z + 0.5 ? 0 : 2);
  settle(game, player, { kind: 'sit', cell, stand: [...player.pos], yaw: away(way), eye: [x + 0.5, y + 1.3, z + 0.5], since: game.clock });
}

function lieDown(game: Game, player: GamePlayer, cell: Vec3): void {
  const bed = bedAt(game, cell);
  if (!bed) return;
  const [foot, head] = bed;
  if (!near(player, foot, BED_REACH) && !near(player, head, BED_REACH)) return hint(game, player, 'Come a little closer to your bed.');
  const spot = besideBed(game, foot, head, player.pos);
  if (!spot) return hint(game, player, "There's no room to get out of this bed. Clear a space beside it.");
  const beds = homes(game);
  beds[player.name.toLowerCase()] = foot;
  // Only where somebody sleeps is forgotten, not the bed.
  if (Object.keys(beds).length > CAPS.names) delete beds[Object.keys(beds)[0]];
  game.markDirty();
  const yours = 'This is your bed now.';
  if (!bedtime(game.state.time)) return hint(game, player, `${yours} You can sleep in it when it gets dark.`);
  if (raiding(game)) return hint(game, player, `${yours} No sleeping while raiders are about!`);
  if (spooky(game, foot)) return hint(game, player, `${yours} Something spooky is too close. Chase it off before you sleep.`);
  if ([...nightOf(game).poses].some(([other, p]) => other !== player && String(p.cell) === String(foot))) return hint(game, player, 'Someone is in that bed already.');
  getUp(game, player);
  player.pos = spot;
  forgetFall(player);
  game.send(player, { type: 'teleport', pos: spot });
  const way = furnitureFacing(game.state.get, foot);
  settle(game, player, { kind: 'lie', cell: foot, stand: [...spot], yaw: away(way), eye: [head[0] + 0.5, head[1] + 1, head[2] + 0.5], since: game.clock });
}

/** Tells everyone who is in bed and who is still up, when that changes. */
function report(game: Game, sleepers: GamePlayer[], waiting: GamePlayer[]): void {
  const night = nightOf(game);
  const data = sleepers.length ? { sleepers: sleepers.map((p) => p.name), waiting: waiting.map((p) => p.name), ids: waiting.map((p) => p.id) } : null;
  const text = JSON.stringify(data);
  if (text === night.told) return;
  night.told = text;
  game.tell('furniture:night', data);
}

function morning(game: Game, sleepers: GamePlayer[]): void {
  game.state.setTime(SLEEP.morning);
  game.broadcast({ type: 'time', time: game.state.time });
  for (const player of sleepers) getUp(game, player);
  nightOf(game).agreed.clear();
  nightOf(game).ready = undefined;
  report(game, [], []);
  game.tell('survival:hint', 'Good morning!');
}

/** Takes down what stood on, or hung from, the block that changed. */
function fall(game: Game, player: GamePlayer, [x, y, z]: Vec3): void {
  const drop = (cell: Vec3, block: number) => {
    game.setBlock(...cell, B.air);
    give(game, player, blockItem(block)!, cell);
  };
  const above = game.getBlock(x, y + 1, z);
  if (furnitureOf(above)?.piece === 'rug' && !holdsUp(game.getBlock(x, y, z))) drop([x, y + 1, z], above);
  for (const [dx, dz] of DIRS) {
    const cell: Vec3 = [x + dx, y, z + dz];
    const block = game.getBlock(...cell);
    const piece = furnitureOf(block)?.piece;
    if (piece && onWall(piece) && wallSide(game.state.get, piece, cell) === undefined) drop(cell, block);
  }
}

registerClientMessage('furniture:up', (game, player) => getUp(game, player));
registerClientMessage('furniture:agree', (game, player) => {
  const night = nightOf(game);
  if ([...night.poses.values()].some((p) => p.kind === 'lie')) night.agreed.add(player);
});
// Sent just before a bed is put down, as the foot's block says nothing about where the head goes.
registerClientMessage('furniture:facing', (game, player, data) => {
  const way = ['n', 'e', 's', 'w'].indexOf((data as { facing?: unknown } | null)?.facing as string);
  if (way >= 0) nightOf(game).facing.set(player, way);
});

const wayOf = (game: Game, player: GamePlayer) => nightOf(game).facing.get(player) ?? ['n', 'e', 's', 'w'].indexOf(facingFromYaw(player.yaw));

registerSystem({
  id: 'furniture',
  // The shaped blocks' rules check the first cell; a bed needs its second one free too.
  allowEdit(game, player, [x, y, z, block]) {
    if (furnitureOf(block)?.piece !== 'bed' || block === game.getBlock(x, y, z)) return;
    const [dx, dz] = DIRS[wayOf(game, player)];
    if (isReplaceable(game.getBlock(x + dx, y, z + dz))) return;
    hint(game, player, 'A bed needs two blocks of space');
    return false;
  },
  edited(game, player, [x, y, z, block], previous) {
    if (block === previous) return;
    const other = furniturePartner(game.state.get, previous, [x, y, z]);
    if (other) {
      const was = game.getBlock(...other);
      game.setBlock(...other, B.air);
      // The head of a bed and the top of a wardrobe give nothing themselves, so the other half is handed over.
      if (!BLOCKS[previous].dig!.drops!.length) give(game, player, blockItem(was)!, other);
    }
    const piece = furnitureOf(block)?.piece;
    if (piece === 'bed') {
      const way = wayOf(game, player);
      game.setBlock(x + DIRS[way][0], y, z + DIRS[way][1], BED_HEAD + way);
    }
    if (piece === 'wardrobe' && y + 1 < HEIGHT) game.setBlock(x, y + 1, z, WARDROBE_TOP);
    fall(game, player, [x, y, z]);
  },
  useBlock(game, player, at) {
    if (player.vitals.dead) return;
    const id = game.getBlock(...at);
    if (isSeat(id)) sit(game, player, [...at]);
    else if (bedAt(game, at)) lieDown(game, player, [...at]);
  },
  playerHurt(game, player) { getUp(game, player); },
  playerDied(game, player) { getUp(game, player); },
  playerRespawned(game, player) {
    const home = homeOf(game, player);
    if (!home) return;
    const bed = bedAt(game, home);
    const spot = bed && furnitureOf(game.getBlock(...home))?.piece === 'bed' ? besideBed(game, ...bed) : undefined;
    if (spot) { player.pos = spot; hint(game, player, "You're back at your bed."); }
    else hint(game, player, bed ? "There's no room beside your bed, so you're back at the start." : "Your bed is gone, so you're back at the start.");
  },
  playerJoined(game, player) {
    const night = nightOf(game);
    for (const [other, pose] of night.poses) game.tell('furniture:pose', message(other, pose), player);
    if (night.told !== 'null') game.tell('furniture:night', JSON.parse(night.told), player);
    // Leaving while out of hearts counts as trying again, from your bed.
    const home = homeOf(game, player);
    if (player.gone || !home || game.settings.mode !== 'survival' || (recordOf(game, player).hp ?? 1) > 0) return;
    const bed = bedAt(game, home);
    const spot = bed && besideBed(game, ...bed);
    if (spot) { player.pos = spot; game.send(player, { type: 'teleport', pos: spot }); }
  },
  playerLeft(game, player) {
    nightOf(game).poses.delete(player);
    nightOf(game).agreed.delete(player);
    game.tell('furniture:pose', message(player));
  },
  tick(game) {
    const night = nightOf(game);
    for (const [player, pose] of [...night.poses]) {
      const block = game.getBlock(...pose.cell);
      if (pose.kind === 'sit' ? !isSeat(block) : !bedAt(game, pose.cell)) getUp(game, player);
      else if (game.clock - pose.since > SETTLE && Math.hypot(...player.pos.map((v, i) => v - pose.stand[i])) > STIR) getUp(game, player);
      else if (pose.kind !== 'lie') continue;
      else if (raiding(game)) getUp(game, player, 'Raiders! Time to get up.');
      else if (spooky(game, pose.cell)) getUp(game, player, 'Something spooky is close. Time to get up!');
      else if (!bedtime(game.state.time)) getUp(game, player);
    }
    const sleepers = [...night.poses].filter(([, p]) => p.kind === 'lie').map(([player]) => player);
    if (!sleepers.length) night.agreed.clear();
    const waiting = sleepers.length ? game.alive.filter((p) => !sleepers.includes(p) && !night.agreed.has(p)) : [];
    report(game, sleepers, waiting);
    night.ready = sleepers.length && !waiting.length ? night.ready ?? game.clock : undefined;
    if (night.ready !== undefined && game.clock - night.ready >= SLEEP.dawn) morning(game, sleepers);
  },
});
