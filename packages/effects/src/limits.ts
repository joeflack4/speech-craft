/** What can't be done now: kept off the lists, and explained when somebody asks for it. */
import type { ActionSpec, Limits, ParamSpec } from './types.js';

export const reasonsFor = (limits: Limits | undefined, action: string, param: string): Record<string, string> => limits?.[`${action}.${param}`] ?? {};

/** The options of a parameter that can't be had now. */
export function hiddenOptions(limits: Limits | undefined, action: string, name: string, p: ParamSpec): ReadonlySet<string> {
  const why = reasonsFor(limits, action, name);
  return new Set(p.kind === 'choice' ? p.options.filter((o) => Object.hasOwn(why, o.id)).map((o) => o.id) : []);
}

/** A parameter of which nothing at all can be had now, so the whole action can't be done. */
export function blockedParam(limits: Limits | undefined, spec: ActionSpec): string | undefined {
  if (!limits) return undefined;
  return Object.entries(spec.params).find(([name, p]) => p.kind === 'choice' && hiddenOptions(limits, spec.id, name, p).size === p.options.length)?.[0];
}
export const isBlocked = (limits: Limits | undefined, spec: ActionSpec) => blockedParam(limits, spec) !== undefined;

export const sayLimit = (reason: string) => `I can't do that right now: ${reason.replace(/[.!\s]+$/, '')}.`;
