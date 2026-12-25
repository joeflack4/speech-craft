/** Settings saved with a world and shared by everyone in it: how it is played, which mods are on, and tuning values. */
export type GameMode = 'creative' | 'survival';
export type SettingValue = number | boolean | string;

export interface WorldSettings {
  mode: GameMode;
  /** No hostile creatures appear by themselves. */
  peaceful: boolean;
  /** Mods by id. Missing means off. */
  mods: Record<string, boolean>;
  /** Each feature's own values. Read them with `featureSettings`, which fills in the defaults. */
  features: Record<string, Record<string, SettingValue>>;
}
export type SettingsPatch = { [K in keyof WorldSettings]?: Partial<WorldSettings[K]> };

/** `was` is the key it was saved under before: an old value is read from there. */
export type SettingField = { key: string; label: string; was?: string } & (
  | { type: 'number'; min: number; max: number; step: number; default: number; unit?: string }
  | { type: 'toggle'; default: boolean }
  | { type: 'choice'; options: { id: string; label: string }[]; default: string }
);

const fields = new Map<string, SettingField[]>();
const forHost = new Set<string>();
/** Declares a feature's settings. Only declared ones are accepted, and numbers are kept within their range. */
export function registerFeatureSettings(feature: string, list: SettingField[], { host = false } = {}): void {
  if (fields.has(feature)) throw new Error(`Settings for "${feature}" are registered twice`);
  fields.set(feature, list);
  if (host) forHost.add(feature);
}
/** A patch from somebody who isn't the host, without the tuning that is only in the host's Developer menu. */
export function guestPatch(untrusted: unknown): unknown {
  const patch = object(untrusted);
  return { ...patch, features: Object.fromEntries(Object.entries(object(patch.features)).filter(([feature]) => !forHost.has(feature))) };
}
export const settingFields = (feature: string): readonly SettingField[] => fields.get(feature) ?? [];

export interface Mod { id: string; name: string; description: string }
const mods = new Map<string, Mod>();
/** Adds a switch to the Mods section of the menu. Mods start off. */
export function registerMod(mod: Mod): void {
  if (mods.has(mod.id)) throw new Error(`Mod "${mod.id}" is registered twice`);
  mods.set(mod.id, mod);
}
export const allMods = (): Mod[] => [...mods.values()];

export const defaultSettings = (): WorldSettings => ({ mode: 'creative', peaceful: true, mods: {}, features: {} });

function valid(field: SettingField, value: unknown): SettingValue | undefined {
  if (field.type === 'number') return typeof value === 'number' && Number.isFinite(value) ? Math.min(field.max, Math.max(field.min, value)) : undefined;
  if (field.type === 'toggle') return typeof value === 'boolean' ? value : undefined;
  return field.options.some((o) => o.id === value) ? (value as string) : undefined;
}

export function featureSettings<T extends Record<string, SettingValue>>(settings: WorldSettings, feature: string): T {
  const saved = settings.features[feature] ?? {};
  return Object.fromEntries(settingFields(feature).map((f) => [f.key, valid(f, saved[f.key]) ?? f.default])) as T;
}
export const modOn = (settings: WorldSettings, id: string): boolean => settings.mods[id] === true;

const object = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** A copy of `current` with the valid parts of an untrusted patch applied. */
export function patchSettings(current: WorldSettings, untrusted: unknown): WorldSettings {
  const patch = object(untrusted);
  const next: WorldSettings = JSON.parse(JSON.stringify(current));
  if ((patch.mode === 'creative' || patch.mode === 'survival') && patch.mode !== current.mode) {
    next.mode = patch.mode;
    // Creative worlds start peaceful and survival ones don't, unless the same change says otherwise.
    next.peaceful = patch.mode === 'creative';
  }
  if (typeof patch.peaceful === 'boolean') next.peaceful = patch.peaceful;
  for (const [id, on] of Object.entries(object(patch.mods))) if (mods.has(id) && typeof on === 'boolean') next.mods[id] = on;
  for (const [feature, values] of Object.entries(object(patch.features))) {
    for (const field of fields.get(feature) ?? []) {
      const given = object(values);
      const value = valid(field, given[field.key] ?? (field.was ? given[field.was] : undefined));
      if (value !== undefined) (next.features[feature] ??= {})[field.key] = value;
    }
  }
  return next;
}
