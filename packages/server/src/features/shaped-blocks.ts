/** Doors are placed, broken and opened as one; gates and trapdoors open; doors, ladders and torches fall when what holds them goes. */
import {
  B, BLOCKS, FACINGS, FACING_DIR, HEIGHT, canOpen, closedForm, doorPartner, holdsUp, inTheWay, isShaped, isSolid, looseTorches, shapeId,
  toggled, whyNot, type Edit, type Vec3,
} from '@speech-craft/shared';
import { dropItem } from '../dropped-items';
import type { Game, GamePlayer } from '../game';
import { registerSystem } from '../hooks';
import { addItem, bagOf, sendBag } from '../inventory';

/** In survival, what falls goes to whoever made it fall, or lies where it was if their bag is full. */
export function give(game: Game, player: GamePlayer, item: string, [x, y, z]: Vec3): void {
  if (game.settings.mode !== 'survival') return;
  const left = addItem(bagOf(game, player), { item, count: 1 });
  if (left) dropItem(game, [x + 0.5, y + 0.25, z + 0.5], left);
  sendBag(game, player);
}

/** Takes down the torches left without a floor or a wall by changes to these cells. The player gets them. */
export function dropTorches(game: Game, player: GamePlayer, cells: readonly Vec3[]): void {
  for (const cell of cells) {
    for (const at of looseTorches(game.state.get, cell)) {
      game.setBlock(...at, B.air);
      give(game, player, 'torch', at);
    }
  }
}

/** After the block at (x, y, z) changed, takes away what stood on it or hung on it. */
function fall(game: Game, player: GamePlayer, [x, y, z]: Vec3): void {
  dropTorches(game, player, [[x, y, z]]);
  const now = game.getBlock(x, y, z);
  const above = game.getBlock(x, y + 1, z);
  const door = BLOCKS[above]?.shape;
  if (door?.family === 'door' && !door.half && !holdsUp(now)) {
    const top = doorPartner(game.state.get, above, [x, y + 1, z]);
    game.setBlock(x, y + 1, z, B.air);
    if (top) game.setBlock(...top, B.air);
    give(game, player, 'door', [x, y + 1, z]);
  }
  if (isSolid(now)) return;
  FACINGS.forEach((facing, i) => {
    const [dx, dz] = FACING_DIR[facing];
    const at: Vec3 = [x - dx, y, z - dz];
    if (game.getBlock(...at) !== shapeId('ladder', i)) return;
    game.setBlock(...at, B.air);
    give(game, player, 'ladder', at);
  });
}

/** After Pip has changed these cells: takes down the doors, ladders and torches they held up. The player gets them. */
export function dropLoose(game: Game, player: GamePlayer, cells: readonly Vec3[]): void {
  for (const cell of cells) fall(game, player, cell);
}

/** Somebody is where this would shut. */
function occupied(game: Game, edits: Edit[]): boolean {
  return game.alive.some((p) => inTheWay(game.state.get, edits, p.pos, 0.6, 1.8))
    || game.entities.some((e) => !e.def.item && inTheWay(game.state.get, edits, e.pos, e.def.width, e.def.height));
}

registerSystem({
  id: 'shapes',
  // Any client can send any block, so check what the game itself would never ask for.
  allowEdit: (game, _player, edit) => !isShaped(edit[3]) || edit[3] === game.getBlock(edit[0], edit[1], edit[2]) || whyNot(game.state.get, edit) === null,
  edited(game, player, [x, y, z, block], previous) {
    if (block === previous) return;
    const half = doorPartner(game.state.get, previous, [x, y, z]);
    if (half) game.setBlock(...half, B.air);
    const placed = BLOCKS[block]?.shape;
    if (placed?.family === 'door' && y + 1 < HEIGHT) game.setBlock(x, y + 1, z, shapeId('door', placed.facing, 1));
    fall(game, player, [x, y, z]);
  },
  useBlock(game, _player, at) {
    const block = game.getBlock(...at);
    if (!canOpen(block)) return;
    const edits: Edit[] = [[...at, toggled(block)]];
    const other = doorPartner(game.state.get, block, at);
    if (other) edits.push([...other, toggled(game.getBlock(...other))]);
    // Shutting must not trap anyone. Opening pushes them aside at most.
    if (closedForm(block) !== block && occupied(game, edits)) return;
    for (const [x, y, z, b] of edits) game.setBlock(x, y, z, b);
  },
});
