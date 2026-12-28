/** The sections of the menu that features add to, and the controls they are made of. */
import { allMods, settingFields, type SettingField, type SettingValue } from '@speech-craft/shared';
import { developerSections, menuSections, registerDeveloperSection, registerMenuSection, type ClientGame, type MenuSection } from './hooks';

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = ''): HTMLElementTagNameMap[K] => {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = className;
  return el;
};

export function toggleControl(label: string, value: boolean, change: (on: boolean) => void): HTMLElement {
  const row = make('label');
  const box = make('input');
  box.type = 'checkbox';
  box.checked = value;
  box.onchange = () => change(box.checked);
  row.append(box, ` ${label}`);
  return row;
}

export function numberControl(label: string, value: number, range: { min: number; max: number; step: number; unit?: string }, change: (n: number) => void): HTMLElement {
  const row = make('label', `${label} `);
  const slider = make('input');
  Object.assign(slider, { type: 'range', min: String(range.min), max: String(range.max), step: String(range.step) });
  slider.value = String(value);
  const show = () => { out.textContent = `${slider.value}${range.unit ? ` ${range.unit}` : ''}`; };
  const out = make('output');
  show();
  slider.oninput = show;
  // Only when let go, so dragging doesn't send a message for each step.
  slider.onchange = () => change(Number(slider.value));
  row.append(slider, ' ', out);
  return row;
}

export function choiceControl(label: string, value: string, options: { id: string; label: string }[], change: (id: string) => void): HTMLElement {
  const row = make('label', `${label} `);
  const select = make('select');
  select.append(...options.map((o) => new Option(o.label, o.id)));
  select.value = value;
  select.onchange = () => change(select.value);
  row.append(select);
  return row;
}

export function buttonControl(label: string, press: () => void): HTMLButtonElement {
  const button = make('button', label);
  button.type = 'button';
  button.onclick = press;
  return button;
}

/** A row of controls side by side, such as buttons. */
export function rowOf(...items: HTMLElement[]): HTMLElement {
  const row = make('div', '', 'controlrow');
  row.append(...items);
  return row;
}

export const note = (text: string): HTMLElement => make('p', text, 'note');

/** Unfolds the group of the menu that `el` is in, for something that is going on right now. */
export function unfoldGroup(el: Element): void {
  const group = el.closest<HTMLDetailsElement>('details.group');
  if (group) group.open = true;
}

/** A paragraph for an info box. Words between ** are bold. */
export function para(text: string): HTMLElement {
  const p = make('p');
  p.append(...text.split('**').map((part, i) => (i % 2 ? make('b', part) : part)));
  return p;
}

let shown: { button: HTMLElement; box: HTMLElement; pinned: boolean } | null = null;
function closeInfo(): void {
  if (!shown) return;
  shown.box.remove();
  shown.button.setAttribute('aria-expanded', 'false');
  shown = null;
}
// Before the menu's own Escape, so that it closes only the box.
addEventListener('keydown', (e) => { if (shown && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeInfo(); } }, true);
addEventListener('pointerdown', (e) => { if (shown && !shown.box.contains(e.target as Node) && !shown.button.contains(e.target as Node)) closeInfo(); }, true);

/** An (i) that explains something: hover over it, or click it to keep the box open. */
export function infoControl(about: string, content: () => (Node | string)[]): HTMLElement {
  const button = buttonControl('i', () => {});
  button.className = 'info';
  button.setAttribute('aria-label', `About ${about}`);
  button.setAttribute('aria-expanded', 'false');
  let leaving = 0;
  const leave = () => { leaving = window.setTimeout(() => { if (shown?.button === button && !shown.pinned) closeInfo(); }, 250); };
  const open = () => {
    clearTimeout(leaving);
    if (shown?.button === button) return;
    closeInfo();
    const box = make('div', '', 'infobox');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', about);
    box.append(...content());
    // It can be moved into, to scroll.
    box.onmouseenter = () => clearTimeout(leaving);
    box.onmouseleave = leave;
    document.body.append(box);
    shown = { button, box, pinned: false };
    button.setAttribute('aria-expanded', 'true');
    const place = () => {
      if (shown?.box !== box) return;
      // The menu was closed or drawn again.
      if (!button.isConnected || !button.offsetParent) { closeInfo(); return; }
      const at = button.getBoundingClientRect();
      box.style.left = `${Math.max(8, Math.min(at.right + 10, innerWidth - box.offsetWidth - 8))}px`;
      box.style.top = `${Math.max(8, Math.min(at.top - 12, innerHeight - box.offsetHeight - 8))}px`;
      requestAnimationFrame(place);
    };
    place();
  };
  button.onmouseenter = open;
  button.onmouseleave = leave;
  button.onclick = () => {
    if (shown?.button === button && shown.pinned) { closeInfo(); return; }
    open();
    shown!.pinned = true;
  };
  return button;
}

/** A control with an (i) after it. */
export function withInfo(control: HTMLElement, about: string, content: () => (Node | string)[]): HTMLElement {
  const row = make('div', '', 'withinfo');
  row.append(control, infoControl(about, content));
  return row;
}

const modGuides = new Map<string, () => (Node | string)[]>();
/** What the (i) next to a mod says. Without one it is the mod's description. */
export function registerModGuide(mod: string, content: () => (Node | string)[]): void { modGuides.set(mod, content); }

/** Controls for everything a feature declared with registerFeatureSettings. */
export function settingControls(game: ClientGame, feature: string): HTMLElement[] {
  const values = game.options<Record<string, SettingValue>>(feature);
  const set = (key: string) => (value: SettingValue) => game.changeSettings({ features: { [feature]: { [key]: value } } });
  return settingFields(feature).map((f: SettingField) => {
    if (f.type === 'number') return numberControl(f.label, values[f.key] as number, f, set(f.key));
    if (f.type === 'toggle') return toggleControl(f.label, values[f.key] as boolean, set(f.key));
    return choiceControl(f.label, values[f.key] as string, f.options, set(f.key));
  });
}

const sorted = (list: MenuSection[]) => [...list].sort((a, b) => (a.order ?? 10) - (b.order ?? 10));

registerMenuSection({
  id: 'mods', title: 'Mods', order: 50,
  render(root, game) {
    const mods = allMods();
    if (!mods.length) root.append(note('No mods yet.'));
    for (const mod of mods) root.append(withInfo(toggleControl(mod.name, game.mod(mod.id), (on) => game.changeSettings({ mods: { [mod.id]: on } })), mod.name, modGuides.get(mod.id) ?? (() => [para(mod.description)])));
  },
});

const openDetails = new Set<string>();
registerMenuSection({
  id: 'developer', title: 'Developer', group: 'developer', host: true,
  render(root, game) {
    for (const section of sorted(developerSections)) {
      const box = make('details');
      box.open = openDetails.has(section.id);
      box.ontoggle = () => { if (box.open) openDetails.add(section.id); else openDetails.delete(section.id); };
      box.append(make('summary', section.title));
      section.render(box, game);
      root.append(box);
    }
  },
});

registerDeveloperSection({
  id: 'world', title: 'World', order: 0,
  render(root, game) {
    root.append(toggleControl('Peaceful', game.settings.peaceful, (peaceful) => game.changeSettings({ peaceful })));
  },
});

/** Fills each place in the menu's groups with the sections that belong there. */
export function drawMenuSections(menu: HTMLElement, game: ClientGame): void {
  const all = sorted(menuSections).filter((s) => !s.host || game.host);
  for (const place of menu.querySelectorAll<HTMLElement>('[data-sections]')) {
    place.replaceChildren();
    for (const section of all.filter((s) => (s.group ?? 'world') === place.dataset.sections)) {
      const box = make('fieldset');
      box.id = `section-${section.id}`;
      box.append(make('legend', section.title));
      // In place first, so that it can unfold its group.
      place.append(box);
      try { section.render(box, game); } catch (err) { console.error(`menu section ${section.id} failed:`, err); }
    }
  }
}
