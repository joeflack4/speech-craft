/** The list of worlds on the title screen: pick one to play, or make a new one. */
import type { WorldInfo } from '@speech-craft/shared';
import { askForCode, ownerCodeForm } from './entry-code';
import { whoAmI } from './me';
import { saveSettings, type Settings } from './settings';
import { WorldTools } from './world-admin';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

function when(lastPlayed: number): string {
  if (!lastPlayed) return 'not played yet';
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(lastPlayed).setHours(0, 0, 0, 0)) / 86_400_000);
  return days <= 0 ? 'played today' : days === 1 ? 'played yesterday' : `played ${new Date(lastPlayed).toLocaleDateString()}`;
}

/** The list in three parts, in this order. A part with nothing in it isn't shown. */
const GROUPS: { kind: NonNullable<WorldInfo['kind']>; title: string }[] = [
  { kind: 'made', title: 'Ready-made worlds' },
  { kind: 'mine', title: 'My worlds' },
  { kind: 'other', title: "Other players' worlds" },
];

/** What stands beside a world's name: who is in it now matters most, to find a friend. */
export function about(world: WorldInfo): string {
  const parts = [];
  if (world.players) parts.push(world.players === 1 ? '1 playing now' : `${world.players} playing now`);
  if (world.kind === 'other' && world.by) parts.push(`by ${world.by}`);
  if (!world.players) parts.push(when(world.lastPlayed));
  return parts.join(' · ');
}

export class Title {
  private worlds: WorldInfo[] = [];
  private readonly tools = new WorldTools(() => this.worlds.find((w) => w.id === this.settings.world), () => this.load());

  /** `join` enters a friend's world with their code. `myName` is what the player is called right now. */
  constructor(private readonly settings: Settings, join: (code: string) => void, private readonly myName: () => string = () => '') {
    $('newworld').onclick = () => this.showForm('newform', 'newname');
    $('joinfriend').onclick = () => this.showForm('joinform', 'joincode');
    $('owneropen').onclick = () => this.showForm('ownerform', 'ownercode');
    $('newcancel').onclick = $('joincancel').onclick = $('ownercancel').onclick = () => this.showForm();
    ownerCodeForm((message) => this.problem(message));
    $('joinform').addEventListener('submit', (e) => {
      e.preventDefault();
      const code = $<HTMLInputElement>('joincode').value.trim();
      if (code) join(code);
    });
    // Joining a friend goes through the game on this computer, so it is only for whoever plays on it.
    $('joinfriend').hidden = true;
    void whoAmI().then(({ owner, hosted }) => {
      $('joinfriend').hidden = !owner || hosted;
      $('owneropen').hidden = owner || !hosted;
    });
    $('newform').addEventListener('submit', (e) => { e.preventDefault(); void this.create(); });
    const mode = $<HTMLSelectElement>('newmode');
    const showKeep = () => { $('newkeeprow').hidden = mode.value !== 'survival'; };
    mode.onchange = showKeep;
    showKeep();
    void this.load();
    // Friends come and go and make worlds: the list keeps up while it is on the screen.
    setInterval(() => { if (this.listed && !$('start').hidden && document.visibilityState === 'visible' && $('newform').hidden) void this.load(true); }, 8000);
  }

  /** Whether the list has been shown at least once (not while the invite code is still asked for). */
  private listed = false;

  /** The world that Play opens. */
  get world(): string { return this.settings.world; }

  problem(message: string): void {
    $('startproblem').textContent = message;
    $('startproblem').hidden = !message;
  }

  /** `quiet`: a look in the background, which says nothing if it fails. */
  private async load(quiet = false): Promise<void> {
    try {
      const res = await fetch('/api/worlds');
      if (quiet && !res.ok) return;
      if (res.status === 401 || res.status === 429) { askForCode((message) => this.problem(message), () => void this.load()); return; }
      if (!res.ok) { this.problem((await res.json()).message); return; }
      this.worlds = await res.json();
      this.listed = true;
    } catch {
      if (!quiet) this.problem("The worlds couldn't be listed. Reload to try again.");
      return;
    }
    // A first visit goes where the friends are, if anybody is playing; otherwise to the world played last.
    if (!this.worlds.some((w) => w.id === this.settings.world)) this.pick([...this.worlds].sort((a, b) => (b.players ?? 0) - (a.players ?? 0))[0].id);
    else this.draw();
  }

  private pick(id: string): void {
    this.settings.world = id;
    saveSettings(this.settings);
    this.draw();
  }

  /**
   * Play was pressed: true once `world` is the one to open. With a new world's form still open, that world is what
   * they mean, so it is made first: opening the picked one instead looks just as if the new world had been made.
   */
  async ready(): Promise<boolean> {
    if (!$('newform').hidden) return this.create();
    if (!$('joinform').hidden && $<HTMLInputElement>('joincode').value.trim()) { $<HTMLFormElement>('joinform').requestSubmit(); return false; }
    return true;
  }

  private showForm(form = '', field = ''): void {
    $('play').textContent = form === 'newform' ? 'Create and play' : 'Play';
    for (const id of ['newform', 'joinform', 'ownerform']) $(id).hidden = id !== form;
    $('worldbuttons').hidden = !!form;
    this.problem('');
    if (field) $(field).focus();
  }

  /** True when the world was made, and picked. */
  private async create(): Promise<boolean> {
    const name = $<HTMLInputElement>('newname');
    const button = $<HTMLButtonElement>('newcreate');
    if (button.disabled) return false;
    button.disabled = true;
    try {
      const res = await fetch('/api/worlds', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name.value, by: this.myName(), mode: $<HTMLSelectElement>('newmode').value, keepBag: $<HTMLInputElement>('newkeep').checked }) });
      const made = await res.json();
      if (!res.ok) { this.problem(made.message ?? "The new world couldn't be made."); return false; }
      this.worlds.unshift(made);
      name.value = '';
      $<HTMLInputElement>('newkeep').checked = true;
      this.showForm();
      this.pick(made.id);
      $('worlds').scrollTop = 0;
      $('play').focus();
      return true;
    } catch {
      this.problem("The new world couldn't be made.");
      return false;
    } finally {
      button.disabled = false;
    }
  }

  private draw(): void {
    this.tools.update();
    const row = (world: WorldInfo) => {
      const button = document.createElement('button');
      const active = world.id === this.settings.world;
      button.type = 'button';
      button.classList.toggle('on', active);
      button.setAttribute('aria-pressed', String(active));
      const name = document.createElement('b');
      name.textContent = world.name;
      const played = document.createElement('small');
      played.textContent = about(world);
      button.append(name, played);
      button.onclick = () => this.pick(world.id);
      button.ondblclick = () => $('play').click();
      return button;
    };
    // A server from before worlds had makers says nothing of whose they are: then they are all in one list, as before.
    const sorted = this.worlds.some((w) => w.kind);
    const scroll = $('worlds').scrollTop;
    $('worlds').replaceChildren(...(sorted ? GROUPS.flatMap(({ kind, title }) => {
      const worlds = this.worlds.filter((w) => (w.kind ?? 'other') === kind);
      if (!worlds.length) return [];
      const head = document.createElement('h4');
      head.textContent = title;
      return [head, ...worlds.map(row)];
    }) : this.worlds.map(row)));
    $('worlds').scrollTop = scroll;
  }
}
