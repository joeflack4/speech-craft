# Big builds: plans

"Make a castle" is one request and many parts. A **plan** is that list of parts. The server turns it into blocks and keeps them as one thing, so undo, move, copy, remove, recolour, resize and "add a door" work on all of it.

## The ready-made plans

| Say | What you get (size 3) |
|---|---|
| "make a castle" | 4 walls, a gate, 4 corner towers, a keep, a well, a campfire, 2 lamp posts |
| "build a village here" | a well, 5 houses round it, lamp posts, flower beds, a big tree |
| "I want a farm" | a house, a barn, a pen with a gate, a garden, a pond, lamp posts, a tree |
| "make a harbour" | a pool with stone quays, piers and a boat, a lighthouse, a house, a cabin |
| "make a treehouse camp" | treehouses round a campfire, tents, a big tree, flowers |
| "build me a fortress" | taller walls, a moat with a deck to the gate, a keep, 4 corner and 2 inner towers |

Sizes 1 to 5 change how much there is (`from` and `count` in the data), how big each part is and how wide the yard is. A material is used for every part that can be made of it.

## Where the code is

| | |
|---|---|
| `packages/shared/src/plans.ts` | The data: parts, places, the ready-made plans, and `planFromChoices` |
| `packages/shared/src/generators/parts.ts` | The parts only plans have: `wall`, `corner_tower`, `gate`, `keep`, `floor`, `roof`, `moat`, `basin`, `pier`, `boat`, `tent`, `barn` |
| `packages/shared/src/generators/layout.ts` | Where each part goes |
| `packages/server/src/plan-build.ts` | Ground, what is left out, the object, move and copy |
| `packages/server/src/reveal.ts` | Showing it part by part |

## How it is laid out

- **One level.** The yard is made the middle height of the land under it: hills are cut away, dips and shallow water are filled with earth, and steps lead from the gate to the land. Stepping the walls with the hill was the other choice. One level was picked because walls stay closed, doors and paths meet, and a child can walk everywhere.
- **A grid inside.** Parts inside go in nine places (3 by 3), each as wide and deep as what is in it, so parts can't run into each other. Walls, corner towers, the gate and the moat go round the grid; `outside_*` parts stand beyond it.
- **Ways in.** A wide path runs from the near edge to the middle, and a narrow one to every door.
- **Left alone.** Other builds, chests, plants, crops and blocks placed by hand are not built over. The spot with the fewest of them is picked; a part that still would need that ground, deep water (more than 4) or more height than there is, is left out, and Pip says so.
- **Limits.** At most `MAX_EDITS` (20,000) blocks. Over that, the extras go first, then the size.

## What was placed by hand

Nothing Pip does removes a block that a person placed, unless that very thing was asked for ("clear this area", "take away the house"). The server notes each block as a player places it (`packages/server/src/by-hand.ts`, saved with the world; for older saves it is worked out once). A new build, move or copy goes beside it. A rebuild keeps what was put inside, and recolouring keeps blocks changed in the walls. Turning carries what was added along. Small things fixed to a build (torches, ladders, doors, trapdoors, furniture) never stop a change to it (`packages/server/src/fixtures.ts`): each stays, moves to the nearest fitting place of the same wall or floor, or goes back to the bag (the ground if it is full). A field may till dirt and grass that was laid by hand. Where none of that will do, Pip says what is in the way and changes nothing. Undo and redo leave what was placed since. A last check in the executor covers any action added later.

## Ask before big builds

With the menu switch on (on by default in survival, off in creative), a plan or anything over `BIG_BUILD` blocks is first only shown: "Build it here?" with **Y**, **N**, **G** ("move it here"), the same three as buttons, or a short answer to Pip. `packages/server/src/preview.ts` tries the calls on a copy of the world (`GameState.scratch`), so the outline is what gets built, and tries again at the yes. It waits a minute. Crafting in the same message counts toward the price on a copy of the bag. A quick part that doesn't depend on the build (time, weather, a fight) is done at once. A key answers only the newest question on screen (`packages/client/src/questions.ts`).

## Survival

The whole plan is counted before anything stays: if the bag is short, nothing is built, Pip says what is missing, and names a smaller size that the bag would pay for, if there is one. `limitsFor` also lists the plans that can't be paid for even when tiny.

## Making up a plan from closed choices

A model or a decision style can put up to 8 parts together. Each part is four answers, all from closed lists, so there is no free text and no coordinate:

| | Options |
|---|---|
| `part` | `PART_IDS`: the parts above, every catalogue structure and every feature |
| `place` | `centre`, `front`, `back`, `left`, `right`, the four `front_left` to `back_right`, `corners`, `sides`, `around` (a ring), `row`, `on_top`, `outside_front`, `outside_back`, `outside_left`, `outside_right` |
| `size` | 1 to 5 |
| `material` | `MATERIALS` |

"Front" is the side nearest the player. Ask one small question at a time with `nextPartQuestions`:

```ts
const parts: PartChoice[] = [];
for (;;) {
  const next = nextPartQuestions(parts);
  const part = await ask(next.part.ask, next.part.options);        // "What is next ... or is it finished?"
  if (part === 'finished') break;
  parts.push({
    part,
    place: await ask(next.place(part).ask, next.place(part).options),
    size: await ask(next.size(part).ask, next.size(part).options),
    material: await ask(next.material(part).ask, next.material(part).options),
  });
}
const call: ActionCall = { action: 'build_plan', params: { size: 3, at: 'place:crosshair' }, parts };
```

The executor passes `parts` through `planFromChoices`, which refuses anything not on the lists, adds a gate to walls that have none at the front, and puts water under a pier or boat.

`checkCall` in `packages/effects` lets `parts` through for an action with `takesParts`: at most 8, with plain ids and a size from 1 to 5, and `planFromChoices` then checks what they mean. No decision style makes them up yet.
