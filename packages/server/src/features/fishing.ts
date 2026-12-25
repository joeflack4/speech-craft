/**
 * Fishing on the server: it says where the line is, when something bites and whether the pull was in time. Survival only,
 * and nothing comes without water, a rod in hand and a pull.
 */
import { B, FISH, FISHING, ROD, type Vec3 } from '@speech-craft/shared';
import { dropItem } from '../dropped-items';
import type { Game, GamePlayer } from '../game';
import { registerClientMessage, registerSystem } from '../hooks';
import { addItem, bagOf, sendBag } from '../inventory';
import { heldSlot } from './survival';

export const fishingDice = { roll: () => Math.random() };

interface Line { at: Vec3; bite: number; told: boolean }
const lines = (game: Game) => game.scratch('fishing', () => ({ now: new Map<GamePlayer, Line>() })).now;
const hint = (game: Game, player: GamePlayer, text: string) => game.tell('survival:hint', text, player);
const holdsRod = (game: Game, player: GamePlayer) => game.settings.mode === 'survival' && bagOf(game, player)[heldSlot(player)]?.item === ROD;

/** The top of the water in this cell. */
const surface = ([x, y, z]: Vec3): Vec3 => [x + 0.5, y + 0.86, z + 0.5];
const isSurface = (game: Game, x: number, y: number, z: number) => game.getBlock(x, y, z) === B.water && game.getBlock(x, y + 1, z) === B.air;
const far = (game: Game, player: GamePlayer, at: Vec3) => { const eyes = game.eyes(player); return Math.hypot(...surface(at).map((v, i) => v - eyes[i])); };

/** Whether enough open water lies together here for anything to live in. */
function pool(game: Game, [x, y, z]: Vec3): boolean {
  const seen = new Set([`${x},${z}`]);
  const open: [number, number][] = [[x, z]];
  for (let i = 0; i < open.length && open.length < FISHING.pool; i++) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [nx, nz] = [open[i][0] + dx, open[i][1] + dz];
      if (seen.has(`${nx},${nz}`) || !isSurface(game, nx, y, nz)) continue;
      seen.add(`${nx},${nz}`);
      open.push([nx, nz]);
    }
  }
  return open.length >= FISHING.pool;
}

function wait(game: Game): number {
  const [least, most] = FISHING.wait;
  return game.clock + least + fishingDice.roll() * (most - least);
}

function end(game: Game, player: GamePlayer): void {
  if (lines(game).delete(player)) game.tell('fishing:done', { id: player.id });
}

registerClientMessage('fishing:cast', (game, player, data) => {
  const { block } = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  if (player.vitals.dead || lines(game).has(player) || !holdsRod(game, player) || !Array.isArray(block) || block.length !== 3 || !block.every(Number.isInteger)) return;
  const at = block as Vec3;
  if (!isSurface(game, ...at) || far(game, player, at) > FISHING.reach || !game.canSee(game.eyes(player), surface(at))) return;
  if (!pool(game, at)) return hint(game, player, 'No fish would live in such a small puddle.');
  lines(game).set(player, { at, bite: wait(game), told: false });
  game.tell('fishing:line', { id: player.id, at });
  hint(game, player, 'Now wait for a bite…');
});

registerClientMessage('fishing:pull', (game, player) => {
  const line = lines(game).get(player);
  if (!line || player.vitals.dead) return;
  end(game, player);
  if (!holdsRod(game, player)) return;
  if (!line.told || game.clock > line.bite + FISHING.window) return hint(game, player, 'Nothing on the hook yet.');
  const fish = FISH[fishingDice.roll() * FISHING.rare < 1 ? 1 : 0];
  const left = addItem(bagOf(game, player), { item: fish.id, count: 1 });
  if (left) dropItem(game, [player.pos[0], player.pos[1] + 0.5, player.pos[2]], left);
  sendBag(game, player);
  hint(game, player, `You caught a ${fish.name}! Cook it in a furnace.`);
});

registerSystem({
  id: 'fishing',
  tick(game) {
    for (const [player, line] of lines(game)) {
      if (player.vitals.dead || !holdsRod(game, player) || !isSurface(game, ...line.at) || far(game, player, line.at) > FISHING.slack) { end(game, player); continue; }
      if (!line.told && game.clock >= line.bite) {
        line.told = true;
        game.tell('fishing:bite', { id: player.id });
        hint(game, player, 'A bite! Right click to pull!');
      } else if (line.told && game.clock > line.bite + FISHING.window) {
        Object.assign(line, { bite: wait(game), told: false });
        game.tell('fishing:calm', { id: player.id });
        hint(game, player, 'It got away. Keep waiting…');
      }
    }
  },
  playerJoined(game, player) { for (const [other, line] of lines(game)) game.tell('fishing:line', { id: other.id, at: line.at }, player); },
  playerLeft(game, player) { end(game, player); },
  playerDied(game, player) { end(game, player); },
});
