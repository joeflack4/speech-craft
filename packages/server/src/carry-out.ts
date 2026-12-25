/** Does what Pip decided on, and tells everyone what came of it. */
import type { ActionCall, Edit } from '@speech-craft/shared';
import { tooFull } from './caps';
import type { TurnContext } from './context';
import { dropItem } from './dropped-items';
import { executeCalls, type ExecuteOutcome } from './executor';
import { pointOut } from './features/pip';
import { dropLoose } from './features/shaped-blocks';
import { forgetFall } from './features/survival';
import type { Game, GamePlayer } from './game';
import { bagOf, sendBag } from './inventory';
import { holdBack } from './reveal';

/** `reveal` sends a big build, part by part. */
export function carryOut(game: Game, player: GamePlayer, calls: readonly ActionCall[], ctx: TurnContext): { outcome: ExecuteOutcome; reveal: () => void } {
  const { state } = game;
  const bag = game.settings.mode === 'survival' ? bagOf(game, player) : undefined;
  const full = tooFull(state, calls);
  const outcome: ExecuteOutcome = full
    ? { results: [{ action: calls[0].action, ok: false, message: full }], timeChanged: false, stages: [], spill: [] }
    : executeCalls(state, calls, ctx, player.name, bag);
  // Pip may have taken away what a door, a ladder or a torch was held by.
  dropLoose(game, player, state.changedCells());
  pointOut(game, player, outcome.results);
  const reveal = holdBack(state, outcome.stages, (edits: Edit[], source) => game.broadcast({ type: 'edits', edits, source }));
  for (const { item, at: [x, y, z] } of outcome.spill) dropItem(game, [x + 0.5, y + 0.25, z + 0.5], { item, count: 1 });
  if (bag) sendBag(game, player);
  if (outcome.timeChanged) game.broadcast({ type: 'time', time: state.time });
  if (outcome.teleport) { player.pos = outcome.teleport; forgetFall(player); game.send(player, { type: 'teleport', pos: outcome.teleport }); }
  if (outcome.give !== undefined) game.send(player, { type: 'give', block: outcome.give });
  return { outcome, reveal };
}
