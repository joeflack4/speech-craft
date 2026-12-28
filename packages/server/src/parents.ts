/** "For parents" on the server: keeps this computer's switches and the answer to the notice in parents.json, and holds visits to a friend to them as well. */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { dirname, join } from 'node:path';
import express, { type Express } from 'express';
import { listOf, readAnswer, readSwitches, type HelperAnswer, type ParentsInfo, type Safety, type ServerMessage, type Switches } from '@speech-craft/shared';
import { sttConfig } from './stt';

export const OFF = {
  chat: 'Chat between players is switched off on this computer. You can still talk to Pip!',
  voice: 'Voice is switched off on this computer. You can type to me instead!',
  friends: 'Playing with friends is switched off on this computer. A grown-up can change that in "For parents".',
  friendsHere: 'Playing from another computer is switched off here.',
};

export class Parents {
  readonly #file: string;
  switches: Switches;
  agreed: HelperAnswer | undefined;
  /** Ends each visit to a game elsewhere that is going on. For when "Playing with friends" is switched off. */
  readonly visits = new Set<() => void>();

  constructor(dataDir: string) {
    this.#file = join(dataDir, 'parents.json');
    this.switches = readSwitches({});
    if (!existsSync(this.#file)) return;
    try {
      const saved = JSON.parse(readFileSync(this.#file, 'utf8'));
      this.switches = readSwitches(saved);
      this.agreed = readAnswer(saved?.agreed);
    } catch (err) {
      // Somebody had set them, so the careful side is off.
      this.switches = { helper: false, voice: false, chat: false, friends: false };
      console.error('parents.json is damaged, so all its switches are off:', (err as Error).message);
    }
  }

  /** Has the grown-up here agreed to the words going to all of these? */
  allows(online: string[]): boolean {
    return online.length > 0 && this.agreed?.yes === true && this.agreed.to === listOf(online);
  }

  change(patch: unknown): void {
    const next = readSwitches(patch, this.switches);
    const agreed = readAnswer((patch as { agreed?: unknown } | null)?.agreed) ?? this.agreed;
    mkdirSync(dirname(this.#file), { recursive: true });
    writeFileSync(`${this.#file}.tmp`, JSON.stringify({ ...next, agreed }));
    renameSync(`${this.#file}.tmp`, this.#file);
    this.switches = next;
    this.agreed = agreed;
  }
}

/** `canChange`: is this a page on this computer? */
export function parentRoutes(app: Express, parents: Parents, online: string[], canChange: (req: IncomingMessage) => boolean, changed: () => void): void {
  const info = (req: IncomingMessage): ParentsInfo => ({
    switches: parents.switches, canChange: canChange(req), online, localVoice: sttConfig() !== null, ...(canChange(req) ? { agreed: parents.agreed } : {}),
  });
  app.get('/api/parents', (req, res) => { res.set('Cache-Control', 'no-store').json(info(req)); });
  app.put('/api/parents', express.json({ limit: '4kb' }), (req, res) => {
    if (!canChange(req)) { res.status(403).json({ message: 'Only the computer that runs the game can change this.' }); return; }
    try {
      parents.change(req.body);
    } catch (err) {
      console.error('could not save parents.json:', err);
      res.status(500).json({ message: "That couldn't be saved." });
      return;
    }
    changed();
    res.json(info(req));
  });
}

const host = (url: string) => URL.parse(url)?.hostname ?? 'another company';

/** Who a message goes to, for the notice. */
export function receivers(deciders: string[], client: { model: string } | null, env: Record<string, string | undefined>): string[] {
  const out: string[] = [];
  if (env.AGENT_SERVICE_URL && env.AGENT_SERVICE_KEY) out.push(host(env.AGENT_SERVICE_URL));
  if (deciders.includes('jev')) out.push('TypeSafe, whose model Jev works out what you mean');
  if (client || deciders.includes('llm')) {
    const provider = client?.model.split(':')[1];
    out.push(env.LLM_BASE_URL && !/huggingface\.co/.test(env.LLM_BASE_URL) ? host(env.LLM_BASE_URL)
      : `Hugging Face, which passes it on to ${provider ? `the company that runs the chat model (${provider})` : 'a company that runs the chat model'}`);
  }
  return out;
}

/** Between our own page and a friend's game: our switches count there too, whatever the friend's say. */
export class VisitFilter {
  private me = { id: '', name: '' };
  constructor(private readonly parents: Parents) {}

  /** `send` goes to the friend, `answer` back to our page. */
  out(raw: string): { send?: string; answer?: ServerMessage } {
    const { helper, chat } = this.parents.switches;
    if (helper && chat) return { send: raw };
    let msg;
    try { msg = JSON.parse(raw); } catch { return {}; }
    if (msg?.type === 'chat' && !chat) return { answer: { type: 'chat', role: 'system', from: 'game', text: OFF.chat } };
    if (msg?.type === 'agent_request') return { send: JSON.stringify({ ...msg, online: helper && msg.online === true, quiet: !chat || msg.quiet === true }) };
    return { send: raw };
  }

  /** Null: not for our page. */
  in(raw: string): string | null {
    const { helper, chat } = this.parents.switches;
    let msg;
    try { msg = JSON.parse(raw) as ServerMessage; } catch { return null; }
    // It comes from another computer, so it can be anything.
    if (typeof msg?.type !== 'string') return null;
    if (this.me.id && helper && chat) return raw;
    if (msg.type === 'welcome') this.me = { id: msg.id, name: msg.name };
    if (msg.type === 'welcome' || msg.type === 'safety') return JSON.stringify({ ...msg, safety: this.held(msg.safety) });
    if (chat) return raw;
    if (msg.type === 'chat' && msg.role === 'user' && msg.from !== this.me.name) return null;
    // Pip's answer to somebody else may repeat what they said.
    if (msg.type === 'agent_event' && msg.stage === 'result' && msg.requesterId !== this.me.id) return null;
    return raw;
  }

  private held(safety: Partial<Safety> | null | undefined): Safety {
    const { helper, chat } = this.parents.switches;
    const online = helper && Array.isArray(safety?.online) ? safety.online.filter((name) => typeof name === 'string') : [];
    return { online, chat: chat && safety?.chat === true };
  }
}
