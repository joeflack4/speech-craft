/** What a player can't have done right now, and why. Pip's helper is told, so it can say so instead of trying. */
import type { TurnInput } from '@speech-craft/shared';
import type { Game, GamePlayer } from './game';

export type Limits = NonNullable<TurnInput['limits']>;
type Provider = (game: Game, player: GamePlayer) => Limits;
const providers: Provider[] = [];
/** Called once for each message to Pip, so keep it quick. */
export function addLimits(provider: Provider): void { providers.push(provider); }

export function limitsFor(game: Game, player: GamePlayer): Limits {
  const all: Limits = {};
  for (const provide of providers) for (const [key, why] of Object.entries(provide(game, player))) all[key] = { ...all[key], ...why };
  return all;
}
