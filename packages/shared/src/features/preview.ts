/** Before a big build Pip shows where it would go and asks. The server works the outline out (server/src/preview.ts). */
import { registerFeatureSettings, type WorldSettings } from '../world-settings';

/** A build of more blocks than this is big. A whole place (a plan) always is. */
export const BIG_BUILD = 600;
/** How long the question waits for an answer. */
export const PREVIEW_SECONDS = 60;

/** `ask` has no value of its own until somebody picks one: see asksFirst. */
registerFeatureSettings('preview', [{ key: 'ask', label: 'Ask before big builds', type: 'toggle', default: false }]);

/** On in survival and off in creative, unless the menu says otherwise. */
export const asksFirst = (settings: WorldSettings): boolean => {
  const ask = settings.features.preview?.ask;
  return typeof ask === 'boolean' ? ask : settings.mode === 'survival';
};
