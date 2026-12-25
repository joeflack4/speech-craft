/** Renaming, deleting and bringing back worlds: only for a page on the computer that runs the game. */
import type { IncomingMessage } from 'node:http';
import express, { type Express, type Request, type Response } from 'express';
import { MAX_WORLDS, type Worlds } from './worlds';

export interface WorldDeps {
  isLocal(req: IncomingMessage): boolean;
  moderate(text: string): string | null;
  /** Lets go of a world. False while somebody has it open. */
  shut(id: string): boolean;
}

export function worldRoutes(app: Express, worlds: Worlds, { isLocal, moderate, shut }: WorldDeps): void {
  const say = (res: Response, status: number, message: string) => { res.status(status).json({ message }); };
  /** Runs `work` for a page here, and for a world that is in `among`: paths are only made from those ids. */
  const forHost = (among: (() => { id: string }[]) | null, work: (req: Request, res: Response, id: string) => void) => (req: Request, res: Response) => {
    if (!isLocal(req)) return say(res, 403, 'Only the computer that runs the game can do this.');
    res.set('Cache-Control', 'no-store');
    const id = among?.().find((w) => w.id === req.params.id)?.id;
    if (among && !id) return say(res, 404, 'That world is not here any more.');
    try { work(req, res, id ?? ''); } catch (err) {
      console.error('could not change a world:', err);
      say(res, 500, "That didn't work. Try again.");
    }
  };
  const all = () => worlds.list();
  const gone = () => worlds.deleted();

  app.post('/api/worlds/:id/rename', express.json({ limit: '2kb' }), forHost(all, (req, res, id) => {
    const name = typeof req.body?.name === 'string' ? req.body.name : '';
    if (moderate(name)) return say(res, 400, 'Please pick a different name.');
    const renamed = worlds.rename(id, name);
    if (!renamed) return say(res, 400, 'Type a name for the world.');
    res.json(renamed);
  }));
  app.delete('/api/worlds/:id', forHost(all, (_req, res, id) => {
    if (all().length < 2) return say(res, 409, 'This is your only world. Make another one first.');
    if (!shut(id)) return say(res, 409, 'Somebody is playing in that world. Try again when they have left.');
    worlds.remove(id);
    res.json({ ok: true });
  }));
  app.get('/api/deleted-worlds', forHost(null, (_req, res) => { res.json(gone()); }));
  app.post('/api/deleted-worlds/:id/restore', forHost(gone, (_req, res, id) => {
    if (all().length >= MAX_WORLDS) return say(res, 409, `There is only room for ${MAX_WORLDS} worlds.`);
    res.json(worlds.restore(id));
  }));
  app.delete('/api/deleted-worlds/:id', forHost(gone, (_req, res, id) => {
    worlds.destroy(id);
    res.json({ ok: true });
  }));
}
