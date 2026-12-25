/** What each player's Pip is doing, for as long as that player is connected. */
import type { GamePlayer } from '../game';

export interface Fighter {
  /** The player's own switches: may Pip join fights, and is it shown at all. */
  fights: boolean;
  shown: boolean;
  /** Told to stop, until asked to fight again. */
  stopped: boolean;
  /** Asked to protect: takes on whatever comes close. */
  guard: boolean;
  target?: string;
  /** What the clients were last told it is after. */
  told?: string;
  readyAt: number;
  /** Hits, for the wear on its sword. */
  swings?: number;
  /** How the player's Pip looks, and what the others were last told of it: null for hidden. */
  look?: 'lantern' | 'friend';
  seenAs?: 'lantern' | 'friend' | null;
}
const fighters = new WeakMap<GamePlayer, Fighter>();
export function fighterOf(player: GamePlayer): Fighter {
  let f = fighters.get(player);
  if (!f) fighters.set(player, (f = { fights: true, shown: true, stopped: false, guard: false, readyAt: 0 }));
  return f;
}
export const willing = (f: Fighter) => f.fights && f.shown;
