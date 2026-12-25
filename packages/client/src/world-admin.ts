/** Rename a world you made; delete and bring back worlds, for the one who runs the game. */
import type { DeletedWorld, WorldInfo } from '@speech-craft/shared';
import { whoAmI } from './me';
import { sum } from './parents';
import './world-admin.css';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = ''): HTMLElementTagNameMap[K] => {
  const made = document.createElement(tag);
  made.textContent = text;
  made.className = className;
  return made;
};
const button = (label: string, press: () => void, className = 'quiet') => {
  const made = el('button', label, className);
  made.type = 'button';
  made.onclick = press;
  return made;
};

export class WorldTools {
  private readonly row = el('div');
  private readonly told = el('p');
  private readonly rename = button('Rename', () => this.showRename());
  private readonly remove = button('Delete', () => this.showDelete());
  private readonly bin = button('Deleted worlds', () => void this.showDeleted());
  private readonly overlay = el('div', '', 'overlay');
  private readonly card = el('div', '', 'card');

  constructor(private readonly picked: () => WorldInfo | undefined, private readonly reload: () => Promise<void>) {}

  /** The buttons go on the page once there is one to show. */
  private mount(): void {
    if (this.row.isConnected) return;
    this.row.id = 'worldtools';
    this.row.append(this.rename, this.remove, this.bin);
    this.told.id = 'worldtold';
    this.told.setAttribute('role', 'status');
    document.getElementById('joinform')!.after(this.row, this.told);
    this.overlay.id = 'worlddialog';
    this.overlay.hidden = true;
    this.overlay.setAttribute('role', 'dialog');
    this.overlay.setAttribute('aria-modal', 'true');
    this.overlay.append(this.card);
    document.body.append(this.overlay);
    addEventListener('keydown', (e) => { if (!this.overlay.hidden && e.key === 'Escape') this.close(); });
  }

  /** When the list is drawn again. */
  update(): void {
    void whoAmI().then(async ({ owner, hosted }) => {
      // Only its maker names a world. Deleting and bringing back are for the one who runs the game.
      const mine = this.picked()?.kind === 'mine' || (owner && !hosted);
      if (!owner && !mine && !this.row.isConnected) return;
      this.mount();
      this.rename.hidden = !mine;
      this.remove.hidden = !owner;
      if (!owner) this.bin.hidden = true;
      this.row.hidden = !owner && !mine;
      if (owner) this.bin.hidden = !(await this.deleted()).length;
    });
  }

  private async deleted(): Promise<DeletedWorld[]> {
    try {
      const res = await fetch('/api/deleted-worlds');
      return res.ok ? await res.json() : [];
    } catch { return []; }
  }

  private show(title: string, ...body: HTMLElement[]): void {
    this.told.textContent = '';
    const problem = el('p', '', 'wrong');
    problem.setAttribute('role', 'alert');
    this.card.replaceChildren(el('h2', title), ...body, problem);
    this.overlay.hidden = false;
  }

  private close(): void {
    this.overlay.hidden = true;
    this.card.replaceChildren();
  }

  /** Asks the server, and shows why not in the window. */
  private async ask(method: string, path: string, body?: object): Promise<boolean> {
    let message = "That didn't work. Try again.";
    try {
      const res = await fetch(path, { method, headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
      if (res.ok) return true;
      message = (await res.json()).message ?? message;
    } catch { /* The server is gone, or said something else. */ }
    const problem = this.card.querySelector(':scope > .wrong');
    if (problem) problem.textContent = message;
    return false;
  }

  private showRename(): void {
    const world = this.picked();
    if (!world) return;
    const form = el('form');
    const name = el('input');
    Object.assign(name, { value: world.name, maxLength: 30, autocomplete: 'off' });
    name.setAttribute('aria-label', 'New name of the world');
    form.append(name, el('button', 'Save', 'big'), button('Cancel', () => this.close(), 'big quiet'));
    form.onsubmit = (e) => {
      e.preventDefault();
      void this.ask('POST', `/api/worlds/${world.id}/rename`, { name: name.value }).then(async (ok) => {
        if (!ok) return;
        this.close();
        await this.reload();
      });
    };
    this.show(`Rename "${world.name}"`, form);
    name.select();
  }

  private showDelete(): void {
    const world = this.picked();
    if (!world) return;
    const keep = button('No, keep it', () => this.close(), 'big');
    this.show(`Delete "${world.name}"?`,
      el('p', 'It moves to "Deleted worlds", where "Bring back" returns it. Nothing in it is lost.'),
      keep,
      sum('Delete this world', () => void this.ask('DELETE', `/api/worlds/${world.id}`).then(async (ok) => {
        if (!ok) return;
        this.close();
        await this.reload();
        this.told.textContent = `"${world.name}" is in "Deleted worlds". "Bring back" returns it.`;
      })));
    keep.focus();
  }

  private async showDeleted(): Promise<void> {
    const worlds = await this.deleted();
    const rows = worlds.map((world) => {
      const row = el('div', '', 'deletedworld');
      const name = el('span');
      name.append(el('b', world.name), el('small', `deleted ${new Date(world.deletedAt).toLocaleDateString()}`));
      row.append(name, button('Bring back', () => void this.ask('POST', `/api/deleted-worlds/${world.id}/restore`).then(async (ok) => {
        if (!ok) return;
        this.close();
        await this.reload();
        this.told.textContent = 'Welcome back! It is in your worlds again.';
      }), ''), button('Remove for good', () => this.showDestroy(world)));
      return row;
    });
    this.show('Deleted worlds', el('p', 'These are kept until somebody removes them for good.'),
      ...(rows.length ? rows : [el('p', 'There are none.')]), button('Back', () => this.close(), 'big'));
  }

  private showDestroy(world: DeletedWorld): void {
    const keep = button('No, keep it', () => void this.showDeleted(), 'big');
    this.show(`Remove "${world.name}" for good?`,
      el('p', 'Everything built in it will be gone. This cannot be undone.'),
      keep,
      sum('Remove for good', () => void this.ask('DELETE', `/api/deleted-worlds/${world.id}`).then(async (ok) => {
        if (!ok) return;
        this.close();
        await this.reload();
      })));
    keep.focus();
  }
}
