/** Pip's turn: what happens when a player says something to the helper, from the limits to the answer. */
import {
  PIP_WORDS, thinkingFrom,
  type ClientMessage, type Decision, type PipState, type Safety, type ServerMessage, type ThinkingOptions, type TurnInput, type TurnResult, type Vec3,
} from '@speech-craft/shared';
import { PERSONA, type Helper, type Moderate } from './agent';
import { fixesFor } from './build-limits';
import { carryOut } from './carry-out';
import { buildContext } from './context';
import { AskLimit } from './door';
import { findPlace, placeQuestion } from './features/find';
import { pipTurn } from './features/pip';
import { bagOf, countItems } from './inventory';
import { limitsFor } from './limits';
import type { Parents } from './parents';
import { turnMemory } from './pip-memory';
import { answerByWord, askFirst, dropPreview } from './preview';
import { recipeAnswer } from './recipe-help';
import type { Player, Room, Rooms, Said } from './rooms';

const AGENT_TIMEOUT = 60_000;
/** Time for the helper to turn and look before the world changes. */
const LOOK_MS = 350;

function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('agent timed out')), AGENT_TIMEOUT); });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

/** Whether Pip's models are there, and what the grown-up switches let through. */
export interface PipStatus {
  safety(): Safety;
  state(): PipState;
  /** Tells everyone when Pip's models come or go. */
  tell(): void;
}

export function pipStatus(parents: Parents, helper: Helper, rooms: Rooms): PipStatus {
  const state = (): PipState => (parents.switches.helper && helper.health ? helper.health.state() : { mode: 'full' });
  let told = JSON.stringify(state());
  return {
    safety: () => ({ online: parents.switches.helper ? helper.online : [], chat: parents.switches.chat }),
    state,
    tell: () => {
      const now = JSON.stringify(state());
      if (now === told) return;
      told = now;
      for (const room of rooms.all()) room.game.tell('pip:state', state());
    },
  };
}

export interface PipTurnDeps {
  rooms: Rooms;
  parents: Parents;
  helper: Helper;
  pip: PipStatus;
  moderate: Moderate;
}

export type AgentRequest = Extract<ClientMessage, { type: 'agent_request' }>;

export function makePipTurn({ rooms, parents, helper, pip, moderate }: PipTurnDeps): (room: Room, player: Player, msg: AgentRequest) => Promise<void> {
  const asks = new AskLimit();

  return async function handleAgent(room: Room, player: Player, { text, view, ...asked }: AgentRequest): Promise<void> {
    const { state, history } = room;
    // The player's own page, the switch, and the grown-up at the computer that hosts must all say yes.
    const online = asked.online === true && parents.switches.helper && parents.allows(helper.online);
    const quiet = asked.quiet === true || !parents.switches.chat;
    const note = (role: Said['role'], speaker: string, words: string) => rooms.remember(room, { role, speaker, text: words, online, ...(quiet ? { only: player.id } : {}) });
    const tellOthers = (msg: ServerMessage) => { if (!quiet) rooms.broadcast(room, msg, player.id); };
    if (player.agentBusy) { rooms.send(player, { type: 'error', message: `${PERSONA.name} is still working on your last request.` }); return; }
    if (!asks.take(player.session, player.from)) { rooms.send(player, { type: 'error', message: 'Slow down a little! Try again in a minute.' }); return; }
    player.agentBusy = true;
    room.working++;
    // The speaker sees their own words at once. Others only after the checks have passed.
    rooms.send(player, { type: 'chat', role: 'user', from: player.name, text });
    const thinking = (detail?: string) => rooms.broadcast(room, { type: 'agent_event', requesterId: player.id, stage: 'thinking', detail });
    thinking();
    /** Lets a big build appear part by part. */
    let reveal = () => {};
    let memory: ReturnType<typeof turnMemory> | undefined;
    try {
      // "How do I make a pickaxe?" is answered from the recipe list, with no model.
      const known = !moderate(text) && recipeAnswer(text, room.game.settings, room.game.settings.mode === 'survival' ? countItems(bagOf(room.game, player)) : {});
      if (known) {
        const event = { type: 'agent_event' as const, requesterId: player.id, stage: 'result' as const, reply: known, emote: 'happy' as const, results: [], trace: [] };
        tellOthers({ type: 'chat', role: 'user', from: player.name, text });
        note('user', player.name, text);
        note('agent', PERSONA.name, known);
        rooms.send(player, event);
        tellOthers(event);
        return;
      }
      // So is "is there anything to find here?", from what the world says is there.
      const wanted = !moderate(text) && placeQuestion(text);
      if (wanted) {
        const found = findPlace(room.game, player, wanted);
        const reply = `${found.message}.`.replace(/([.!?])\.$/, '$1');
        const event = {
          type: 'agent_event' as const, requesterId: player.id, stage: 'result' as const, reply, emote: 'happy' as const,
          focusPosition: found.position, results: [{ action: 'find_place', ...found }], trace: [],
        };
        tellOthers({ type: 'chat', role: 'user', from: player.name, text });
        note('user', player.name, text);
        note('agent', PERSONA.name, reply);
        rooms.send(player, event);
        tellOthers(event);
        return;
      }
      // "Yes", "no" and "move it here" to a build that is waiting are settled here.
      const answered = !moderate(text) && answerByWord(room.game, player, text, view);
      if (answered) {
        rooms.flushEdits(room, 'player');
        tellOthers({ type: 'chat', role: 'user', from: player.name, text });
        note('user', player.name, text);
        note('agent', PERSONA.name, answered.reply);
        return;
      }
      const ctx = pipTurn(room.game, player, buildContext(state, view, player.name), text);
      // What was said to the offline helper never reaches a model later on.
      const before = history.filter((h) => (h.online || !online) && (!h.only || h.only === player.id)).slice(-12).map(({ role, speaker, text: words }) => ({ role, speaker, text: words }));
      // Nothing of a mod that is off here is offered.
      const agent = helper.for?.(room.game.settings, online) ?? (online ? helper.agent : helper.offline);
      const sessionId = `${player.session}:${room.id}`;
      memory = turnMemory(helper, room.game, player, sessionId, online, ctx, text);
      const input: TurnInput = {
        text, speaker: player.name, sessionId, history: before,
        context: { summary: ctx.summary, candidates: ctx.candidates }, limits: limitsFor(room.game, player), fixes: fixesFor(room.game, player),
          thinking: thinkingFrom(room.game.options<ThinkingOptions>('thinking')),
      };
      const twoStep = !!(agent.decide && agent.reply);
      let lookedAt = 0;
      const progress = (e: { stage: string; detail?: string }) => {
        if (e.stage === 'focus') {
          const position = ctx.candidates.find((c) => c.id === e.detail)?.meta?.position as Vec3 | undefined;
          if (position) {
            lookedAt = Date.now();
            rooms.send(player, { type: 'agent_event', requesterId: player.id, stage: 'focus', focusPosition: position });
          }
        } else if (e.stage !== 'done') thinking(e.stage);
      };
      const decided: Decision | TurnResult = await withTimeout<Decision | TurnResult>(twoStep ? agent.decide!(input, progress) : agent.handle(input, progress));

      if (player.removed) return;
      if (!decided.blocked) {
        if (!moderate(text)) {
          tellOthers({ type: 'chat', role: 'user', from: player.name, text });
          note('user', player.name, text);
        }
        const wait = lookedAt + LOOK_MS - Date.now();
        if (lookedAt && decided.calls.length && wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      }
      const ask = decided.blocked ? undefined : memory.ask(decided.calls);
      const calls = decided.blocked || ask ? [] : decided.calls;
      // A big build waits for a yes. Anything quick that came with it is done now.
      const held = calls.length ? askFirst(room.game, player, { text, view, calls, quiet }) : undefined;
      const now = held ? calls.filter((_, i) => !held.held.has(i)) : calls;
      const carried = carryOut(room.game, player, now, ctx);
      const { outcome } = carried;
      reveal = carried.reveal;
      let result: TurnResult;
      if (ask) result = { calls, reply: ask, emote: 'confused', trace: decided.trace };
      else if (twoStep) {
        const decision = decided as Decision;
        const done = outcome.results.map((r) => ({ ok: r.ok, message: r.message, object: r.objectId ? { id: r.objectId, refType: 'object' } : undefined }));
        // One for each call, in order, with what waits counted as done.
        let next = 0;
        const results = held ? calls.map((_, i) => (held.held.has(i) ? { ok: true, message: held.reply, object: undefined } : done[next++])) : done;
        // A build that waits for a yes is asked about in the game's words, so no model is asked for any.
        const said = await withTimeout(agent.reply!(held ? { ...input, plain: true } : input, decision, results));
        result = { ...decision, ...said, trace: [...decision.trace, ...said.trace] };
      } else result = decided as TurnResult;

      // What happened to the calls of this turn says whether the models are there.
      const unchecked = result.blocked?.reason === 'unchecked';
      if (online) { helper.health?.note(result.trace, unchecked); pip.tell(); }

      const failures = outcome.results.filter((r) => !r.ok).map((r) => `${r.message}.`);
      const allFailed = failures.length > 0 && failures.length === outcome.results.length;
      // A one-step agent spoke before anything was done, so a big build's plan is told in the game's words.
      const plans = outcome.results.filter((r) => r.ok && (r.action === 'build_plan' || r.action === 'find_place')).map((r) => `${r.message}.`);
      // A two-step agent has already worded any failures into its reply.
      const quick = held ? outcome.results.map((r) => `${r.message}.`) : [];
      let reply = held ? [...quick, held.reply].join(' ') : twoStep ? result.reply : allFailed ? failures.join(' ') : [...(plans.length ? plans : [result.reply]), ...failures].join(' ');
      reply += memory.named(calls);
      // "Try again in a little while" isn't so when the day's limit is reached.
      if (unchecked && pip.state().why === 'limit') reply = PIP_WORDS.resting.limit;
      const focus = ctx.candidates.find((c) => c.id === result.focus)?.meta?.position as Vec3 | undefined;
      const built = [...outcome.results].reverse().find((r) => r.ok && r.position)?.position;
      const event = {
        type: 'agent_event' as const, requesterId: player.id, stage: 'result' as const, reply, emote: allFailed ? 'sorry' as const : result.emote,
        focusPosition: held?.focusPosition ?? built ?? focus, results: outcome.results, blocked: result.blocked,
      };
      // Refusals are between the helper and the person who asked. The decision trace is too.
      rooms.send(player, { ...event, trace: result.trace });
      if (!result.blocked) {
        note('agent', PERSONA.name, reply);
        // The question is only for the one who asked.
        if (!held) tellOthers({ ...event, trace: [] });
        else if (quick.length) tellOthers({ ...event, reply: quick.join(' '), trace: [] });
      }
      // An offer of its own takes the next "yes".
      if (!held && reply.includes('Shall I?')) dropPreview(room.game, player);
    } catch (err) {
      console.error('agent request failed:', err);
      rooms.flushEdits(room, 'agent');
      rooms.send(player, { type: 'agent_event', requesterId: player.id, stage: 'result', reply: 'Oops, I got confused. Can you try again?', emote: 'sorry', results: [], trace: [] });
    } finally {
      memory?.done();
      reveal();
      player.agentBusy = false;
      room.working--;
    }
  };
}
