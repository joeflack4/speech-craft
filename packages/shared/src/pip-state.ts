/** Whether Pip has its models, and the words for when it hasn't. The server works it out; see server/src/pip-health.ts. */

/** `simple`: it still helps, with fewer models. `resting`: no model can check a message, so it waits. */
export type PipMode = 'full' | 'simple' | 'resting';
export interface PipState { mode: PipMode; why?: 'limit' | 'unreachable' }

export const PIP_SIGN: Record<Exclude<PipMode, 'full'>, string> = { simple: 'Pip: simple mode', resting: 'Pip is resting' };
export const PIP_WORDS: Record<Exclude<PipMode, 'full'>, Record<NonNullable<PipState['why']>, string>> = {
  simple: {
    limit: "Pip is in simple mode for now, because some of today's thinking is used up. It can still help, so use short, clear words.",
    unreachable: "Pip is in simple mode for now, because it can't reach all of its helpers. It can still help, so use short, clear words.",
  },
  resting: {
    limit: "Pip has used up today's thinking, so it is resting. You can keep building by yourself! Pip gets more later on.",
    unreachable: "Pip can't reach its online helper right now, so it is waiting. You can keep building by yourself! Ask again in a little while.",
  },
};

/** What the host sees under Developer. A model without a key is missing. `resets` is when the counts start again. */
export interface PipUsage { jev?: { used: number; left: number }; chat?: { used: number; left: number }; resets: number }
