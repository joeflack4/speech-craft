/** "Online worlds" on the app's title screen: the worlds of the web version, reached through this computer's own server. */
import type { DeletedWorld, OnlineList, OnlineState, WorldInfo } from '@speech-craft/shared';

export const ONLINE_API = '/api/online';
/** Where somebody without the app plays in the same worlds. */
export const WEB_LINK = 'https://jf4.dev/speech-craft';
const UPDATE_LINK = 'https://github.com/joeflack4/speech-craft/releases/latest';

const EVERY_MS = 30_000;
/** The online game costs money while it is awake, so the list keeps itself up for this long after it was asked for. */
export const KEEP_UP_MS = 4 * 60_000;
/** Nobody has touched anything for this long: nobody is there. */
export const AWAY_MS = 60_000;
/** An answer that takes longer than this means that the online game was asleep. */
const WAKING_MS = 1500;

/** Whether to look at the list again by itself. All times in the same milliseconds. */
export const looksAgain = (now: number, asked: number, touched: number): boolean => now - asked < KEEP_UP_MS && now - touched < AWAY_MS;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, id = '', text = ''): HTMLElementTagNameMap[K] => {
  const made = document.createElement(tag);
  if (id) made.id = id;
  made.textContent = text;
  return made;
};
const button = (id: string, text: string, press: () => void) => {
  const made = el('button', id, text);
  made.type = 'button';
  made.className = 'quiet';
  made.onclick = press;
  return made;
};

export class OnlineWorlds {
  worlds: WorldInfo[] = [];
  deleted: DeletedWorld[] = [];
  /** The invite code is known to this computer. */
  joined = false;
  /** Why the list is not there, or not up to date. */
  problem = '';
  readonly list = el('div', 'onlineworlds');
  private readonly root = el('section', 'online');
  private readonly says = el('p', 'onlinesays');
  private readonly update = el('a', 'onlineupdate', 'Get the update');
  private readonly form = el('form', 'onlineform');
  private readonly code = el('input', 'onlinecode');
  private readonly open = button('onlineopen', 'Play online', () => this.showForm(true));
  private readonly again = button('onlinerefresh', 'Refresh', () => { this.asked = performance.now(); void this.refresh(); });
  private readonly leave = button('onlineforget', 'Forget the code', () => void this.forget());
  private asked = performance.now();
  private touched = performance.now();
  private running: Promise<boolean> | undefined;

  /** `changed`: the list has to be drawn again. */
  constructor(private readonly changed: () => void) {}

  /** Puts it on the title screen, below the worlds of this computer. Nothing online is contacted unless the code is known. */
  async start(): Promise<void> {
    const title = el('h3', 'onlinetitle', 'Online worlds');
    this.list.setAttribute('role', 'group');
    this.list.setAttribute('aria-labelledby', title.id);
    this.says.setAttribute('role', 'status');
    this.update.hidden = true;
    Object.assign(this.update, { href: UPDATE_LINK, target: '_blank', rel: 'noreferrer' });
    Object.assign(this.code, { maxLength: 60, autocomplete: 'off', spellcheck: false, placeholder: 'Invite code' });
    this.code.setAttribute('aria-label', 'Invite code of the online game');
    const go = el('button', '', 'Go in');
    this.form.append(this.code, go, button('', 'Cancel', () => this.showForm(false)));
    this.form.onsubmit = (e) => { e.preventDefault(); void this.enter(go); };
    const row = el('div', 'onlinebuttons');
    row.append(this.open, this.again, this.leave);
    this.root.append(title, this.list, this.says, this.update, this.form, row);
    document.getElementById('worldstitle')!.textContent = 'Worlds on this computer';
    document.getElementById('worlds')!.after(this.root);
    for (const type of ['pointermove', 'pointerdown', 'keydown']) addEventListener(type, () => { this.touched = performance.now(); }, { passive: true });
    setInterval(() => {
      if (!this.joined || document.getElementById('start')!.hidden || document.visibilityState !== 'visible' || document.body.classList.contains('no-friends')) return;
      if (looksAgain(performance.now(), this.asked, this.touched)) void this.refresh();
    }, EVERY_MS);
    this.showForm(false);
    try {
      const state = (await (await fetch(ONLINE_API)).json()) as OnlineState;
      this.joined = state.joined;
      this.draw();
      if (state.joined && state.allowed) await this.refresh();
    } catch { /* Our own server is away, which the page says elsewhere. */ }
  }

  private showForm(open: boolean): void {
    this.form.hidden = !open;
    this.code.value = '';
    this.problem = '';
    this.draw();
    if (open) this.code.focus();
  }

  private draw(): void {
    const asking = !this.form.hidden;
    this.says.textContent = this.problem || (asking ? 'Type the invite code. The person who runs the online game has it.'
      : this.joined ? '' : 'The same worlds as in the web version. Play there with others, whether they use the app or a browser.');
    this.says.classList.toggle('wrong', !!this.problem);
    this.open.hidden = asking || this.joined;
    this.again.hidden = this.leave.hidden = asking || !this.joined;
    this.list.hidden = !this.worlds.length;
    this.changed();
  }

  /** Waits for `work`, and says so if the online game first has to wake up. */
  private async waiting<T>(work: Promise<T>): Promise<T> {
    const slow = setTimeout(() => { this.says.textContent = 'Waking up the online game. This can take a little while…'; this.says.classList.remove('wrong'); }, WAKING_MS);
    try { return await work; } finally { clearTimeout(slow); }
  }

  private async enter(go: HTMLButtonElement): Promise<void> {
    const code = this.code.value.trim();
    if (!code || go.disabled) return;
    go.disabled = true;
    try {
      const res = await this.waiting(fetch(`${ONLINE_API}/code`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) }));
      if (!res.ok) { this.problem = (await res.json()).message; this.draw(); return; }
      this.joined = true;
      this.asked = performance.now();
      this.showForm(false);
      await this.refresh();
    } catch {
      this.problem = "That didn't work. Try again.";
      this.draw();
    } finally { go.disabled = false; }
  }

  private async forget(): Promise<void> {
    // Not by one slip: the code may be hard to get again.
    if (this.leave.textContent === 'Forget the code') {
      this.leave.textContent = 'Yes, forget it';
      setTimeout(() => { this.leave.textContent = 'Forget the code'; }, 4000);
      return;
    }
    this.leave.textContent = 'Forget the code';
    try {
      const res = await fetch(`${ONLINE_API}/code`, { method: 'DELETE' });
      if (!res.ok) { this.problem = (await res.json()).message; this.draw(); return; }
    } catch { return; }
    this.joined = false;
    this.worlds = [];
    this.deleted = [];
    this.update.hidden = true;
    this.showForm(false);
  }

  /** Asks for the worlds again. False if that didn't work, and `problem` says why. */
  refresh(): Promise<boolean> {
    return (this.running ??= this.load().finally(() => { this.running = undefined; }));
  }

  private async load(): Promise<boolean> {
    let update = false;
    try {
      const res = await this.waiting(fetch(`${ONLINE_API}/worlds`));
      const answer = await res.json();
      // Forgotten while we waited.
      if (!this.joined) return false;
      this.problem = res.ok ? '' : answer.message;
      update = answer.update === true;
      if (res.ok) ({ worlds: this.worlds, deleted: this.deleted } = answer as OnlineList);
      // Out of reach for a moment: what was there stays. Anything else means that we can't go in.
      else if (res.status !== 504) { this.worlds = []; this.deleted = []; }
      // The code was changed: the new one goes in the same box.
      if (res.status === 401) { this.joined = false; this.form.hidden = false; }
    } catch { this.problem = "That didn't work. Try again."; }
    this.update.hidden = !update;
    this.draw();
    return !this.problem;
  }
}
