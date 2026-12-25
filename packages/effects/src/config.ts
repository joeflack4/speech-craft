import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { parseEnv } from 'node:util';
import { DailyBudget } from './budget.js';
import { ChatClient, HF_ROUTER } from './chat.js';
import type { Decider } from './decider.js';
import { JevDecider } from './deciders/jev.js';
import { LlmDecider } from './deciders/llm.js';
import { RulesDecider } from './deciders/rules.js';
import { AgentServiceClient } from './service.js';

export type Env = Record<string, string | undefined>;

/** The process's variables, over those of the nearest `.env` file from `start` up to the repo's root. Changes nothing, prints nothing. */
export function loadEnv(start: string = process.cwd()): Env {
  let file: Env = {};
  for (let folder = start; ; folder = dirname(folder)) {
    const path = join(folder, '.env');
    if (existsSync(path)) {
      try {
        file = parseEnv(readFileSync(path, 'utf8'));
      } catch {
        // Unreadable: go on without it.
      }
      break;
    }
    if (existsSync(join(folder, '.git')) || dirname(folder) === folder) break;
  }
  const own = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== undefined && v !== ''));
  return { ...file, ...own };
}

function savedHfToken(env: Env): string | undefined {
  try {
    return readFileSync(env.HF_TOKEN_PATH ?? join(env.HF_HOME ?? join(homedir(), '.cache', 'huggingface'), 'token'), 'utf8').trim() || undefined;
  } catch {
    return undefined;
  }
}

const positive = (value: string | undefined): number | undefined => {
  const n = Number(value);
  return value && Number.isFinite(n) && n > 0 ? n : undefined;
};

export interface Backends {
  deciders: Decider[];
  client: ChatClient | null;
  service: AgentServiceClient | null;
  /** The daily limits of the models that have a key, so that the app can show them. */
  budgets: { jev?: DailyBudget; chat?: DailyBudget };
}

/** Builds what the variables ask for (see the README). What has no key is left out, and the rules are always last. */
export function backendsFromEnv(env: Env = loadEnv()): Backends {
  const baseUrl = env.LLM_BASE_URL || HF_ROUTER;
  // A Hugging Face token goes to Hugging Face only. Another address needs its own key.
  const isHf = /(^|\.)huggingface\.co$/.test(URL.parse(baseUrl)?.hostname ?? '');
  const llmKey = env.LLM_API_KEY || (isHf ? env.HF_TOKEN || savedHfToken(env) : undefined);
  const budgetOf = (prefix: string, file: string | undefined, calls: number, tokens: number) =>
    new DailyBudget({ maxCallsPerDay: positive(env[`${prefix}_MAX_CALLS_PER_DAY`]) ?? calls, maxTokensPerDay: positive(env[`${prefix}_MAX_TOKENS_PER_DAY`]) ?? tokens, ...(file ? { file } : {}) });
  const folder = env.EFFECTS_BUDGET_DIR;

  const wanted = (env.EFFECTS_DECIDERS || 'jev,llm,rules').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const unknown = wanted.find((w) => !['jev', 'llm', 'rules'].includes(w));
  if (unknown) throw new TypeError(`EFFECTS_DECIDERS has "${unknown}". It takes jev, llm and rules.`);
  const wantsReplies = (env.EFFECTS_REPLIES || 'llm') !== 'templates';

  const llm = llmKey && (wanted.includes('llm') || wantsReplies)
    ? new ChatClient({ apiKey: llmKey, baseUrl, ...(env.LLM_MODEL ? { model: env.LLM_MODEL } : {}), budget: budgetOf('LLM', folder && join(folder, 'llm-budget.json'), 2000, 1_500_000) })
    : null;
  const made: Record<string, () => Decider | null> = {
    jev: () => (env.TYPESAFE_API_KEY
      ? new JevDecider({ apiKey: env.TYPESAFE_API_KEY, ...(env.JEV_MODEL ? { model: env.JEV_MODEL } : {}), budget: budgetOf('JEV', folder && join(folder, 'jev-budget.json'), 20_000, 20_000_000) })
      : null),
    llm: () => llm && new LlmDecider(llm),
    rules: () => null,
  };
  const deciders = [...new Set(wanted)].map((w) => made[w]!()).filter((d) => d !== null);
  const jev = deciders.find((d) => d instanceof JevDecider);
  return {
    budgets: { ...(jev ? { jev: jev.budget } : {}), ...(llm ? { chat: llm.budget } : {}) },
    deciders: [...deciders, new RulesDecider()],
    client: wantsReplies ? llm : null,
    service: env.AGENT_SERVICE_URL && env.AGENT_SERVICE_KEY ? new AgentServiceClient({ url: env.AGENT_SERVICE_URL, appKey: env.AGENT_SERVICE_KEY }) : null,
  };
}
