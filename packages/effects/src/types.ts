/** The public contract: what an app gives, and what it gets back. */

export type ParamSpec =
  | { kind: 'choice'; label: string; options: { id: string; label: string; hint?: string; /** Its words don't say which action is meant. */ quiet?: boolean; /** What it is for, what it has, and what is said when it's wanted. See `ActionSpec.clues`. */ clues?: string }[]; default?: string; /** Options go from least to most, so "bigger" means the next one. */ ordered?: boolean }
  | { kind: 'score'; label: string; min: number; max: number; default: number }
  | { kind: 'flag'; label: string; default: boolean }
  /** `onto`: the word for what is added, when the thing meant is named after "on" or "to", as in "put a door on the house". */
  | { kind: 'ref'; label: string; refType: string; optional?: boolean; onto?: string };

export interface ActionSpec {
  id: string;
  title: string;
  description: string;
  examples: string[];
  params: Record<string, ParamSpec>;
  /** What to say when it worked, such as "I built a {size} {structure}". Braces hold parameter names. */
  done?: string;
  /** How sure (0 to 1) the agent has to be before it does this. For actions that are hard to take back. */
  minProbability?: number;
  /** The app reads the whole message for this one, such as a list of furniture, so one call does for all of it. */
  readsAll?: true;
  /** It makes one change to a thing that stands: the parameter `param` of what made it, given in its own `by`. */
  changes?: { param: string; by: string };
  /** It may come with `parts`, a list that the app checks itself. */
  takesParts?: true;
  /** Offline, for what loses work or fights: phrases as in `clues`, one of which has to be there, or it's only asked about. */
  plainly?: string;
  /** Offline: the helper does it with the player's own things, so only when it is told to. */
  toHelper?: true;
  /**
   * For the offline reader only, and never sent to a model: phrases split by commas, such as "too dark, ride swing". A phrase counts when
   * all its words are in a sentence, close together. On an option they say that it's wanted, on an action that the action is.
   */
  clues?: string;
  /** The kinds of request it belongs to, from the app's list of groups. More than one is fine. */
  groups?: string[];
}

/** A kind of request, for a helper that first asks "what kind?" and only then "which one?". `parent` makes it a tree. */
export interface ActionGroup { id: string; label: string; hint: string; examples: string[]; parent?: string }

/** Something the user could mean right now: an object, a place, a row, a chart. */
export interface Candidate {
  id: string;
  refType: string;
  label: string;
  /** The user points at it, has it selected, or looks at it. */
  focused?: boolean;
  distance?: number;
  meta?: Record<string, unknown>;
}

export interface HistoryEntry {
  role: 'user' | 'agent';
  speaker?: string;
  text: string;
}

export type Limits = Record<string, Record<string, string>>;

/** `offer` follows "I can", such as "make 8 ladders first". */
export interface Fix { call: Pick<ActionCall, 'action' | 'params'>; offer: string }

/** Ways of working out what is wanted, for trying out side by side. See `styles`. */
export interface Thinking {
  /** "flat", "tree", "tree-fast" or "graph". An unknown one means the default. */
  style?: string;
  /** The most questions in a row that "graph" may ask for one part of a message, 4 to 15. 12 by default. */
  hopLimit?: number;
  /** Keep what `limits` rules out off the lists that the decider chooses from. On by default. */
  filter?: boolean;
  /** Only these deciders, by name, in the agent's own order. The rules are always last. Safety checks still use them all. */
  deciders?: string[];
}

export interface TurnInput {
  text: string;
  speaker: string;
  history: HistoryEntry[];
  context: { summary: string; candidates: Candidate[] };
  /**
   * What can't be done right now, and why, in plain words: by "action.parameter", then by option id, such as
   * `{ 'build_structure.structure': { castle: 'you need 40 more stone' } }`. What isn't listed is fine.
   */
  limits?: Limits;
  /** For some of those: what would make it possible, in the same form. Pip offers it, and a "yes" then does it. */
  fixes?: Record<string, Record<string, Fix>>;
  /** How to work out what this message asks for. What is left out comes from the agent's own options. */
  thinking?: Thinking;
  /** Whose memory to use ("it", "make it bigger"). The speaker by default. */
  sessionId?: string;
  /** The app says it in its own words, so no model is asked to write any. */
  plain?: true;
}

export type ParamValue = string | number | boolean | null;

export interface ActionCall {
  action: string;
  params: Record<string, ParamValue>;
  /** Parameters the user didn't mention, so they hold a default. */
  defaulted?: string[];
  /** This changes what the previous call made ("make it bigger"). Replace that, at the same position, instead of adding another. */
  amends?: true;
  /** "Next to it" or "by the tree": beside what an earlier call of this turn makes (its index), or beside a candidate. */
  near?: { call: number } | { candidate: string };
  /** Only for an action with `takesParts`. The app has to check what is in them. */
  parts?: { part: string; place: string; size: number; material: string }[];
}

export const EMOTES = ['happy', 'thinking', 'confused', 'excited', 'sorry', 'neutral'] as const;
export type Emote = (typeof EMOTES)[number];

export interface TraceEntry {
  stage: 'guard' | 'segment' | 'style' | 'path' | 'intent' | 'params' | 'validate' | 'execute' | 'reply' | 'output_guard' | 'service';
  /** Who decided: "code", or a decider's name. */
  decider: string;
  /** Which step of a compound request, from 0. */
  step?: number;
  question?: string;
  options?: string[];
  answer?: unknown;
  probability?: number;
  ms?: number;
  costUsd?: number;
  tokens?: number;
  /** Where in the tree or graph this was asked, such as "kind" or "build". */
  node?: string;
  /** The number of the question in a row, from 1. */
  hop?: number;
  /** On the first entry of each request to a model. One request can hold several questions. */
  request?: true;
  /** Asked ahead of time, and not needed in the end. */
  unused?: true;
  note?: string;
}

export interface TurnResult {
  calls: ActionCall[];
  reply: string;
  emote: Emote;
  focus?: string;
  blocked?: { reason: string };
  trace: TraceEntry[];
  /** What the app said about each call, when `execute` was given. */
  results?: ExecResult[];
}

/** What the app says after it tried a call. */
export interface ExecResult {
  ok: boolean;
  /** In plain words, for the reply: "I built a stone tower", or why it didn't work. */
  message?: string;
  /** What the call made or changed, so that "it" means this in the next turn. */
  object?: { id: string; refType: string; label?: string };
}

export type Execute = (call: ActionCall, about: { index: number; input: TurnInput }) => Promise<ExecResult | void> | ExecResult | void;

export interface ProgressEvent {
  /** "focus" has the candidate's id as detail. "acting" has the action's title. */
  stage: 'guard' | 'understanding' | 'focus' | 'acting' | 'replying' | 'done';
  detail?: string;
}
export type OnProgress = (event: ProgressEvent) => void;

/** What the agent decided to do, before anything was done. Plain JSON, so that it can cross a network. */
export interface Decision {
  kind: 'act' | 'chat' | 'clarify' | 'blocked';
  calls: ActionCall[];
  focus?: string;
  blocked?: { reason: string };
  /** What to ask the user. With "act", about the part that wasn't clear. */
  question?: string;
  /** What was asked for but can't be done now, and why, from `TurnInput.limits`. `question` says it in words. */
  limited?: Limited[];
  trace: TraceEntry[];
}

/** `option` is empty if the same goes for all of them. */
export interface Limited { action: string; param: string; option: string; reason: string }

export interface Reply {
  reply: string;
  emote: Emote;
  trace: TraceEntry[];
}

/** The part that thinks. The pipeline in this package is one. A remote agent service can be another. */
export interface TurnEngine {
  decide(input: TurnInput, onProgress?: OnProgress): Promise<Decision>;
  /** `results` is undefined if the app didn't say what happened. */
  reply(input: TurnInput, decision: Decision, results?: ExecResult[], onProgress?: OnProgress): Promise<Reply>;
}

export interface Agent extends TurnEngine {
  /** Decides, runs `execute` for each call if it was given, and replies. Never throws. */
  handle(input: TurnInput, onProgress?: OnProgress): Promise<TurnResult>;
  /** What the helper can do, in plain words, for a help panel. */
  describe(): string;
}
