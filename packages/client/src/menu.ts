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
    for (const mod of mods) root.append(toggleControl(mod.name, game.mod(mod.id), (on) => game.changeSettings({ mods: { [mod.id]: on } })), note(mod.description));
  },
});

const openDetails = new Set<string>();
registerMenuSection({
  id: 'developer', title: 'Developer', order: 100,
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
    root.append(
      choiceControl('Mode', game.settings.mode, [{ id: 'creative', label: 'Creative' }, { id: 'survival', label: 'Survival' }], (mode) => game.changeSettings({ mode: mode as 'creative' | 'survival' })),
      toggleControl('Peaceful', game.settings.peaceful, (peaceful) => game.changeSettings({ peaceful })),
    );
  },
});

export function drawMenuSections(root: HTMLElement, game: ClientGame): void {
  root.replaceChildren(...sorted(menuSections).map((section) => {
    const box = make('fieldset');
    box.id = `section-${section.id}`;
    box.append(make('legend', section.title));
    try { section.render(box, game); } catch (err) { console.error(`menu section ${section.id} failed:`, err); }
    return box;
  }));
}
