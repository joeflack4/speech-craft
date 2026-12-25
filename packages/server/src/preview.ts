/**
 * "Build it here?": before a big build the player who asked is shown where it would go. It is worked out by trying the
 * very same calls on a copy of the world, so nothing changes and nothing leaves the bag until the yes. Then it is all
 * worked out again, and if it would come out differently the new outline is shown instead.
 */
import {
  B, BIG_BUILD, PREVIEW_SECONDS, asksFirst, inTheWay,
  type ActionCall, type Edit, type Emote, type PlayerView, type Vec3,
} from '@speech-craft/shared';
import { tooFull } from './caps';
import { carryOut } from './carry-out';
import { buildContext, type TurnContext } from './context';
import { executeCalls } from './executor';
import { craftInto, pipTurn } from './features/pip';
import type { Game, GamePlayer } from './game';
import { registerClientMessage, registerSystem } from './hooks';
import { bagOf, copySlots } from './inventory';
import { gearRequest } from './features/pip';
import { gearWords } from './pip-words';

/** What may be asked about first. */
const BUILDS = new Set(['build_structure', 'add_feature', 'build_plan', 'fill_area', 'copy_object', 'resize_object']);
/** Done at once beside a build that waits, as neither cares about the other. The rest waits with it, to stay in order. */
const QUICK = new Set(['set_time', 'set_weather', 'give_block', 'attack', 'stop_fighting', 'bring_animal', 'find_animal', 'pip_gear']);
const QUESTION = 'Build it here?';

export interface Request {
  text: string;
  view: PlayerView;
  calls: ActionCall[];
  /** Other players don't hear about it. */
  quiet: boolean;
}

interface Pending extends Request {
  seed: number;
  until: number;
  /** The context it was first asked in, for things the player has since looked away from. */
  first: TurnContext;
  shown: Look;
}

/** What one try would make. */
interface Look {
  /** Flat x, y, z of the solid blocks. */
  cells: number[];
  solid: Edit[];
  /** Which calls worked, and what they would put where: to tell whether a second try comes out the same. */
  signature: string;
  worked: number;
  big: boolean;
  names: string[];
}

export interface Answer { reply: string; emote: Emote; results: ReturnType<typeof executeCalls>['results']; focusPosition?: Vec3 }

const waiting = (game: Game) => game.scratch('preview', () => new Map<string, Pending>());

function contextFor(game: Game, player: GamePlayer, p: Omit<Pending, 'shown' | 'first' | 'until'>, first?: TurnContext): TurnContext {
  const ctx = pipTurn(game, player, buildContext(game.state, p.view, player.name), p.text);
  ctx.seed = p.seed;
  for (const c of first?.candidates ?? []) if (!ctx.candidates.some((x) => x.id === c.id)) ctx.candidates.push(c);
  for (const [id, at] of first?.places ?? []) if (!ctx.places.has(id)) ctx.places.set(id, at);
  for (const id of first?.objects.keys() ?? []) if (!ctx.objects.has(id) && game.state.objects.has(id)) ctx.objects.set(id, game.state.objects.get(id)!);
  return ctx;
}

/** Tries the builds on a copy of the world and the bag. */
function tryOut(game: Game, player: GamePlayer, calls: readonly ActionCall[], ctx: TurnContext): Look {
  const state = game.state.scratch();
  const bag = game.settings.mode === 'survival' ? copySlots(bagOf(game, player)) : undefined;
  // Crafting counts, so that a build it pays for is still asked about. It happens to the copy of the bag.
  const only = calls.map((c) => (BUILDS.has(c.action) || c.action === 'craft_item' ? c : { action: 'nothing', params: {} }));
  const act: NonNullable<TurnContext['pip']>['act'] = (action, params) =>
    ({ ok: action === 'craft_item' && !!bag && craftInto(game, player, bag, String(params.item), Number(params.count)), message: '' });
  const pip = ctx.pip && { ...ctx.pip, act, refuseUndo: () => null, moved: () => {} };
  const { results } = executeCalls(state, only, { ...ctx, places: new Map(ctx.places), pip }, player.name, bag);
  const solid = new Map<string, Edit>();
  const names: string[] = [];
  for (const [id, obj] of state.objects) {
    if (game.state.objects.get(id) === obj) continue;
    names.push(obj.name);
    for (const [x, y, z, b] of obj.cells) if (b !== B.air && state.get(x, y, z) === b) solid.set(`${x},${y},${z}`, [x, y, z, b]);
  }
  const edits = [...solid.values()];
  const worked = results.filter((r) => r.ok && r.action !== 'craft_item');
  return {
    solid: edits,
    cells: edits.flatMap(([x, y, z]) => [x, y, z]),
    signature: `${results.map((r) => Number(r.ok)).join('')}|${edits.map(String).sort().join(';')}`,
    worked: worked.length,
    big: edits.length > BIG_BUILD || worked.some((r) => r.action === 'build_plan'),
    names,
  };
}

const centre = (cells: readonly Edit[]): Vec3 | undefined => (cells.length
  ? [0, 1, 2].map((i) => cells.reduce((sum, c) => sum + c[i], 0) / cells.length) as Vec3 : undefined);

/** "Move it here" is for something new: a change to what stands already stays where that is. */
const movable = (calls: readonly ActionCall[]) => calls.every((c) => !c.amends && c.action !== 'resize_object');

function show(game: Game, player: GamePlayer, p: Pending): void {
  p.until = game.clock + PREVIEW_SECONDS;
  waiting(game).set(player.id, p);
  game.tell('preview:show', { cells: p.shown.cells, seconds: PREVIEW_SECONDS, move: movable(p.calls) }, player);
}

export function dropPreview(game: Game, player: GamePlayer): void {
  if (waiting(game).delete(player.id)) game.tell('preview:hide', {}, player);
}

export interface Asked {
  reply: string;
  focusPosition?: Vec3;
  /** Which of the calls wait for the yes. The others are to be done now. */
  held: ReadonlySet<number>;
}

/** Holds a big build back and shows where it would go. Undefined if there is nothing to ask about. */
export function askFirst(game: Game, player: GamePlayer, request: Request): Asked | undefined {
  if (!asksFirst(game.settings) || !request.calls.some((c) => BUILDS.has(c.action))) return undefined;
  // A full world says so instead of asking.
  if (tooFull(game.state, request.calls)) return undefined;
  const held = request.calls.flatMap((c, i) => (QUICK.has(c.action) && !c.near ? [] : [i]));
  // "Next to it" counts along the calls, which are fewer now.
  const calls = held.map((i): ActionCall => {
    const c = request.calls[i];
    return c.near && 'call' in c.near ? { ...c, near: { call: held.indexOf(c.near.call) } } : c;
  });
  const draft = { ...request, calls, seed: Math.floor(Math.random() * 1e9) };
  const first = contextFor(game, player, draft);
  const shown = tryOut(game, player, calls, first);
  // What can't be done goes the usual way, which says why.
  if (!shown.worked || !shown.big) return undefined;
  show(game, player, { ...draft, first, shown, until: 0 });
  const what = shown.names.length === 1 ? `the ${shown.names[0]}` : 'it';
  return { reply: `Here's where ${what} would go. ${QUESTION}`, focusPosition: centre(shown.solid), held: new Set(held) };
}

const say = (reply: string, emote: Emote = 'happy', results: Answer['results'] = [], focusPosition?: Vec3): Answer => ({ reply, emote, results, focusPosition });

/** Yes, no or "move it here" to what is waiting. `view` is where the player looks now. */
function answer(game: Game, player: GamePlayer, what: 'yes' | 'no' | 'move', view: PlayerView): Answer | undefined {
  const p = waiting(game).get(player.id);
  if (!p) return undefined;
  if (what === 'no') {
    dropPreview(game, player);
    return say("Okay, I won't build it.");
  }
  if (what === 'move') {
    if (!movable(p.calls)) return say(`This one stays where it is. ${QUESTION}`);
    const calls = p.calls.map((c): ActionCall => {
      const param = c.action === 'copy_object' ? 'to' : BUILDS.has(c.action) ? 'at' : undefined;
      if (!param) return c;
      const { near: _, ...rest } = c;
      return { ...rest, params: { ...c.params, [param]: 'place:crosshair' } };
    });
    const next = { ...p, calls, view };
    const shown = tryOut(game, player, calls, contextFor(game, player, next, p.first));
    if (!shown.worked) return say(`I can't build it over there. Look somewhere else and say "move it here".`, 'sorry');
    show(game, player, { ...next, shown });
    return say(`How about here? ${QUESTION}`, 'happy', [], centre(shown.solid));
  }
  const ctx = contextFor(game, player, p, p.first);
  const now = tryOut(game, player, p.calls, ctx);
  // If nothing can be built any more, the real try below says why.
  if (now.worked && now.signature !== p.shown.signature) {
    show(game, player, { ...p, shown: now });
    return say(`Things have changed, so here is how it looks now. ${QUESTION}`, 'neutral', [], centre(now.solid));
  }
  if (game.players.some((other) => inTheWay(game.state.get, now.solid.filter(([x, y, z, b]) => game.state.get(x, y, z) !== b), other.pos, 0.6, 1.8))) {
    return say('Someone is standing where it goes. Step out of the outline and say yes again.', 'sorry');
  }
  dropPreview(game, player);
  const { outcome, reveal } = carryOut(game, player, p.calls, contextFor(game, player, p, p.first));
  reveal();
  const results = outcome.results;
  const built = [...results].reverse().find((r) => r.ok && r.position)?.position;
  const reply = results.map((r) => `${r.message}.`).join(' ');
  return say(reply, results.some((r) => r.ok) ? 'excited' : 'sorry', results, built);
}

/** Answers, and tells the player, and the others if something was built where they can see it. */
function reply(game: Game, player: GamePlayer, what: 'yes' | 'no' | 'move', view: PlayerView): Answer | undefined {
  const quiet = waiting(game).get(player.id)?.quiet ?? true;
  const done = answer(game, player, what, view);
  if (!done) return undefined;
  const event = { type: 'agent_event' as const, requesterId: player.id, stage: 'result' as const, ...done, trace: [] };
  game.send(player, event);
  if (!quiet && done.results.some((r) => r.ok)) for (const other of game.players) if (other !== player) game.send(other, event);
  return done;
}

const WORDS: [RegExp, 'yes' | 'no' | 'move'][] = [
  [/^(yes|yes please|yeah|yep|yup|ok|okay|sure|do it|build it|go ahead|yes build it|yes do it)$/, 'yes'],
  [/^(no|no thanks|no thank you|nope|not here|don'?t|don'?t build it|cancel|never ?mind)$/, 'no'],
  [/^((no )?move it here|move it over here|move it there|move here|put it here( instead)?|over here( instead)?)$/, 'move'],
];

/** "Take this sword" and "give me my armor back" are read by code too. */
function gearAnswer(game: Game, player: GamePlayer, text: string): Answer | undefined {
  const words = gearWords(text);
  if (!words) return undefined;
  const { ok, message } = gearRequest(game, player, words);
  const done: Answer = { reply: `${message}.`.replace(/([.!?])\.$/, '$1'), emote: ok ? 'happy' : 'sorry', results: [{ action: 'pip_gear', ok, message }] };
  game.send(player, { type: 'agent_event', requesterId: player.id, stage: 'result', ...done, trace: [] });
  return done;
}

/** For a short, plain answer typed or said while something waits, or about Pip's things. Anything else is for the helper. */
export function answerByWord(game: Game, player: GamePlayer, text: string, view: PlayerView): Answer | undefined {
  const plain = text.toLowerCase().replace(/[^a-z' ]+/g, ' ').replace(/\bpip\b/g, ' ').replace(/\s+/g, ' ').trim();
  const what = WORDS.find(([words]) => words.test(plain))?.[1];
  return what ? reply(game, player, what, view) : gearAnswer(game, player, text);
}

const cellAt = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every((n) => Number.isInteger(n) && Math.abs(n) < 1e6);
function hitFrom(v: unknown): PlayerView['hit'] {
  const { block, adjacent } = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return cellAt(block) && cellAt(adjacent) ? { block, adjacent } : null;
}

/** The buttons and keys. */
registerClientMessage('preview:answer', (game, player, data) => {
  const { answer: what, yaw, pitch, hit } = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  if ((what !== 'yes' && what !== 'no' && what !== 'move') || player.vitals.dead) return;
  const p = waiting(game).get(player.id);
  if (!p) return;
  // Where they look, from where the server has them.
  const turned = typeof yaw === 'number' && Number.isFinite(yaw) && typeof pitch === 'number' && Number.isFinite(pitch);
  reply(game, player, what, turned ? { pos: [...player.pos], yaw, pitch, hit: hitFrom(hit) } : p.view);
});

registerSystem({
  id: 'preview',
  tick(game) { for (const player of game.players) if ((waiting(game).get(player.id)?.until ?? Infinity) <= game.clock) dropPreview(game, player); },
  playerLeft(game, player) { waiting(game).delete(player.id); },
});
