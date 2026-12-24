/** The Creative mode switch, and the table that explains how creative and survival differ. */
import { registerClientFeature, registerMenuSection, type ClientGame } from '../hooks';
import { buttonControl, note, rowOf, settingControls, toggleControl } from '../menu';

/** `soon` rows are planned and not in the game yet. Take the mark off when they are. */
const ROWS: { what: string; creative: string; survival: string; soon?: boolean }[] = [
  { what: 'Hearts', creative: 'Hidden until you get hurt', survival: 'Always shown' },
  { what: 'Healing', creative: 'By itself, after a moment', survival: 'Not by itself' },
  { what: 'Blocks', creative: 'As many as you like', survival: 'You collect them' },
  { what: 'Pip builds with', creative: 'Anything, for free', survival: 'Blocks you have collected' },
  { what: 'Food', creative: 'Not needed', survival: 'You get hungry' },
  { what: 'Tools', creative: 'Not needed', survival: 'You craft them' },
  { what: 'Workbench and recipe book', creative: 'Not needed', survival: 'Make things from what you collect' },
  { what: 'Chests and furnaces', creative: 'They work too', survival: 'Store things and bake them' },
  { what: 'Flying', creative: 'Press F', survival: 'No flying' },
  { what: 'Falls and deep water', creative: 'Harmless', survival: 'They can hurt you' },
  { what: 'Creatures at night', creative: 'Only if you switch them on', survival: 'Yes, unless the world is peaceful', soon: true },
];

const cell = (tag: 'th' | 'td', text: string) => { const el = document.createElement(tag); el.textContent = text; return el; };

export function comparison(close: () => void): HTMLElement {
  const root = document.createElement('div');
  const heading = document.createElement('h2');
  heading.textContent = 'Creative or survival?';
  const table = document.createElement('table');
  table.className = 'compare';
  const row = (...cells: HTMLElement[]) => { const tr = document.createElement('tr'); tr.append(...cells); return tr; };
  table.append(row(cell('th', ''), cell('th', 'Creative'), cell('th', 'Survival')));
  for (const r of ROWS) table.append(row(cell('th', r.what), cell('td', r.creative), cell('td', r.survival + (r.soon ? ' (coming soon)' : ''))));
  const done = buttonControl('Got it', close);
  done.className = 'big';
  root.append(heading, table, note('You can switch at any time in the menu, and what you have built stays.'), done);
  return root;
}

registerMenuSection({
  id: 'mode', title: 'How to play', order: -20,
  render(root, game) {
    const creative = game.settings.mode === 'creative';
    root.append(
      toggleControl('Creative mode', creative, (on) => game.changeSettings({ mode: on ? 'creative' : 'survival' })),
      note(creative ? 'Build freely with every block.' : 'Survival is on. Collect blocks, press E to open your bag and recipe book, and eat when you are hungry.'),
      ...(creative ? [] : settingControls(game, 'survival')),
      rowOf(buttonControl("What's the difference?", () => game.openPanel(comparison(() => game.closePanel())))),
    );
  },
});

let mode: string;
registerClientFeature({
  id: 'mode',
  entered(game) { mode = game.settings.mode; },
  settingsChanged(game: ClientGame) {
    if (game.settings.mode === mode) return;
    mode = game.settings.mode;
    game.log(mode === 'creative' ? 'Creative mode is on.' : 'Survival mode is on.');
  },
});
