/** Renaming, deleting and bringing back worlds: for whoever made them, and for the one who runs the game. */
import type { IncomingMessage } from 'node:http';
import express, { type Express, type Request, type Response } from 'express';
import type { WorldInfo } from '@speech-craft/shared';
import { MAX_OWN_WORLDS, MAX_WORLDS, type KeptWorld, type Worlds } from './worlds';

/** What tells whose a world is, whether it is in the list or deleted. */
type Owned = Pick<KeptWorld, 'id' | 'maker'>;

export interface WorldDeps {
  /** The one who runs the game, who looks after everybody's worlds. */
  isOwner(req: IncomingMessage): boolean;
  /** May this request come in at all? */
  mayAsk(req: IncomingMessage): boolean;
  /** Did this browser make the world? */
  made(req: IncomingMessage, world: Owned): boolean;
  moderate(text: string): string | null;
  /** Lets go of a world. False while somebody has it open. */
  shut(id: string): Promise<boolean>;
  /** May this request name this world? Its maker may. */
  mayRename(req: IncomingMessage, world: KeptWorld): boolean;
  /** A world as a page is told of it. */
  shown(req: IncomingMessage, world: KeptWorld): WorldInfo;
}

export function worldRoutes(app: Express, worlds: Worlds, { isOwner, mayAsk, made, moderate, shut, mayRename, shown }: WorldDeps): void {
  const say = (res: Response, status: number, message: string) => { res.status(status).json({ message }); };
  /** Runs `work` for a world in `among` that is this browser's own, or any for the owner. Paths are only made from those ids. */
  const forKeeper = (among: () => Owned[], work: (req: Request, res: Response, id: string) => unknown) => async (req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    if (!mayAsk(req)) return say(res, 403, 'Not allowed.');
    const world = among().find((w) => w.id === req.params.id);
    if (!world) return say(res, 404, 'That world is not here any more.');
    if (!isOwner(req) && !made(req, world)) return say(res, 403, 'Only the one who made this world can do this.');
    try { await work(req, res, world.id); } catch (err) {
      console.error('could not change a world:', err);
      say(res, 500, "That didn't work. Try again.");
    }
  };
  const all = () => worlds.list();
  const gone = () => worlds.deleted();
  /** Everybody else has a limit, so that one browser can't fill the disk. */
  const fullOf = (req: IncomingMessage, among: Owned[]) => !isOwner(req) && among.filter((w) => made(req, w)).length >= MAX_OWN_WORLDS;

  app.post('/api/worlds/:id/rename', express.json({ limit: '2kb' }), (req, res) => {
    res.set('Cache-Control', 'no-store');
    const world = all().find((w) => w.id === req.params.id);
    if (!world || !mayRename(req, world)) return say(res, world ? 403 : 404, world ? 'Only the one who made this world can name it.' : 'That world is not here any more.');
    const name = typeof req.body?.name === 'string' ? req.body.name : '';
    if (moderate(name)) return say(res, 400, 'Please pick a different name.');
    try {
      const renamed = worlds.rename(world.id, name);
      if (!renamed) return say(res, 400, 'Type a name for the world.');
      res.json(shown(req, renamed));
    } catch (err) {
      console.error('could not rename a world:', err);
      say(res, 500, "That didn't work. Try again.");
    }
  });
  app.delete('/api/worlds/:id', forKeeper(all, async (req, res, id) => {
    const mayNot = () => {
      if (all().length < 2) return 'This is your only world. Make another one first.';
      return fullOf(req, gone()) ? `You have ${MAX_OWN_WORLDS} deleted worlds already. Remove one of them for good first.` : undefined;
    };
    const before = mayNot();
    if (before) return say(res, 409, before);
    const isShut = await shut(id);
    // It may have been written first, and somebody else may have deleted a world meanwhile.
    if (!worlds.get(id)) return say(res, 404, 'That world is not here any more.');
    const now = mayNot();
    if (now) return say(res, 409, now);
    if (!isShut) return say(res, 409, 'Somebody is playing in that world. Try again when they have left.');
    worlds.remove(id);
    res.json({ ok: true });
  }));
  app.get('/api/deleted-worlds', (req, res) => {
    if (!mayAsk(req)) return say(res, 403, 'Not allowed.');
    const owner = isOwner(req);
    res.set('Cache-Control', 'no-store').json(gone().filter((w) => owner || made(req, w)).map(({ maker: _maker, ...world }) => world));
  });
  app.post('/api/deleted-worlds/:id/restore', forKeeper(gone, (req, res, id) => {
    if (all().length >= MAX_WORLDS) return say(res, 409, `There is only room for ${MAX_WORLDS} worlds.`);
    if (fullOf(req, all())) return say(res, 409, `You can have ${MAX_OWN_WORLDS} worlds here. Delete one first.`);
    res.json(shown(req, worlds.restore(id)));
  }));
  app.delete('/api/deleted-worlds/:id', forKeeper(gone, (_req, res, id) => {
    worlds.destroy(id);
    res.json({ ok: true });
  }));
}
