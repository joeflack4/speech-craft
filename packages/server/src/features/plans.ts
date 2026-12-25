/** Survival: which ready-made places the bag can't begin to pay for, so that Pip can say so. See plan-build.ts. */
import { B, PLANS, PLAN_IDS, buildPiece, layoutPlan } from '@speech-craft/shared';
import { bagOf } from '../inventory';
import { addLimits, type Limits } from '../limits';
import { affords } from '../materials';

/** Whether the smallest one, on flat ground, could be paid for. */
addLimits((game, player): Limits => {
  if (game.settings.mode !== 'survival') return {};
  const bag = bagOf(game, player);
  const why: Record<string, string> = {};
  for (const id of PLAN_IDS) {
    if (!affords(bag, smallest(id), () => B.air)) why[id] = 'you need more building blocks, even for a tiny one';
  }
  return Object.keys(why).length ? { 'build_plan.plan': why } : {};
});

const made = new Map<string, ReturnType<typeof buildPiece>>();
function smallest(id: (typeof PLAN_IDS)[number]) {
  let cells = made.get(id);
  if (!cells) made.set(id, (cells = layoutPlan(PLANS[id], 1).pieces.flatMap((p) => buildPiece(p, 0, 0, 'n', 30, 1))));
  return cells;
}
