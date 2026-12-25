/**
 * Big builds out of parts. A plan is data: each part is picked from a closed list, with a place in the whole, a size
 * and a material, also from closed lists. No free text and no coordinates, so a model can make one up safely.
 * generators/layout.ts turns a plan into blocks. See docs/plans.md.
 */
import { FEATURES, MATERIALS, STRUCTURES, type MaterialId, type PLAN_IDS } from './catalogue';

export const BUILDING_PARTS = ['wall', 'corner_tower', 'gate', 'keep', 'floor', 'roof', 'moat', 'basin', 'pier', 'boat', 'tent', 'barn'] as const;
export const PART_IDS = [...BUILDING_PARTS, ...STRUCTURES, ...FEATURES] as const;
/** Where a part goes, seen from where the player stands: "front" is the near side. */
export const PLACES = [
  'centre', 'front', 'back', 'left', 'right', 'front_left', 'front_right', 'back_left', 'back_right',
  'corners', 'sides', 'around', 'row', 'on_top', 'outside_front', 'outside_back', 'outside_left', 'outside_right',
] as const;
export const MAX_PARTS = 8;

export type BuildingPart = (typeof BUILDING_PARTS)[number];
export type PartId = (typeof PART_IDS)[number];
export type PlaceId = (typeof PLACES)[number];
export type PlanId = (typeof PLAN_IDS)[number];

export interface PartChoice { part: PartId; place: PlaceId; size: number; material: MaterialId }
export interface PlanPart extends PartChoice {
  /** Left out of plans smaller than this. */
  from?: number;
  /** How many, for each size of the plan. Missing: one, or four "around" and three in a "row". */
  count?: readonly number[];
}
export interface Plan {
  id: PlanId | 'custom';
  name: string;
  /** The least half-width of the yard, for each size. */
  yard: readonly number[];
  parts: readonly PlanPart[];
}

const part = (id: PartId, place: PlaceId, size = 3, more: Partial<PlanPart> = {}): PlanPart => ({ part: id, place, size, material: 'auto', ...more });

export const PLANS: Record<PlanId, Plan> = {
  castle: {
    id: 'castle', name: 'castle', yard: [6, 8, 9, 11, 12],
    parts: [
      part('wall', 'sides'), part('gate', 'front'), part('corner_tower', 'corners'), part('keep', 'back'),
      part('well', 'left', 2, { from: 3 }), part('campfire', 'right', 2, { from: 2 }),
      part('lamp_post', 'front', 1, { count: [2, 2, 2, 2, 2] }), part('statue', 'front_right', 1, { from: 5 }),
    ],
  },
  village: {
    id: 'village', name: 'village', yard: [7, 9, 10, 12, 13],
    parts: [
      part('well', 'centre'), part('house', 'around', 2, { count: [3, 4, 5, 6, 7] }),
      part('lamp_post', 'front', 2, { count: [2, 2, 2, 2, 2] }), part('flowers', 'front_left', 1, { from: 2 }),
      part('flowers', 'front_right', 1, { from: 2 }), part('flowers', 'outside_left', 2, { from: 2 }),
      part('big_tree', 'outside_right', 2, { from: 3 }), part('garden', 'outside_back', 3, { from: 4 }),
    ],
  },
  farm: {
    id: 'farm', name: 'farm', yard: [6, 8, 9, 11, 12],
    parts: [
      part('house', 'back_left', 3), part('fence_pen', 'back_right', 3), part('garden', 'front_left', 3),
      part('pond', 'front_right', 2), part('barn', 'back', 3, { from: 2 }), part('lamp_post', 'front', 2, { count: [2, 2, 2, 2, 2] }),
      part('tree', 'outside_left', 3, { from: 3 }), part('garden', 'outside_right', 2, { from: 4 }),
      part('campfire', 'centre', 1, { from: 5 }),
    ],
  },
  harbour: {
    id: 'harbour', name: 'harbour', yard: [7, 9, 10, 11, 12],
    parts: [
      part('house', 'left', 2), part('basin', 'right', 3), part('pier', 'on_top', 3), part('boat', 'on_top', 3),
      part('pier', 'on_top', 2, { from: 3 }), part('boat', 'on_top', 2, { from: 4 }),
      part('lighthouse', 'back_left', 2), part('cabin', 'front_left', 2, { from: 3 }),
      part('lamp_post', 'front', 2, { count: [2, 2, 2, 2, 2] }), part('campfire', 'back', 1, { from: 4 }),
    ],
  },
  camp: {
    id: 'camp', name: 'camp', yard: [7, 9, 10, 12, 13],
    parts: [
      part('campfire', 'centre', 3), part('treehouse', 'around', 2, { count: [2, 3, 3, 4, 4] }),
      part('tent', 'front_left', 3), part('tent', 'front_right', 3, { from: 2 }),
      part('big_tree', 'outside_back', 2, { from: 3 }), part('lamp_post', 'front', 2, { count: [2, 2, 2, 2, 2] }),
      part('flowers', 'outside_left', 2, { from: 2 }),
    ],
  },
  fortress: {
    id: 'fortress', name: 'fortress', yard: [8, 9, 11, 12, 13],
    parts: [
      part('wall', 'sides', 4), part('gate', 'front', 3), part('corner_tower', 'corners', 4), part('moat', 'around'),
      part('keep', 'back', 4), part('tower', 'left', 2, { from: 3 }), part('tower', 'right', 2, { from: 3 }),
      part('lamp_post', 'front', 2, { count: [2, 2, 2, 2, 2] }),
    ],
  },
};

const SIDES: readonly PlaceId[] = ['front', 'back', 'left', 'right'];

/** The places each part can go. */
export function placesFor(id: PartId): readonly PlaceId[] {
  if (id === 'wall') return ['sides', 'front', 'back', 'left', 'right', 'centre'];
  if (id === 'gate') return SIDES;
  if (id === 'moat') return ['around'];
  if (id === 'pier' || id === 'boat') return ['on_top'];
  return PLACES;
}

export type CheckedPlan = { ok: true; plan: Plan } | { ok: false; error: string };

const isOne = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);

/**
 * Turns a list of choices, such as a model made one question at a time, into a plan. Anything not on the lists is
 * refused. Walls round the yard always get a way in, and a pier or boat always gets water.
 */
export function planFromChoices(choices: unknown, name = 'build'): CheckedPlan {
  if (!Array.isArray(choices) || !choices.length) return { ok: false, error: 'There are no parts to build' };
  if (choices.length > MAX_PARTS) return { ok: false, error: `I can only put ${MAX_PARTS} parts together` };
  const parts: PlanPart[] = [];
  for (const c of choices as Partial<PartChoice>[]) {
    const { part: id, place, size = 3, material = 'auto' } = c ?? {};
    if (!isOne(PART_IDS, id)) return { ok: false, error: "I don't know that part" };
    if (!isOne(PLACES, place) || !placesFor(id).includes(place)) return { ok: false, error: `The ${label(id)} can't go there` };
    if (!Number.isInteger(size) || size < 1 || size > 5) return { ok: false, error: "I don't know that size" };
    if (!isOne(MATERIALS, material)) return { ok: false, error: "I don't know that material" };
    parts.push({ part: id, place, size, material });
  }
  const has = (id: PartId) => parts.some((p) => p.part === id);
  if (parts.some((p) => p.part === 'wall' && (p.place === 'sides' || p.place === 'front')) && !parts.some((p) => p.part === 'gate' && p.place === 'front')) {
    parts.push(part('gate', 'front'));
  }
  if ((has('pier') || has('boat')) && !has('basin') && !has('pond')) parts.unshift(part('basin', 'back'));
  return { ok: true, plan: { id: 'custom', name, yard: [4, 5, 6, 7, 8], parts } };
}

const label = (id: string) => id.replace(/_/g, ' ');

/**
 * The next small questions for making up a plan one part at a time. First ask `part` ("finished" ends it), then the
 * other three about the part that was picked. Each answer is one of the options.
 */
export function nextPartQuestions(soFar: readonly PartChoice[]) {
  const listed = soFar.map((p) => `${label(p.part)} (${label(p.place)})`).join(', ');
  const done = soFar.length >= MAX_PARTS;
  return {
    part: { ask: soFar.length ? `So far: ${listed}. What is next, or is it finished?` : 'What is the first part?', options: done ? ['finished'] : [...PART_IDS, ...(soFar.length ? ['finished'] : [])] },
    place: (id: PartId) => ({ ask: `Where does the ${label(id)} go?`, options: [...placesFor(id)] }),
    size: (id: PartId) => ({ ask: `How big is the ${label(id)}? (1 tiny, 3 normal, 5 huge)`, options: [1, 2, 3, 4, 5] }),
    material: (id: PartId) => ({ ask: `What is the ${label(id)} made of?`, options: [...MATERIALS] }),
  };
}
