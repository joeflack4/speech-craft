/**
 * What "it" means to Pip for each player, saved with the world so that it outlives a restart, and, for somebody who has
 * made nothing yet, the last thing built near them by anyone. Only ids and kinds are saved, never anything said.
 */
import type { ActionCall } from '@speech-craft/shared';
import type { SessionMemory } from '@speech-craft/effects';
import type { Helper } from './agent';
import type { TurnContext } from './context';
import type { Game, GamePlayer } from './game';
import type { WorldObject } from './state';

type Kept = ReturnType<SessionMemory['keep']>;
/** Online and offline Pip are kept apart, so that nothing said to the offline one reaches a model. */
interface Entry { name: string; on?: Kept; off?: Kept }

/** Players remembered in a world. The one longest away is forgotten first. */
export const MAX_REMEMBERED = 40;
/** How far off a build of somebody else's may be what "it" means. */
export const GUESS_RANGE = 24;
const IT = /\b(it|them|that one|this one)\b/i;
const REMOVES = new Set(['remove_object', 'clear_area']);

const saved = (game: Game) => game.data('pip-memory', () => ({ players: [] as Entry[] }));

function keep(game: Game, name: string, side: 'on' | 'off', kept: Kept): void {
  if (!kept.it && !kept.last) return;
  const data = saved(game);
  const old = data.players.find((p) => p.name === name);
  if (JSON.stringify(old?.[side]) === JSON.stringify(kept)) return;
  data.players = [...data.players.filter((p) => p !== old), { ...old, name, [side]: kept }].slice(-MAX_REMEMBERED);
  game.markDirty();
}

/** Has this player had something made or changed here? */
const done = (game: Game, name: string) => game.state.lastBy.has(name) || saved(game).players.some((p) => p.name === name);

/** The newest build close by, if the player could mean nothing else by "it". */
function guess(game: Game, player: GamePlayer, ctx: TurnContext, text: string): WorldObject | undefined {
  if (!IT.test(text) || done(game, player.name) || ctx.candidates.some((c) => c.focused && c.refType !== 'place')) return undefined;
  const near = new Map(ctx.candidates.filter((c) => c.refType === 'object' && (c.distance ?? Infinity) <= GUESS_RANGE).map((c) => [c.id, c]));
  const found = [...game.state.objects.values()].reverse().find((o) => !o.natural && near.has(o.id));
  // For the keyword stub, which reads it from the list.
  if (found) near.get(found.id)!.meta = { ...near.get(found.id)!.meta, last: true };
  return found;
}

/** For one request to Pip. Call `done` when it is over. */
export function turnMemory(helper: Helper, game: Game, player: GamePlayer, session: string, online: boolean, ctx: TurnContext, text: string) {
  const side = online ? 'on' : 'off';
  const memory = helper.memory?.(online);
  const before = saved(game).players.find((p) => p.name === player.name)?.[side];
  if (before) memory?.restore(session, before);
  const meant = guess(game, player, ctx, text);
  const takeBack = meant && memory?.lend(session, 'object', meant.id);
  const uses = (call: ActionCall) => !!meant && (Object.values(call.params).some((v) => v === meant.id || v === `place:near:${meant.id}`)
    || (!!call.near && 'candidate' in call.near && call.near.candidate.endsWith(meant.id)));
  return {
    /** A question to ask instead, when a guess would take away what another player built. */
    ask(calls: readonly ActionCall[]): string | undefined {
      if (!meant || meant.by === player.name || !calls.some((c) => REMOVES.has(c.action) && uses(c))) return undefined;
      return `Do you mean the ${meant.name}? Someone else built it, so point at it and tell me again.`;
    },
    /** Said after the reply, so that a wrong guess is seen. */
    named: (calls: readonly ActionCall[]) => (calls.some(uses) ? ` (I took "it" to be the ${meant!.name}.)` : ''),
    done(): void {
      takeBack?.();
      if (memory) keep(game, player.name, side, memory.keep(session));
    },
  };
}
