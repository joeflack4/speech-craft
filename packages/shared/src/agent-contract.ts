/**
 * Contract between the game and the agent library (to be provided by @speech-craft/effects).
 * The game declares a catalogue of discrete actions; the agent picks from it; the game executes.
 */
/** `quiet`: its words don't say which action is meant, because other things are called that too. */
export interface ChoiceOption { id: string; label: string; hint?: string; quiet?: boolean; clues?: string }

export type ParamSpec =
  | { kind: 'choice'; label: string; options: ChoiceOption[]; default?: string }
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
  /** What was done, in words. Braces hold parameter names. */
  done?: string;
  /** How sure (0 to 1) the agent has to be before doing this. For actions that are hard to take back. */
  minProbability?: number;
  /** The game reads the whole message for this one, such as a list of furniture, so one call does for all of it. */
  readsAll?: true;
  /** It makes one change to a thing that stands: the parameter `param` of what made it, given in its own `by`. */
  changes?: { param: string; by: string };
  /** It may come with `parts`, which the game checks itself. */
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

export interface Candidate { id: string; refType: string; label: string; focused?: boolean; distance?: number; meta?: Record<string, unknown> }

/** See `Thinking` in the library. */
export interface Thinking { style?: string; hopLimit?: number; filter?: boolean; deciders?: string[] }

export interface TurnInput {
  text: string;
  speaker: string;
  history: { role: 'user' | 'agent'; speaker?: string; text: string }[];
  context: { summary: string; candidates: Candidate[] };
  /**
   * What can't be done right now, and why, in plain words: by "action.parameter", then by option id, such as
   * `{ 'build_structure.structure': { castle: 'you need 40 more stone' } }`. What isn't listed is fine.
   */
  limits?: Record<string, Record<string, string>>;
  /** For some of those: what would make it possible. `offer` follows "I can", such as "make 8 ladders first". */
  fixes?: Record<string, Record<string, { call: { action: string; params: ActionCall['params'] }; offer: string }>>;
  /** How to work out what the message asks for. The agent's own way by default. */
  thinking?: Thinking;
  /** Whose memory to use for "it" and "make it bigger". */
  sessionId?: string;
  /** The app says it in its own words, so no model is asked to write any. */
  plain?: true;
}

export interface ActionCall {
  action: string;
  params: Record<string, string | number | boolean | null>;
  /** This changes what the previous call made ("make it bigger"): replace that instead of adding another. */
  amends?: true;
  /** Put it beside what an earlier call of this turn made (its index), or beside a candidate. */
  near?: { call: number } | { candidate: string };
  /** Parameters the user didn't mention, so they hold a default. */
  defaulted?: string[];
  /** For `build_plan`: parts made up one at a time, in place of a ready-made plan. Checked by `planFromChoices`. */
  parts?: { part: string; place: string; size: number; material: string }[];
}

export type Emote = 'happy' | 'thinking' | 'confused' | 'excited' | 'sorry' | 'neutral';

export interface TurnResult {
  calls: ActionCall[];
  reply: string;
  emote: Emote;
  focus?: string;
  blocked?: { reason: string };
  trace: unknown[];
}

export interface AgentProgress { stage: string; detail?: string }

/** Outcome of one ActionCall, reported back to the agent. */
export interface CallResult { action: string; ok: boolean; message: string; objectId?: string; position?: [number, number, number] }

/** What the game says happened to one call, in the shape the agent library takes it. */
export interface ExecResult { ok: boolean; message?: string; object?: { id: string; refType: string; label?: string } }

export interface Decision {
  kind: 'act' | 'chat' | 'clarify' | 'blocked';
  calls: ActionCall[];
  focus?: string;
  blocked?: { reason: string };
  question?: string;
  /** What was asked for but can't be done now, and why. */
  limited?: { action: string; param: string; option: string; reason: string }[];
  trace: unknown[];
}

export interface Agent {
  handle(input: TurnInput, onProgress?: (e: AgentProgress) => void): Promise<TurnResult>;
  /**
   * Optional two-step form. When an agent has both, the game decides, runs the calls, then asks for the reply,
   * so the reply can describe what really happened.
   */
  decide?(input: TurnInput, onProgress?: (e: AgentProgress) => void): Promise<Decision>;
  reply?(input: TurnInput, decision: Decision, results?: ExecResult[]): Promise<{ reply: string; emote: Emote; trace: unknown[] }>;
}

export interface AgentPersona { name: string; description: string; scope: string }
