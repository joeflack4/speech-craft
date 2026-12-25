/**
 * THE SEAM between the game and its helper. The helper is @speech-craft/effects (Jev, then a Hugging Face model, then
 * offline rules). The keyword stub is only for tests (AGENT=stub) or if the library cannot be loaded.
 */
import { CATALOGUE, FEATURES, GROUPS, STRUCTURES, catalogueFor, type Agent, type AgentPersona, type WorldSettings } from '@speech-craft/shared';
import type { SessionMemory } from '@speech-craft/effects';
import { receivers } from '../parents';
import { PipHealth } from '../pip-health';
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
  + 'build a whole castle, village, farm, harbour, treehouse camp or fortress; put a door on a building; put furniture in a house (beds, chairs, tables, benches, shelves, wardrobes, rugs, curtains, pictures, clocks and reading lamps); move, copy, turn round or remove trees and builds; make its own builds bigger, smaller or a different material; fill or clear areas; '
  + 'plant a field of crops; set the time of day; make it rain, storm or clear up; teleport the player; hand them a block; undo and redo building. Talking about the game is also its job. '
  + "It can also help the player fight creatures that are close, stop fighting when asked, craft items from the player's bag, carry a sword, tool or armor it is handed and give it back, and lead a friendly animal to the player or say where one is. "
  + 'It never fights people or breaks builds by fighting, and it cannot undo crafting or fighting. '
  + 'It cannot add windows, animals or people to anything, so it never offers to.';

/** What the library is told besides the actions. Its own persona for Pip already fits a children's building game. */
export const HELPER = { persona: { name: PERSONA.name, about: ABOUT.replace(/_/g, ' ') }, guard: { requireModel: 'if_sent' as const }, groups: GROUPS };

/** Short enough to read in a speech bubble or hear out loud. */
const HELP = 'I can build things like houses, towers and whole castles, put furniture in them, add waterfalls, ponds and rainbows, move or remove trees, '
  + 'make things bigger, turn day into night, craft tools from your bag, help you fight creatures, and undo building. Try "build me a house here"!';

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
  /** The helper for a world's settings, which offers nothing of a mod that is off. */
  for?(settings: WorldSettings, online: boolean): Agent;
  /** What "it" means in a session, to save with a world and put back. Missing for the stub. */
  memory?(online: boolean): SessionMemory;
  /** Whether the models can be had. Missing for the stub. */
  health?: PipHealth;
}

export async function makeHelper(dataDir?: string, env: NodeJS.ProcessEnv = process.env): Promise<Helper> {
  const lib = env.AGENT === 'stub' ? null : await loadLibrary();
  if (!lib) { const stub = new StubAgent(PERSONA); return { agent: stub, offline: stub, online: [], kind: 'stub', deciders: ['keywords'] }; }
  const merged = { ...DAILY_LIMITS, ...(dataDir ? { EFFECTS_BUDGET_DIR: dataDir } : {}), ...set(env) };
  // Made once for each catalogue there is. They share the deciders, so the daily limits, and what was talked about.
  const { deciders, client, service, budgets } = lib.backendsFromEnv(merged);
  // The offline ones have a memory of their own, so that nothing said to them reaches a model later.
  const memory = { online: new lib.SessionMemory(), offline: new lib.SessionMemory() };
  const made = new Map<string, Agent>();
  const offering = (actions: typeof CATALOGUE, online: boolean): Agent => {
    const key = `${online} ${JSON.stringify(actions)}`;
    let agent = made.get(key);
    if (!agent) {
      made.set(key, (agent = lib.createAgent({
        actions, ...HELPER, help: HELP, env: merged,
        ...(online ? { deciders, client, engine: service, memory: memory.online } : { deciders: [], client: null, engine: null, memory: memory.offline }),
      }) as Agent));
    }
    return agent;
  };
  const names = deciders.map((d) => d.name);
  return {
    agent: offering(CATALOGUE, true),
    offline: offering(CATALOGUE, false),
    for: (settings, online) => offering(catalogueFor(settings), online),
    online: receivers(names, client, merged),
    kind: 'effects',
    memory: (online) => (online ? memory.online : memory.offline),
    deciders: names,
    health: new PipHealth(budgets, names),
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
