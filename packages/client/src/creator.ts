/** The window with your characters: pick one, or make one and see it turn. From the title screen and the menu. */
import { LOOK_PARTS, MAX_NAME, PART_NAMES, randomLook, type Choice, type Look, type LookPart } from '@speech-craft/shared';
import type { Characters } from './characters';
import { look as scenery } from './look';
import { Person } from './person';
import { closeStudio, draw, picture, type Framing } from './studio';
import './creator.css';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...inside: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const made = Object.assign(document.createElement(tag), props);
  made.append(...inside);
  return made;
};
const press = (text: string, run: () => void, props: Partial<HTMLButtonElement> = {}) => el('button', { type: 'button', textContent: text, onclick: run, ...props });

/** What each list is called, how its pictures are taken, and how far the head turns for them. Colours need none. */
type Row = [part: LookPart, title: string, framing?: Framing, turn?: number];
const SECTIONS: { title: string; rows: Row[] }[] = [
  { title: 'Face', rows: [['skin', 'Skin'], ['eyes', 'Eyes', 'eyes'], ['eyeColour', 'Eye colour'], ['mouth', 'Mouth', 'mouth'], ['cheeks', 'Cheeks', 'cheeks']] },
  { title: 'Hair', rows: [['hair', 'Style', 'head'], ['hairColour', 'Colour']] },
  { title: 'Clothes', rows: [['body', 'Body', 'body'], ['outfit', 'Outfit', 'clothes'], ['colour', 'Main colour'], ['second', 'Second colour'], ['shoes', 'Shoes']] },
  { title: 'Extras', rows: [['hat', 'On the head', 'head'], ['glasses', 'Glasses', 'face'], ['neck', 'Round the neck', 'bust'], ['ears', 'Ears', 'face', -1.05], ['extra', 'Colour of the extras']] },
];
/** What would be in the way in a picture of something else. */
const PLAIN: Partial<Record<LookPart, Partial<Look>>> = { body: { hair: 13, hat: 0, neck: 0 }, eyes: { glasses: 0, hat: 0 }, mouth: { glasses: 0 }, cheeks: { glasses: 0, hat: 0 }, hair: { hat: 0 }, glasses: { hat: 0 }, ears: { hat: 0, glasses: 0 }, neck: { hat: 0 } };

export class Creator {
  private readonly dialog = el('dialog', { id: 'characters' });
  private person?: Person;
  private frame = 0;
  /** Goes up when the pictures of choices being drawn are out of date. */
  private round = 0;
  private section = 0;
  /** Seconds left of showing the front, after something was picked. */
  private front = 0;
  /** Puts away what is being edited, when the window is closed without a button. */
  private finish?: () => void;

  constructor(private readonly characters: Characters) {
    document.body.append(this.dialog);
    // The game listens for keys too. Function keys are for the whole window.
    for (const type of ['keydown', 'keyup'] as const) this.dialog.addEventListener(type, (e) => { if (!/^F\d+$/.test(e.key)) e.stopPropagation(); });
    this.dialog.addEventListener('cancel', (e) => {
      if (!this.finish) return;
      e.preventDefault();
      this.finish();
    });
    this.dialog.addEventListener('close', () => {
      this.finish?.();
      this.rest();
      this.dialog.replaceChildren();
      closeStudio();
    });
  }

  open(): void {
    if (this.dialog.open) return;
    this.dialog.showModal();
    this.row();
  }

  /** Stops the preview and lets go of what it holds. */
  private rest(): void {
    cancelAnimationFrame(this.frame);
    this.round++;
    this.finish = undefined;
    this.person?.dispose();
    this.person = undefined;
  }

  // ---------- your characters ----------

  private row(asking = false): void {
    this.rest();
    const { characters } = this;
    const { current } = characters;
    const tiles = characters.list.map(({ name, look }, i) => {
      const on = i === characters.picked;
      const tile = el('button', { type: 'button', className: `character${on ? ' on' : ''}`, onclick: () => { characters.pick(i); this.row(); } }, picture(look, 220, 300), el('b', { textContent: name }));
      tile.setAttribute('aria-pressed', String(on));
      return tile;
    });
    if (!characters.full) tiles.push(el('button', { type: 'button', id: 'charnew', className: 'character new', onclick: () => this.edit(true) }, el('span', { textContent: '+' }), el('b', { textContent: 'New' })));
    const line = el('div', { className: 'charrow' }, ...tiles);
    line.setAttribute('role', 'group');
    line.setAttribute('aria-label', 'Your characters');
    const under = el('div', { className: 'charbuttons' });
    if (asking) {
      under.setAttribute('role', 'alert');
      under.append(
        el('p', { textContent: `Delete ${current.name}? The look is gone for good. A bag in a world stays there, under the name ${current.name}.` }),
        press(`Yes, delete ${current.name}`, () => { characters.remove(characters.picked); this.row(); }, { id: 'charyes' }),
        press('Keep', () => this.row(), { id: 'charkeep', className: 'quiet' }),
      );
    } else {
      under.append(press(`Edit ${current.name}`, () => this.edit(false), { id: 'charedit' }));
      if (characters.list.length > 1) under.append(press(`Delete ${current.name}`, () => this.row(true), { id: 'chardelete', className: 'quiet' }));
      under.append(press('Done', () => this.dialog.close(), { id: 'charclose', className: 'big' }));
    }
    this.show('Your characters', 'list', line, el('p', { className: 'note', textContent: 'Each character has a bag, a bed and pets of their own in every world.' }), under);
    (asking ? this.dialog.querySelector<HTMLElement>('#charkeep') : this.dialog.querySelector<HTMLElement>('.character.on'))?.focus();
  }

  private show(title: string, kind: string, ...inside: Node[]): void {
    this.dialog.className = kind;
    const heading = el('h2', { id: 'chartitle', textContent: title });
    this.dialog.setAttribute('aria-labelledby', 'chartitle');
    this.dialog.replaceChildren(heading, ...inside);
  }

  // ---------- making one ----------

  private edit(fresh: boolean): void {
    this.rest();
    const { characters } = this;
    const at = characters.picked;
    const before = characters.current;
    let look: Look = fresh ? randomLook(Math.random) : { ...before.look };

    const name = el('input', { id: 'charname', maxLength: MAX_NAME, autocomplete: 'off', spellcheck: false, value: fresh ? characters.suggest() : before.name });
    const warning = el('p', { className: 'note', hidden: true, textContent: `A new name starts with an empty bag. What ${before.name} has stays under the old name.` });
    warning.setAttribute('role', 'status');
    name.oninput = () => { warning.hidden = fresh || !name.value.trim() || name.value.trim().toLowerCase() === before.name.toLowerCase(); };
    const canvas = el('canvas', { id: 'charpreview', tabIndex: 0 });
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Your character. Drag, or use the left and right arrow keys, to turn it round.');
    const done = () => {
      this.finish = undefined;
      if (fresh) characters.add(name.value, look);
      else characters.edit(at, name.value, look);
      this.row();
    };
    name.onkeydown = (e) => { if (e.key === 'Enter') done(); };

    const panel = el('div', { id: 'charpanel', tabIndex: -1 });
    panel.setAttribute('role', 'tabpanel');
    const tabs = SECTIONS.map(({ title }, i) => {
      const tab = press(title, () => turnTo(i), { id: `chartab${i}` });
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', 'charpanel');
      return tab;
    });
    const list = el('div', { className: 'chartabs' }, ...tabs);
    list.setAttribute('role', 'tablist');
    list.onkeydown = (e) => {
      const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!by) return;
      e.preventDefault();
      turnTo((this.section + by + tabs.length) % tabs.length);
      tabs[this.section].focus();
    };

    /** The pictures in view, each with how to take it again. */
    let pictures: (() => void)[] = [];
    let marks: (() => void)[] = [];
    /** A few at a time, so that the preview keeps turning. */
    const develop = () => {
      const round = ++this.round;
      const queue = [...pictures];
      const some = () => {
        if (round !== this.round) return;
        const until = performance.now() + 9;
        while (queue.length && performance.now() < until) queue.shift()!();
        if (queue.length) requestAnimationFrame(some);
      };
      some();
    };
    const wear = () => {
      this.person?.dispose();
      this.person = new Person(look);
      for (const mark of marks) mark();
      develop();
    };
    const choices = ([part, title, framing, turn = 0]: Row): HTMLElement => {
      const group = el('div', { className: framing ? 'choices pictures' : 'choices swatches' });
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', title);
      (LOOK_PARTS[part] as readonly Choice[]).forEach((choice, i) => {
        const button = el('button', { type: 'button', title: choice.name, onclick: () => { look = { ...look, [part]: i }; this.front = 3; wear(); } });
        button.dataset.part = part;
        button.setAttribute('aria-label', choice.name);
        marks.push(() => button.setAttribute('aria-pressed', String(look[part] === i)));
        if (framing) {
          const shot = el('canvas', { width: 128, height: 128 });
          button.append(shot);
          pictures.push(() => { const p = new Person({ ...look, ...PLAIN[part], [part]: i }); draw(p, shot, framing, turn); p.dispose(); });
        } else button.style.setProperty('--colour', `#${choice.colour!.toString(16).padStart(6, '0')}`);
        group.append(button);
      });
      return el('section', {}, el('h3', { textContent: title }), group);
    };
    const turnTo = (i: number) => {
      this.section = i;
      pictures = [];
      marks = [];
      tabs.forEach((tab, k) => {
        tab.setAttribute('aria-selected', String(k === i));
        tab.tabIndex = k === i ? 0 : -1;
      });
      panel.setAttribute('aria-labelledby', `chartab${i}`);
      panel.replaceChildren(...SECTIONS[i].rows.map(choices));
      panel.scrollTop = 0;
      for (const mark of marks) mark();
      develop();
    };

    this.show(fresh ? 'New character' : `Edit ${before.name}`, 'maker',
      el('div', { className: 'charside' }, canvas,
        el('label', {}, 'Name ', name), warning,
        press('Surprise me', () => { look = randomLook(Math.random); this.front = 3; wear(); }, { id: 'charsurprise', className: 'quiet' }),
        el('div', { className: 'charends' }, press('Cancel', () => this.row(), { id: 'charcancel', className: 'quiet' }), press('Done', done, { id: 'chardone' }))),
      el('div', { className: 'charchoices' }, list, panel));
    this.finish = done;
    wear();
    turnTo(this.section);
    this.turntable(canvas);
    canvas.focus();
  }

  /** Shows the person on the canvas, turning slowly, or as it is dragged. */
  private turntable(canvas: HTMLCanvasElement): void {
    let turn = 0;
    let drag: number | null = null;
    let still = 0;
    canvas.onpointerdown = (e) => { drag = e.clientX; this.front = 0; canvas.setPointerCapture(e.pointerId); };
    canvas.onpointermove = (e) => { if (drag !== null) { turn += (e.clientX - drag) * 0.012; drag = e.clientX; } };
    canvas.onpointerup = canvas.onpointercancel = () => { drag = null; still = 2.5; };
    canvas.onkeydown = (e) => {
      const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!by) return;
      e.preventDefault();
      turn += by * 0.3;
      this.front = 0;
      still = 2.5;
    };
    let last = performance.now();
    const step = (now: number) => {
      if (!this.person) return;
      this.frame = requestAnimationFrame(step);
      const dt = Math.min(0.1, Math.max(0, now - last) / 1000);
      last = now;
      still = Math.max(0, still - dt);
      this.front = Math.max(0, this.front - dt);
      if (this.front) turn += (Math.round(turn / (2 * Math.PI)) * 2 * Math.PI - turn) * (1 - Math.exp(-7 * dt));
      else if (drag === null && !still && !scenery.calm) turn += dt * 0.45;
      const { width, height } = canvas.getBoundingClientRect();
      const dots = Math.min(2, devicePixelRatio);
      const [w, h] = [Math.max(1, Math.round(width * dots)), Math.max(1, Math.round(height * dots))];
      if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
      this.person.live(dt, { speed: 0 });
      draw(this.person, canvas, 'whole', turn);
    };
    this.frame = requestAnimationFrame(step);
  }
}

/** A button that shows who you are and opens the window. */
export function characterButton(button: HTMLElement, characters: Characters, creator: Creator): () => void {
  let shown = '';
  const show = () => {
    const { name, look } = characters.current;
    const now = `${name} ${PART_NAMES.map((p) => look[p])}`;
    if (now === shown) return;
    shown = now;
    button.replaceChildren(picture(look, 128, 128, 'head'), el('span', {}, el('small', { textContent: 'You are' }), el('b', { textContent: name })), el('i', { textContent: 'Characters' }));
    button.setAttribute('aria-label', `You are ${name}. Change or make characters.`);
  };
  button.onclick = () => creator.open();
  show();
  return show;
}
