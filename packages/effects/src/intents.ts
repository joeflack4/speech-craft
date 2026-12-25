/** The answers to "what does the user want?" that aren't one of the app's actions. */
export const CHAT = 'chat';
export const UNCLEAR = 'unclear';
export const CHANGE_LAST = 'change_last';
/** "Something that isn't in this list", where a list leaves out what can't be done now. */
export const OTHER = 'not_listed';
/** Only in the graph: nothing is left to do, and only say what is missing. */
export const DONE = 'done';
export const TELL = 'tell';
export const RESERVED: readonly string[] = [CHAT, UNCLEAR, CHANGE_LAST, OTHER, DONE, TELL];
