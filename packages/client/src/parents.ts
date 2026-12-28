/** "For parents": the switches, behind a sum, and the notice about what leaves the computer. */
import type { ParentsInfo, Safety, Switches } from '@speech-craft/shared';
import { listOf, onlineHelper, owed, pickVoice, readAgreed, SumGate, type Agreed } from './consent';
import { registerMenuSection } from './hooks';
import { drawKeys } from './keys';
import { buttonControl, note, para, rowOf, toggleControl, withInfo } from './menu';
import './parents.css';
import { hasBrowserSpeech, type VoiceMode } from './voice';

const KEY = 'speech-craft-agreed';
const HELP_PAGE = 'https://github.com/joeflack4/speech-craft#voice';

const LABELS: [keyof Switches, string, string][] = [
  ['helper', "Pip's online helper", '**Off:** Pip uses simple rules on this computer, and nothing you say to Pip is sent to a company. **On:** it can go to the companies in the notice, once a grown-up has agreed.'],
  ['voice', 'Voice input', '**Off:** the game never listens. It only ever listens while V or the Talk button is held.'],
  ['chat', 'Chat between players', "**Off:** players can't read what other players type. That includes what they ask Pip."],
  ['friends', 'Playing with friends', "**Off:** nobody can join from another computer, and nobody here can join a friend's world."],
];

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = ''): HTMLElementTagNameMap[K] => {
  const made = document.createElement(tag);
  made.textContent = text;
  return made;
};
const list = (items: string[]) => { const ul = el('ul'); ul.append(...items.map((i) => el('li', i))); return ul; };

export class ForParents {
  info: ParentsInfo | null = null;
  /** What holds in the world we are in. */
  private safety: Safety = { online: [], chat: true };
  private agreed: Agreed = readAgreed(localStorage.getItem(KEY));
  private readonly overlay = el('div');
  private readonly card = el('div');
  private closed: (() => void) | undefined;
  private loading: Promise<void> = Promise.resolve();

  /** `opened` lets go of the mouse, `left` is called when the page is back to what it was. */
  constructor(private readonly on: { opened(): void; left(): void }) {
    this.overlay.id = 'forparents';
    this.overlay.className = 'overlay';
    this.overlay.hidden = true;
    this.overlay.setAttribute('role', 'dialog');
    this.overlay.setAttribute('aria-modal', 'true');
    this.card.className = 'card';
    this.overlay.append(this.card);
    document.body.append(this.overlay);
    // Before the game's own keys.
    addEventListener('keydown', (e) => {
      if (this.overlay.hidden) return;
      e.stopImmediatePropagation();
      if (e.key === 'Escape') { e.preventDefault(); this.close(); }
    }, true);
    registerMenuSection({ id: 'parents', title: 'For parents', group: 'parents', render: (root) => { root.append(note('Switches, and what is sent to whom.'), buttonControl('Open', () => this.open())); } });
    this.loading = this.load();
  }

  get isOpen(): boolean { return !this.overlay.hidden; }

  /** From the server, on entering a world and when a switch changes. */
  hold(safety: Safety): void {
    this.safety = safety;
    this.loading = this.load();
  }

  /** May this message go to a model? Shows the notice the first time. Closing it without an answer sends nothing. */
  async mayGoOnline(): Promise<boolean> {
    const { online } = this.safety;
    const said = onlineHelper(this.agreed, online);
    // The server has to have heard a yes before the words arrive.
    if (said === 'yes') await this.loading;
    if (said !== 'ask') return said === 'yes';
    const yes = await this.ask('Before Pip goes online', helperNotice(online, this.hosts(listOf(online))), 'Yes, use the online helper', 'No, keep it on this computer');
    if (yes !== undefined) await this.answer(yes, online);
    return yes === true;
  }

  /** How to listen now, or null when we can't. `tell` gets the reason. `ready` is called after a yes to the notice. */
  voice(mode: VoiceMode, tell: (message: string) => void, ready: () => void): 'local' | 'browser' | null {
    if (!this.info) { void this.load(); tell('Voice is still starting. Try again in a moment.'); return null; }
    const how = pickVoice({ mode, on: this.info.switches.voice, local: this.info.localVoice, browser: hasBrowserSpeech(), agreed: this.agreed });
    if (how === 'local' || how === 'browser') return how;
    if (how === 'off') tell('Voice is switched off on this computer. You can type to me instead!');
    else if (how === 'none') tell(hasBrowserSpeech() ? 'Voice needs a yes first: see "For parents" in the menu (Esc). You can type to me instead!' : "This browser can't turn speech into words. Chrome can. You can type to me instead!");
    else {
      void this.ask('Before the browser listens', speechNotice(), 'Yes, let the browser listen', 'No, keep it on this computer').then((yes) => {
        if (yes === undefined) return;
        this.agree({ speech: yes });
        if (yes) ready();
        else tell('Okay, no listening. You can type to me instead!');
      });
    }
    return null;
  }

  open(): void {
    this.show(undefined);
    this.drawLocked();
    void this.load();
  }

  private close(): void {
    if (this.overlay.hidden) return;
    this.overlay.hidden = true;
    // Nothing typed there is left behind.
    for (const box of this.card.querySelectorAll<HTMLInputElement>('input[type=password]')) box.value = '';
    const closed = this.closed;
    this.closed = undefined;
    closed?.();
    this.on.left();
  }

  private show(closed: (() => void) | undefined): void {
    this.close();
    this.closed = closed;
    this.overlay.hidden = false;
    this.on.opened();
  }

  private agree(more: Agreed): void {
    this.agreed = { ...this.agreed, ...more };
    localStorage.setItem(KEY, JSON.stringify(this.agreed));
  }

  /** Undefined: closed without an answer. */
  private ask(title: string, body: HTMLElement[], yes: string, no: string): Promise<boolean | undefined> {
    return new Promise((resolve) => {
      let answer: boolean | undefined;
      this.show(() => resolve(answer));
      const done = (value: boolean) => { answer = value; this.close(); };
      const refuse = buttonControl(no, () => done(false));
      refuse.classList.add('big');
      this.card.replaceChildren(el('h2', title), el('p', 'Please read this together with a grown-up.'), ...body, refuse, sum(yes, () => done(true)));
      this.card.scrollTop = 0;
      refuse.focus({ preventScroll: true });
    });
  }

  private async load(): Promise<void> {
    try {
      const res = await fetch('/api/parents');
      if (!res.ok) return;
      this.took(await res.json());
      // An answer given in this page that the server hasn't got, such as one from before it kept them.
      if (owed(this.agreed.helper, this.info!.agreed)) await this.tell();
    } catch { /* The page says so elsewhere when the server is gone. */ }
  }

  /** False if the server should have kept it and didn't. */
  private answer(yes: boolean, online: string[]): Promise<boolean> {
    this.agree({ helper: { yes, to: listOf(online) } });
    return this.loading.then(() => this.tell());
  }

  /** Whether an answer about these companies is one for this computer's own helper, and so for the friends who visit too. */
  private hosts(to: string): boolean { return !!this.info?.canChange && to === listOf(this.info.online); }

  /** On the computer that hosts, the server keeps the answer too, and holds guests to it. */
  private async tell(): Promise<boolean> {
    const { helper } = this.agreed;
    if (!helper || !this.hosts(helper.to)) return true;
    try {
      const res = await fetch('/api/parents', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ agreed: helper }) });
      if (res.ok) this.took(await res.json());
      return res.ok;
    } catch { return false; /* It is told again the next time. */ }
  }

  private took(info: ParentsInfo): void {
    this.info = info;
    document.body.classList.toggle('no-voice', !info.switches.voice);
    document.body.classList.toggle('no-friends', !info.switches.friends);
  }

  private drawLocked(): void {
    const details = el('details');
    details.append(el('summary', 'What is sent, and to whom'), ...this.notices());
    const back = buttonControl('Back', () => this.close());
    back.classList.add('big');
    this.card.replaceChildren(el('h2', 'For parents'), sum('Show the switches', () => this.drawSwitches()), details, back);
    this.card.querySelector('input')?.focus();
  }

  private notices(): HTMLElement[] {
    const online = this.online;
    return [
      ...(online.length ? helperNotice(online, this.hosts(listOf(online))) : [el('h3', "Pip's helper"), el('p', "The online helper is off, or no keys are set up. What is said to Pip stays on the computer that runs the game.")]),
      ...(hasBrowserSpeech() ? speechNotice() : []),
    ];
  }

  /** In a friend's world, their helper counts. */
  private get online(): string[] { return this.safety.online.length ? this.safety.online : this.info?.switches.helper ? this.info.online : []; }

  private drawSwitches(): void {
    const { info } = this;
    if (!info) { this.card.append(note("The switches couldn't be read. Close this and try again.")); return; }
    const problem = el('p');
    problem.className = 'wrong';
    problem.setAttribute('role', 'alert');
    const rows = LABELS.flatMap(([key, label, about]) => {
      const row = toggleControl(label, info.switches[key], (value) => void this.change({ [key]: value }, problem));
      const box = row.querySelector('input')!;
      box.id = `switch-${key}`;
      box.disabled = !info.canChange;
      const extra = key === 'helper' ? this.helperExtra() : key === 'voice' ? this.voiceExtra(info) : [];
      for (const e of extra) e.classList.add('under');
      return [withInfo(row, label, () => [para(about)]), ...extra];
    });
    const details = el('details');
    details.append(el('summary', 'What is sent, and to whom'), ...this.notices());
    const back = buttonControl('Done', () => this.close());
    back.classList.add('big');
    this.card.replaceChildren(
      el('h2', 'For parents'),
      ...(info.canChange ? [] : [note('These belong to the computer that runs the game, and can only be changed there.')]),
      ...rows, problem, ...this.keysRow(), details, note('The sum keeps small children out, no more than that.'), back,
    );
  }

  /** Only the desktop app can keep keys, and only for this computer's own player. */
  private keysRow(): HTMLElement[] {
    const keys = window.speechCraftKeys;
    if (!keys || !this.info?.canChange) return [];
    return [rowOf(buttonControl("Keys for Pip's helper", () => drawKeys(this.card, keys, () => { this.drawSwitches(); })))];
  }

  private helperExtra(): HTMLElement[] {
    const { online } = this;
    if (!online.length) return this.info?.online.length ? [] : [note('No keys are set up, so Pip is not online anyway.')];
    // Where this computer hosts, the answer on the server has to be a yes as well.
    const { info } = this;
    const hosts = this.hosts(listOf(online));
    const held = hosts && !(info?.agreed?.yes && info.agreed.to === listOf(online));
    const row = toggleControl(`I have read what is sent below, and agree (${hosts ? 'also for friends who visit' : 'this browser'})`, onlineHelper(this.agreed, online) === 'yes' && !held, (yes) => {
      void this.answer(yes, online).then((kept) => {
        if (!kept) this.card.querySelector('.wrong')!.textContent = "That couldn't be saved, so it doesn't hold for friends who visit yet. Try again.";
      });
    });
    row.querySelector('input')!.id = 'agree-helper';
    return [row];
  }

  private voiceExtra({ localVoice }: ParentsInfo): HTMLElement[] {
    const out: HTMLElement[] = [note(localVoice ? 'Speech recognition on this computer: ready. The sound is not kept.' : 'Speech recognition on this computer: not set up. You don\'t need it: the browser\'s own service below works without setting anything up.')];
    if (!localVoice) {
      const how = el('a', 'How to set up speech recognition on this computer');
      Object.assign(how, { href: HELP_PAGE, target: '_blank', rel: 'noreferrer' });
      out.push(rowOf(how));
    }
    if (hasBrowserSpeech()) {
      const row = toggleControl("The browser's own speech service may listen. It sends the sound away (this browser)", this.agreed.speech === true, (speech) => this.agree({ speech }));
      row.querySelector('input')!.id = 'agree-speech';
      out.push(row);
    }
    return out;
  }

  private async change(patch: Partial<Switches>, problem: HTMLElement): Promise<void> {
    problem.textContent = '';
    try {
      const res = await fetch('/api/parents', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) });
      const answer = await res.json();
      if (!res.ok) throw new Error(answer.message);
      this.took(answer);
      this.drawSwitches();
    } catch (err) {
      this.drawSwitches();
      this.card.querySelector('.wrong')!.textContent = (err as Error).message || "That didn't work. Try again.";
    }
  }
}

function helperNotice(online: string[], hosts: boolean): HTMLElement[] {
  return [
    el('h3', 'What is sent when you talk to Pip'),
    list([
      'The words you type to Pip, or that the game understood when you spoke.',
      'The last few things that players said to Pip in this world, and what Pip answered.',
      'A few words about the game around you and what you have in it, such as "near a stone house, at night".',
    ]),
    el('h3', 'Who gets it'),
    list(online),
    el('p', "Like any web site, they can also see the internet address of the computer that runs the game. The game can't see or take back what they keep."),
    ...(hosts ? [el('p', 'Your yes on this computer is also for friends you invite: what they say to Pip in your worlds goes to the same companies, with your keys.')] : []),
    el('h3', 'What is not sent'),
    list(['Your name in the game (unless somebody types it to Pip), and your world.', 'The sound of your voice. Only words go to Pip.', 'What you say to other players with /say.']),
    el('p', "Don't tell Pip your real name, address, school or phone number. The game tries to stop those, but it can miss some."),
    el('h3', 'How to turn it off'),
    el('p', 'Say no here. Pip still works, with simple rules on the computer that runs the game. You can change your mind under "For parents" in the menu (Esc).'),
  ];
}

function speechNotice(): HTMLElement[] {
  return [
    el('h3', "When the browser's speech service listens"),
    list([
      'While you hold V or Talk, this browser can send the sound of your voice to the company that makes the browser. It turns it into words.',
      'Then the words go to Pip.',
      'The game never does this by itself. Speech recognition on this computer is used first, if it is set up.',
    ]),
    el('p', 'To turn it off, say no here, or change it under "For parents" in the menu (Esc).'),
  ];
}

const gate = new SumGate();

/** Something a small child can't do yet. A small hurdle, not a lock: wrong answers only make the next try wait. */
export function sum(label: string, right: () => void): HTMLFormElement {
  const form = el('form');
  form.className = 'sum';
  const digit = () => 6 + Math.floor(Math.random() * 4);
  let [a, b] = [digit(), digit()];
  const text = el('label');
  const question = el('span');
  const input = el('input');
  Object.assign(input, { inputMode: 'numeric', autocomplete: 'off', maxLength: 4 });
  input.setAttribute('aria-label', 'Answer');
  const wrong = el('p');
  wrong.className = 'wrong';
  wrong.setAttribute('role', 'alert');
  const draw = () => { question.textContent = `For a grown-up: ${a} × ${b} =`; };
  draw();
  text.append(question, input);
  const button = el('button', label);
  form.append(text, button, wrong);
  const wait = () => {
    const left = Math.ceil(gate.left() / 1000);
    const waited = input.disabled;
    input.disabled = button.disabled = left > 0;
    if (waited && !left) input.focus();
    wrong.textContent = left ? `Not quite. Wait ${left} s, then try this one.` : wrong.textContent && 'Here is another one.';
    if (left) setTimeout(() => { if (form.isConnected) wait(); }, 250);
  };
  if (gate.left()) queueMicrotask(wait);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (gate.left()) return;
    if (Number(input.value) === a * b && input.value.trim()) { gate.right(); right(); return; }
    [a, b] = [digit(), digit()];
    input.value = '';
    draw();
    gate.wrong();
    wait();
  });
  return form;
}
