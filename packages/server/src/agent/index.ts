/**
 * THE SEAM between the game and its helper. The helper is @speech-craft/effects (Jev, then a Hugging Face model, then
 * offline rules). The keyword stub is only for tests (AGENT=stub) or if the library cannot be loaded.
 */
import { CATALOGUE, FEATURES, STRUCTURES, type Agent, type AgentPersona } from '@speech-craft/shared';
import { receivers } from '../parents';
import { StubAgent } from './stub-agent';

export const PERSONA: AgentPersona = {
  name: 'Pip',
  description: 'A cheerful little lantern robot who helps players build in Speech Craft. Friendly, short sentences, kid-safe.',
  scope: 'Only help with the Speech Craft world. Friendly small talk is fine; politely steer anything else back to the game.',
};

/** Why text should not be shown to other players, or null if it is fine. */
export type Moderate = (text: string) => string | null;

/** Deliberately low: enough for a family's day of play, small enough that a runaway loop costs cents. */
export const DAILY_LIMITS = {
  LLM_MAX_CALLS_PER_DAY: '500',
  LLM_MAX_TOKENS_PER_DAY: '400000',
  JEV_MAX_CALLS_PER_DAY: '3000',
  JEV_MAX_TOKENS_PER_DAY: '3000000',
};

/**
 * What the helper is told its job is. Naming everything it can do, and saying there is nothing else, stops the reply
 * writer from offering things the game can't do.
 */
const ABOUT = `Changing this block world when asked, and nothing else. It can: build ${STRUCTURES.join(', ')}; add ${FEATURES.join(', ')}; `
  + 'put a door on a building; move, copy or remove trees and builds; make its own builds bigger, smaller or a different material; fill or clear areas; '
  + 'set the time of day; teleport the player; hand them a block; undo and redo. Talking about the game is also its job. '
  + 'It cannot add windows, furniture, animals or people to anything, so it never offers to.';

/** Short enough to read in a speech bubble or hear out loud. */
const HELP = 'I can build things like houses, towers and bridges, add waterfalls, ponds and rainbows, move or remove trees, '
  + 'make things bigger, turn day into night, and undo. Try "build me a house here"!';

const set = (env: NodeJS.ProcessEnv) => Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v !== ''));

let library: Promise<typeof import('@speech-craft/effects') | null> | undefined;
function loadLibrary() {
  library ??= import('@speech-craft/effects').catch((err) => {
    console.warn(`The agent library did not load (${(err as Error).message}). Run "npm run build". Using the keyword stub.`);
    return null;
  });
  return library;
}

export interface Helper {
  agent: Agent;
  /** The same helper with nothing but the rules on this computer. */
  offline: Agent;
  /** Who sees what is said to `agent`, in words. Empty without keys. */
  online: string[];
  /** 'effects' or 'stub'. */
  kind: string;
  /** Who can decide, in order, such as ['jev', 'llm', 'rules']. */
  deciders: string[];
}

export async function makeHelper(dataDir?: string, env: NodeJS.ProcessEnv = process.env): Promise<Helper> {
  const lib = env.AGENT === 'stub' ? null : await loadLibrary();
  if (!lib) { const stub = new StubAgent(PERSONA); return { agent: stub, offline: stub, online: [], kind: 'stub', deciders: ['keywords'] }; }
  const merged = { ...DAILY_LIMITS, ...(dataDir ? { EFFECTS_BUDGET_DIR: dataDir } : {}), ...set(env) };
  // The library's own persona for Pip already fits a children's building game.
  const pip = { actions: CATALOGUE, persona: { name: PERSONA.name, about: ABOUT.replace(/_/g, ' ') }, help: HELP, guard: { requireModel: 'if_sent' as const } };
  const { deciders, client } = lib.backendsFromEnv(merged);
  const names = deciders.map((d) => d.name);
  return {
    agent: lib.createAgent({ ...pip, env: merged }) as Agent,
    offline: lib.createAgent({ ...pip, deciders: [], client: null, engine: null }) as Agent,
    online: receivers(names, client, merged),
    kind: 'effects',
    deciders: names,
  };
}

export const makeAgent = async (dataDir?: string): Promise<Agent> => (await makeHelper(dataDir)).agent;

/** Player chat and names are only hidden for rudeness, private details or worrying messages, not for being off topic. */
const HIDE = new Set(['unsafe', 'private', 'care', 'danger', 'stranger']);
const FALLBACK = /\b(f+u+c+k+\w*|sh[i1]t\w*|b[i1]tch\w*|porn\w*|sex\w*|suicide|kill (yourself|myself))\b/i;

export async function loadModeration(): Promise<Moderate> {
  const lib = await loadLibrary();
  if (!lib) return (text) => (FALLBACK.test(text) ? 'unsafe' : null);
  return (text) => {
    const reason = lib.checkText(text);
    return reason && HIDE.has(reason) ? reason : null;
  };
}
