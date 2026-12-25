/** The tutorial's tasks, and how far a player has got. Knows nothing about the page, so it can be tested. */
import type { CallResult, Edit, GameMode } from '@speech-craft/shared';

/** What the tutorial looks at, sampled every frame. */
export interface Look {
  pos: readonly number[];
  yaw: number;
  onGround: boolean;
  flying: boolean;
  heldBlock: number;
  survival: boolean;
  /** Survival: what is in the bag, and whether it is open. */
  logs: number;
  planks: number;
  bagOpen: boolean;
}
export type Happening = { edit: Edit } | { pip: CallResult[] } | { compared: true };

export interface Step {
  id: string;
  title: string;
  text: string;
  /** Done when this turns true. `first` is how things were when the step began. */
  see?(now: Look, first: Look): boolean;
  hear?(what: Happening): boolean;
  /** The mode this is done in; the tutorial switches to it. The tasks that change mode leave it out. */
  mode?: GameMode;
}
export interface Part { title: string; steps: Step[] }

const pipDid = (...actions: string[]) => (what: Happening) => 'pip' in what && what.pip.some((r) => r.ok && actions.includes(r.action));
const turned = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

export const PARTS: Part[] = [
  { title: 'The basics', steps: [
    { id: 'look', title: 'Look around', text: 'Click the world, then move the mouse to look around.', see: (now, first) => turned(now.yaw, first.yaw) > 0.8 },
    { id: 'walk', title: 'Take a walk', text: 'Walk with W, A, S and D. Hold Shift to run.', see: (now, first) => Math.hypot(now.pos[0] - first.pos[0], now.pos[2] - first.pos[2]) > 6 },
    { id: 'jump', title: 'Jump', text: 'Press Space to jump.', see: (now, first) => !now.onGround && !now.flying && now.pos[1] > first.pos[1] + 0.6 },
    { id: 'break', title: 'Break a block', text: 'Point at a block close to you and click the left mouse button.', hear: (what) => 'edit' in what && what.edit[3] === 0 },
    { id: 'place', title: 'Place a block', text: 'Point at the ground and click the right mouse button.', hear: (what) => 'edit' in what && what.edit[3] !== 0 },
    { id: 'pick', title: 'Pick another block', text: 'Turn the mouse wheel, or press a number from 1 to 9.', see: (now, first) => now.heldBlock !== first.heldBlock },
    { id: 'fly', title: 'Fly!', text: 'Press F to fly. Space goes up, Shift goes down, and F lands you again.', see: (now) => now.flying },
    { id: 'house', title: 'Ask Pip for a house', text: 'Point at some open ground, press T, type "build me a house here" and press Enter.', hear: pipDid('build_structure') },
  ] },
  { title: "Pip's tricks", steps: [
    { id: 'bigger', title: 'Change it', text: 'Press T and type "make it bigger".', hear: pipDid('resize_object', 'build_structure') },
    { id: 'move', title: 'Move it', text: 'Point somewhere else, press T and type "move it over there".', hear: pipDid('move_object') },
    { id: 'pond', title: 'Add some nature', text: 'Try "add a pond next to it". Waterfalls, trees and rainbows work too.', hear: pipDid('add_feature') },
    { id: 'night', title: 'Change the time', text: 'Type "make it night".', hear: pipDid('set_time') },
    { id: 'undo', title: 'Take it back', text: 'Type "undo". Pip can undo anything Pip did.', hear: pipDid('undo_last') },
  ] },
  { title: 'Creative and survival', steps: [
    { id: 'compare', title: 'Two ways to play', text: 'Read how they differ, then close the window.', hear: (what) => 'compared' in what },
    { id: 'survival', title: 'Try survival', text: 'Press Esc and switch Creative mode off. Your hearts appear above the blocks.', see: (now) => now.survival },
    { id: 'dig', mode: 'survival', title: 'Dig', text: 'In survival, hold the left button on a block until it breaks.', hear: (what) => 'edit' in what && what.edit[3] === 0 },
    { id: 'collect', mode: 'survival', title: 'Collect wood', text: 'Find a tree and dig its trunk, so a Wood Log goes into your bag.', see: (now) => now.logs > 0 },
    { id: 'bag', mode: 'survival', title: 'Open your bag', text: 'Press Tab to see what you have collected.', see: (now) => now.bagOpen },
    { id: 'planks', mode: 'survival', title: 'Craft planks', text: 'Open your bag with Tab and click Planks. Then close it.', see: (now) => now.planks > 0 },
    { id: 'creative', title: 'Back to creative', text: 'Press Esc and switch Creative mode on again. You can do this whenever you like.', see: (now) => !now.survival },
  ] },
];
for (const part of PARTS.slice(0, 2)) for (const step of part.steps) step.mode = 'creative';
export const STEPS: Step[] = PARTS.flatMap((p) => p.steps);
export const TOTAL = STEPS.length;

export interface Saved {
  /** How many steps are done. */
  at: number;
  running: boolean;
  /** Has been finished at least once. */
  finished: boolean;
  /** The world it is being played in. */
  world: string;
}
export const freshTutorial = (): Saved => ({ at: 0, running: false, finished: false, world: '' });

export function readTutorial(text: string | null): Saved {
  try {
    const s = JSON.parse(text ?? '{}');
    return {
      at: Number.isInteger(s.at) ? Math.min(TOTAL - 1, Math.max(0, s.at)) : 0,
      running: s.running === true, finished: s.finished === true, world: typeof s.world === 'string' ? s.world : '',
    };
  } catch { return freshTutorial(); }
}

/** The part a step is in, and whether it is the first of a later part, which is where the player is asked to go on. */
export function partOf(at: number): { index: number; title: string; starts: boolean } {
  let before = 0;
  for (const [index, part] of PARTS.entries()) {
    if (at < before + part.steps.length) return { index, title: part.title, starts: at === before && index > 0 };
    before += part.steps.length;
  }
  return { index: PARTS.length - 1, title: PARTS[PARTS.length - 1].title, starts: false };
}
