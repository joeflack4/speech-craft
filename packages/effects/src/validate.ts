import { RESERVED } from './intents.js';
import { learn } from './words.js';
import type { ActionCall, ActionGroup, ActionSpec, Candidate, ParamValue } from './types.js';

/** Checks the app's own catalogue once, at the start, so that a mistake shows up early. */
export function checkCatalogue(actions: readonly ActionSpec[], groups: readonly ActionGroup[] = []): void {
  const wrong = (why: string) => { throw new TypeError(`Catalogue: ${why}`); };
  if (!actions.length) wrong('needs at least one action');
  learn(actions.flatMap((a) => [a.title, ...a.examples, ...Object.values(a.params).flatMap((p) => (p.kind === 'choice' ? p.options.flatMap((o) => [o.label, o.id.replace(/[_-]/g, ' '), o.hint ?? '']) : []))]));
  const ids = new Set<string>();
  for (const a of actions) {
    if (!/^[a-zA-Z][\w-]{0,63}$/.test(a.id)) wrong(`"${a.id}" is not a usable id`);
    if (RESERVED.includes(a.id)) wrong(`the id "${a.id}" is taken`);
    if (ids.has(a.id)) wrong(`"${a.id}" is there twice`);
    ids.add(a.id);
    for (const [name, p] of Object.entries(a.params)) {
      const at = `${a.id}.${name}`;
      if (!/^[a-zA-Z]\w{0,63}$/.test(name)) wrong(`"${at}" is not a usable name`);
      if (p.kind === 'choice') {
        const options = p.options.map((o) => o.id);
        if (!options.length || new Set(options).size !== options.length) wrong(`${at} needs options with different ids`);
        if (p.default !== undefined && !options.includes(p.default)) wrong(`the default of ${at} is not one of its options`);
      }
      if (p.kind === 'score' && !([p.min, p.max, p.default].every(Number.isInteger) && p.min < p.max && p.default >= p.min && p.default <= p.max)) wrong(`${at} needs whole numbers with min < max and the default between them`);
    }
  }
  const known = new Map(groups.map((g) => [g.id, g]));
  if (known.size !== groups.length) wrong('two groups have the same id');
  for (const g of groups) {
    if (RESERVED.includes(g.id) || g.id === 'kind' || ids.has(g.id)) wrong(`the group id "${g.id}" is taken`);
    if (g.parent !== undefined && !known.has(g.parent)) wrong(`the group "${g.id}" has an unknown parent`);
    let up = g.parent;
    for (let i = 0; up !== undefined; i++) {
      if (i > groups.length) wrong(`the group "${g.id}" is inside itself`);
      up = known.get(up)?.parent;
    }
  }
  if (groups.length) for (const a of actions) for (const g of a.groups ?? []) if (!known.has(g)) wrong(`${a.id} is in an unknown group "${g}"`);
}

const MAX_PARTS = 8;
/** Plain ids and a small number, with nothing else in it. Whether the ids mean anything is for the app to check. */
function partsOf(given: unknown): ActionCall['parts'] | null {
  if (!Array.isArray(given) || !given.length || given.length > MAX_PARTS) return null;
  const id = (v: unknown): v is string => typeof v === 'string' && /^[a-z][a-z0-9_]{0,63}$/.test(v);
  const parts = [];
  for (const p of given as ({ part?: unknown; place?: unknown; size?: unknown; material?: unknown } | null)[]) {
    if (!p || !id(p.part) || !id(p.place) || !id(p.material) || !Number.isInteger(p.size) || (p.size as number) < 1 || (p.size as number) > 5) return null;
    parts.push({ part: p.part, place: p.place, size: p.size as number, material: p.material });
  }
  return parts;
}

/**
 * The last gate before the app. Whatever made the call, only the catalogue's actions and values and the candidates' ids get through.
 * `known`: ids that passed here before, for a change to an earlier call.
 */
export function checkCall(call: unknown, actions: readonly ActionSpec[], candidates: readonly Candidate[], known: ReadonlySet<string> = new Set()): { call: ActionCall } | { problem: string } {
  const given = call as Partial<ActionCall> | null;
  const spec = actions.find((a) => a.id === given?.action);
  if (!given || !spec || typeof given.params !== 'object' || given.params === null) return { problem: 'no such action' };
  const parts = given.parts === undefined ? undefined : spec.takesParts ? partsOf(given.parts) : null;
  if (parts === null) return { problem: 'its parts are not allowed' };
  const params: Record<string, ParamValue> = {};
  for (const [name, p] of Object.entries(spec.params)) {
    const value = Object.hasOwn(given.params, name) ? given.params[name] : undefined;
    // The parts take the place of the ready-made thing to choose.
    if (parts && value === undefined && p.kind === 'choice' && p.default === undefined) continue;
    if (parts && value === undefined && p.kind !== 'ref') { params[name] = p.kind === 'choice' ? p.default! : p.default; continue; }
    const fine =
      p.kind === 'choice' ? p.options.some((o) => o.id === value)
      : p.kind === 'score' ? Number.isInteger(value) && (value as number) >= p.min && (value as number) <= p.max
      : p.kind === 'flag' ? typeof value === 'boolean'
      : value === null ? p.optional === true
      : typeof value === 'string' && (candidates.some((c) => c.id === value && c.refType === p.refType) || known.has(value));
    if (!fine) return { problem: `${name} is not allowed` };
    params[name] = value as ParamValue;
  }
  const clean: ActionCall = { action: spec.id, params, ...(parts ? { parts } : {}) };
  const defaulted = Array.isArray(given.defaulted) ? given.defaulted.filter((n) => Object.hasOwn(spec.params, n)) : [];
  if (defaulted.length) clean.defaulted = defaulted;
  if (given.amends === true) clean.amends = true;
  const near = given.near as { call?: unknown; candidate?: unknown } | undefined;
  if (Number.isInteger(near?.call) && (near!.call as number) >= 0) clean.near = { call: near!.call as number };
  else if (typeof near?.candidate === 'string' && candidates.some((c) => c.id === near.candidate)) clean.near = { candidate: near.candidate };
  return { call: clean };
}
