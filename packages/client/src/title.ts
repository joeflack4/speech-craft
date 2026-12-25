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

export class Title {
  private worlds: WorldInfo[] = [];
  private readonly tools = new WorldTools(() => this.worlds.find((w) => w.id === this.settings.world), () => this.load());

  /** `join` enters a friend's world with their code. */
  constructor(private readonly settings: Settings, join: (code: string) => void) {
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
  }

  /** The world that Play opens. */
  get world(): string { return this.settings.world; }

  problem(message: string): void {
    $('startproblem').textContent = message;
    $('startproblem').hidden = !message;
  }

  private async load(): Promise<void> {
    try {
      const res = await fetch('/api/worlds');
      if (res.status === 401 || res.status === 429) { askForCode((message) => this.problem(message), () => void this.load()); return; }
      if (!res.ok) { this.problem((await res.json()).message); return; }
      this.worlds = await res.json();
    } catch {
      this.problem("Your worlds couldn't be listed. Reload to try again.");
      return;
    }
    if (!this.worlds.some((w) => w.id === this.settings.world)) this.pick(this.worlds[0].id);
    else this.draw();
  }

  private pick(id: string): void {
    this.settings.world = id;
    saveSettings(this.settings);
    this.draw();
  }

  private showForm(form = '', field = ''): void {
    for (const id of ['newform', 'joinform', 'ownerform']) $(id).hidden = id !== form;
    $('worldbuttons').hidden = !!form;
    this.problem('');
    if (field) $(field).focus();
  }

  private async create(): Promise<void> {
    const name = $<HTMLInputElement>('newname');
    const button = $<HTMLButtonElement>('newcreate');
    if (button.disabled) return;
    button.disabled = true;
    try {
      const res = await fetch('/api/worlds', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name.value, mode: $<HTMLSelectElement>('newmode').value, keepBag: $<HTMLInputElement>('newkeep').checked }) });
      const made = await res.json();
      if (!res.ok) { this.problem(made.message ?? "The new world couldn't be made."); return; }
      this.worlds.unshift(made);
      name.value = '';
      $<HTMLInputElement>('newkeep').checked = true;
      this.showForm();
      this.pick(made.id);
      $('worlds').scrollTop = 0;
      $('play').focus();
    } catch {
      this.problem("The new world couldn't be made.");
    } finally {
      button.disabled = false;
    }
  }

  private draw(): void {
    this.tools.update();
    $('worlds').replaceChildren(...this.worlds.map((world) => {
      const button = document.createElement('button');
      const active = world.id === this.settings.world;
      button.type = 'button';
      button.classList.toggle('on', active);
      button.setAttribute('aria-pressed', String(active));
      const name = document.createElement('b');
      name.textContent = world.name;
      const played = document.createElement('small');
      played.textContent = when(world.lastPlayed);
      button.append(name, played);
      button.onclick = () => this.pick(world.id);
      button.ondblclick = () => $('play').click();
      return button;
    }));
  }
}
