/** The switches of "For parents". They belong to a computer, not to a world, and that computer's server keeps to them. */
export interface Switches {
  /** Off: Pip decides and answers with the rules on this computer, and nothing goes to a model. */
  helper: boolean;
  voice: boolean;
  /** Players can read what other players type. */
  chat: boolean;
  /** Inviting, joining, and other computers opening the game in a browser. */
  friends: boolean;
}

/** All on, as before there were switches. What goes to a company still waits for a grown-up to say yes to the notice. */
export const SWITCHES: Switches = { helper: true, voice: true, chat: true, friends: true };

export const readSwitches = (given: unknown, base: Switches = SWITCHES): Switches =>
  Object.fromEntries(Object.entries(base).map(([key, on]) => {
    const value = (given as Record<string, unknown> | null)?.[key];
    return [key, typeof value === 'boolean' ? value : on];
  })) as unknown as Switches;

/** What holds for a player in the world they are in. */
export interface Safety {
  /** Who gets to see what is said to Pip, in words. Empty: it stays on the computer that runs the world. */
  online: string[];
  chat: boolean;
}

/** GET /api/parents: this computer's own switches. */
export interface ParentsInfo {
  switches: Switches;
  /** Only a page on the computer itself can change them. */
  canChange: boolean;
  /** Who sees what is said to Pip, when the helper is on. Empty without keys. */
  online: string[];
  /** Local speech recognition is set up. */
  localVoice: boolean;
}
