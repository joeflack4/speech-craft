import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import express from 'express';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  MAX_TEXT, findSpawn, parseClientMessage,
  type Agent, type Decision, type PlayerInfo, type PlayerView, type ServerMessage, type TurnInput, type TurnResult, type Vec3,
} from '@speech-craft/shared';
import { PERSONA, loadModeration, makeHelper, type Helper } from './agent';
import { buildContext } from './context';
import { executeCalls } from './executor';
import { GameState } from './state';
import { sttConfig, transcribe } from './stt';

export interface ServerOptions {
  port?: number;
  host?: string;
  dataDir?: string;
  clientDir?: string;
  seed?: number;
  agent?: Agent;
}

interface Player extends PlayerInfo {
  ws: WebSocket;
  /** Whose memory the helper uses for "it". */
  session: string;
  agentBusy: boolean;
  agentTimes: number[];
  budget: number;
  budgetAt: number;
  hasState: boolean;
}

const MAX_PLAYERS = 16;
const AGENT_PER_MINUTE = 20;
const AGENT_TIMEOUT = 60_000;
/** Time for the helper to turn and look before the world changes. */
const LOOK_MS = 600;
const HIDDEN = "(Pip hid a message. Let's keep it friendly!)";

function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('agent timed out')), AGENT_TIMEOUT); });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

function sameOrigin(origin: string | undefined, host: string | undefined): boolean {
  if (!origin) return true; // non-browser clients
  try { return new URL(origin).host === host; } catch { return false; }
}

export async function startServer(options: ServerOptions = {}) {
  const dataDir = options.dataDir ?? 'data';
  const state = GameState.load(dataDir, options.seed ?? 1337);
  const helper: Helper = options.agent ? { agent: options.agent, kind: 'custom', deciders: [] } : await makeHelper(dataDir);
  const agent = helper.agent;
  const moderate = await loadModeration();
  const spawn = findSpawn(state.seed);
  const players = new Map<string, Player>();
  const history: TurnInput['history'] = [];
  let nextPlayer = 1;
  let sttRunning = 0;

  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Permissions-Policy': 'microphone=(self), camera=(), geolocation=()',
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self' blob:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    });
    next();
  });
  app.get('/api/health', (_req, res) => { res.json({ ok: true, players: players.size, stt: sttConfig() !== null, agent: helper.kind, deciders: helper.deciders }); });
  app.post('/api/stt', express.raw({ type: ['audio/*', 'application/octet-stream'], limit: '8mb' }), async (req, res) => {
    const cfg = sttConfig();
    if (!cfg) { res.status(501).json({ error: 'stt_not_configured', message: 'Local speech-to-text is not set up on this server.' }); return; }
    if (!sameOrigin(req.headers.origin, req.headers.host)) { res.status(403).json({ error: 'forbidden' }); return; }
    if (!Buffer.isBuffer(req.body) || !req.body.length) { res.status(400).json({ error: 'no_audio' }); return; }
    if (sttRunning >= 2) { res.status(429).json({ error: 'busy', message: 'Still listening to someone else. Try again.' }); return; }
    sttRunning++;
    try {
      res.json({ text: (await transcribe(req.body, cfg)).slice(0, MAX_TEXT) });
    } catch (err) {
      console.error('stt failed:', (err as Error).message);
      res.status(500).json({ error: 'stt_failed', message: "I couldn't understand that recording." });
    } finally {
      sttRunning--;
    }
  });
  if (options.clientDir && existsSync(join(options.clientDir, 'index.html'))) app.use(express.static(options.clientDir));

  const http = createServer(app);
  const wss = new WebSocketServer({
    server: http, path: '/ws', maxPayload: 16 * 1024,
    verifyClient: ({ req }: { req: { headers: { origin?: string; host?: string } } }) => sameOrigin(req.headers.origin, req.headers.host),
  });

  const send = (p: Player, msg: ServerMessage) => { if (p.ws.readyState === p.ws.OPEN) p.ws.send(JSON.stringify(msg)); };
  const broadcast = (msg: ServerMessage, except?: string) => { for (const p of players.values()) if (p.id !== except) send(p, msg); };
  const info = ({ id, name, pos, yaw, pitch }: Player): PlayerInfo => ({ id, name, pos, yaw, pitch });
  const flushEdits = (source: 'player' | 'agent') => {
    const edits = state.drainEdits();
    if (edits.length) broadcast({ type: 'edits', edits, source });
  };
  const remember = (role: 'user' | 'agent', speaker: string, text: string) => {
    history.push({ role, speaker, text });
    if (history.length > 30) history.shift();
  };

  function uniqueName(wanted: string): string {
    const base = wanted && wanted.toLowerCase() !== PERSONA.name.toLowerCase() && !moderate(wanted) ? wanted : 'Builder';
    let name = base;
    for (let i = 2; [...players.values()].some((p) => p.name === name); i++) name = `${base} ${i}`;
    return name;
  }

  async function handleAgent(player: Player, text: string, view: PlayerView): Promise<void> {
    const now = Date.now();
    player.agentTimes = player.agentTimes.filter((t) => now - t < 60_000);
    if (player.agentBusy) { send(player, { type: 'error', message: `${PERSONA.name} is still working on your last request.` }); return; }
    if (player.agentTimes.length >= AGENT_PER_MINUTE) { send(player, { type: 'error', message: 'Slow down a little! Try again in a minute.' }); return; }
    player.agentBusy = true;
    player.agentTimes.push(now);
    // The speaker sees their own words at once. Others only after the checks have passed.
    send(player, { type: 'chat', role: 'user', from: player.name, text });
    const thinking = (detail?: string) => broadcast({ type: 'agent_event', requesterId: player.id, stage: 'thinking', detail });
    thinking();
    try {
      const ctx = buildContext(state, view, player.name);
      const input: TurnInput = {
        text, speaker: player.name, sessionId: player.session, history: history.slice(-12),
        context: { summary: ctx.summary, candidates: ctx.candidates },
      };
      const twoStep = !!(agent.decide && agent.reply);
      let lookedAt = 0;
      const progress = (e: { stage: string; detail?: string }) => {
        if (e.stage === 'focus') {
          const position = ctx.candidates.find((c) => c.id === e.detail)?.meta?.position as Vec3 | undefined;
          if (position) {
            lookedAt = Date.now();
            send(player, { type: 'agent_event', requesterId: player.id, stage: 'focus', focusPosition: position });
          }
        } else if (e.stage !== 'done') thinking(e.stage);
      };
      const decided: Decision | TurnResult = await withTimeout<Decision | TurnResult>(twoStep ? agent.decide!(input, progress) : agent.handle(input, progress));

      if (!decided.blocked) {
        if (!moderate(text)) {
          broadcast({ type: 'chat', role: 'user', from: player.name, text }, player.id);
          remember('user', player.name, text);
        }
        const wait = lookedAt + LOOK_MS - Date.now();
        if (lookedAt && decided.calls.length && wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      }
      const outcome = executeCalls(state, decided.blocked ? [] : decided.calls, ctx, player.name);
      flushEdits('agent');
      if (outcome.timeChanged) broadcast({ type: 'time', time: state.time });
      if (outcome.teleport) { player.pos = outcome.teleport; send(player, { type: 'teleport', pos: outcome.teleport }); }
      if (outcome.give !== undefined) send(player, { type: 'give', block: outcome.give });

      let result: TurnResult;
      if (twoStep) {
        const decision = decided as Decision;
        const results = outcome.results.map((r) => ({ ok: r.ok, message: r.message, object: r.objectId ? { id: r.objectId, refType: 'object' } : undefined }));
        const said = await withTimeout(agent.reply!(input, decision, results));
        result = { ...decision, ...said, trace: [...decision.trace, ...said.trace] };
      } else result = decided as TurnResult;

      const failures = outcome.results.filter((r) => !r.ok).map((r) => `${r.message}.`);
      const allFailed = failures.length > 0 && failures.length === outcome.results.length;
      // A two-step agent has already worded any failures into its reply.
      const reply = twoStep ? result.reply : allFailed ? failures.join(' ') : [result.reply, ...failures].join(' ');
      const focus = ctx.candidates.find((c) => c.id === result.focus)?.meta?.position as Vec3 | undefined;
      const built = [...outcome.results].reverse().find((r) => r.ok && r.position)?.position;
      const event = {
        type: 'agent_event' as const, requesterId: player.id, stage: 'result' as const, reply, emote: allFailed ? 'sorry' as const : result.emote,
        focusPosition: built ?? focus, results: outcome.results, blocked: result.blocked,
      };
      // Refusals are between the helper and the person who asked. The decision trace is too.
      send(player, { ...event, trace: result.trace });
      if (!result.blocked) {
        remember('agent', PERSONA.name, reply);
        broadcast({ ...event, trace: [] }, player.id);
      }
    } catch (err) {
      console.error('agent request failed:', err);
      flushEdits('agent');
      send(player, { type: 'agent_event', requesterId: player.id, stage: 'result', reply: 'Oops, I got confused. Can you try again?', emote: 'sorry', results: [], trace: [] });
    } finally {
      player.agentBusy = false;
    }
  }

  wss.on('connection', (ws) => {
    let player: Player | undefined;
    ws.on('error', () => ws.terminate());
    ws.on('message', (data) => {
      const msg = parseClientMessage(data.toString());
      if (!msg) return;
      if (!player) {
        if (msg.type !== 'hello') return;
        if (players.size >= MAX_PLAYERS) { ws.close(1013, 'World is full'); return; }
        const id = `p${nextPlayer++}`;
        player = { id, session: msg.session ?? id, name: uniqueName(msg.name), pos: [...spawn] as Vec3, yaw: 0, pitch: 0, ws, agentBusy: false, agentTimes: [], budget: 40, budgetAt: Date.now(), hasState: false };
        players.set(id, player);
        send(player, {
          type: 'welcome', id, name: player.name, seed: state.seed, spawn, time: state.time,
          edits: state.world.serializeEdits(), players: [...players.values()].filter((p) => p.id !== id).map(info),
        });
        broadcast({ type: 'player_join', player: info(player) }, id);
        broadcast({ type: 'chat', role: 'system', from: 'game', text: `${player.name} joined.` }, id);
        return;
      }
      // Token bucket for edits and chat.
      const spend = () => {
        const now = Date.now();
        player!.budget = Math.min(40, player!.budget + ((now - player!.budgetAt) / 1000) * 20);
        player!.budgetAt = now;
        if (player!.budget < 1) return false;
        player!.budget--;
        return true;
      };
      switch (msg.type) {
        case 'state':
          player.pos = msg.pos; player.yaw = msg.yaw; player.pitch = msg.pitch; player.hasState = true;
          broadcast({ type: 'player_state', id: player.id, pos: msg.pos, yaw: msg.yaw, pitch: msg.pitch }, player.id);
          break;
        case 'edit': {
          const d = Math.hypot(msg.x + 0.5 - player.pos[0], msg.y + 0.5 - player.pos[1] - 1.6, msg.z + 0.5 - player.pos[2]);
          if (d <= 10 && spend() && msg.y > 1) {
            state.set(msg.x, msg.y, msg.z, msg.block);
            flushEdits('player');
          } else {
            // Rejected: put the sender's copy back.
            send(player, { type: 'edits', edits: [[msg.x, msg.y, msg.z, state.get(msg.x, msg.y, msg.z)]], source: 'player' });
          }
          break;
        }
        case 'chat': {
          if (!spend()) break;
          const reason = moderate(msg.text);
          if (!reason) { broadcast({ type: 'chat', role: 'user', from: player.name, text: msg.text }); break; }
          broadcast({ type: 'chat', role: 'system', from: 'game', text: HIDDEN }, player.id);
          send(player, {
            type: 'chat', role: 'system', from: 'game',
            text: reason === 'care' ? 'That sounds hard. Please tell a grown-up you trust. You are not alone.'
              : reason === 'private' ? "Let's keep addresses, phone numbers and passwords secret. I didn't send that."
                : "Let's keep it friendly! I didn't send that.",
          });
          break;
        }
        case 'agent_request':
          void handleAgent(player, msg.text, msg.view);
          break;
      }
    });
    ws.on('close', () => {
      if (!player) return;
      players.delete(player.id);
      broadcast({ type: 'player_leave', id: player.id });
      broadcast({ type: 'chat', role: 'system', from: 'game', text: `${player.name} left.` });
    });
  });

  const save = () => {
    if (!state.dirty) return;
    try { state.save(dataDir); } catch (err) { console.error('autosave failed:', err); }
  };
  const autosave = setInterval(save, 10_000);

  await new Promise<void>((resolve, reject) => {
    http.once('error', reject);
    http.listen(options.port ?? 8080, options.host ?? '0.0.0.0', () => { http.off('error', reject); resolve(); });
  });

  return {
    port: (http.address() as AddressInfo).port,
    state,
    async close(): Promise<void> {
      clearInterval(autosave);
      for (const client of wss.clients) client.terminate();
      wss.close();
      http.closeAllConnections();
      await new Promise<void>((resolve) => http.close(() => resolve()));
      save();
    },
  };
}
