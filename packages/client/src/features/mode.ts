/** The Creative mode switch, and the table that explains how creative and survival differ. */
import { registerClientFeature, registerMenuSection, type ClientGame } from '../hooks';
import { buttonControl, note, para, settingControls, toggleControl, withInfo } from '../menu';

const ROWS: { what: string; creative: string; survival: string }[] = [
  { what: 'Hearts', creative: 'Hidden until you get hurt', survival: 'Always shown' },
  { what: 'Healing', creative: 'By itself, after a moment', survival: 'By itself, while hunger is 8 of 10 or more' },
  { what: 'Blocks', creative: 'As many as you like', survival: 'You collect them' },
  { what: 'Pip builds with', creative: 'Anything, for free', survival: 'Blocks you have collected' },
  { what: 'Other players', creative: 'Can\'t hurt you', survival: 'Can, unless friendly fire is off' },
  { what: 'Food', creative: 'Not needed', survival: 'You get hungry' },
  { what: 'Tools', creative: 'Not needed', survival: 'You craft them' },
  { what: 'Armor and shield', creative: 'Not needed', survival: 'They soften blows' },
  { what: 'Workbench and recipe book', creative: 'Not needed', survival: 'Make things from what you collect' },
  { what: 'Chests and furnaces', creative: 'They work too', survival: 'Store things and bake them' },
  { what: 'Map', creative: 'You always have it', survival: 'You make one first' },
  { what: 'Flying', creative: 'Press F', survival: 'No flying' },
  { what: 'Falls and deep water', creative: 'Harmless', survival: 'They can hurt you' },
  { what: 'Creatures', creative: 'None, unless you turn on night creatures. They can\'t hurt you', survival: 'By day, and more at night, unless the world is peaceful' },
];

const cell = (tag: 'th' | 'td', text: string) => { const el = document.createElement(tag); el.textContent = text; return el; };

function table(): HTMLElement {
  const table = document.createElement('table');
  table.className = 'compare';
  const row = (...cells: HTMLElement[]) => { const tr = document.createElement('tr'); tr.append(...cells); return tr; };
  table.append(row(cell('th', ''), cell('th', 'Creative'), cell('th', 'Survival')));
  for (const r of ROWS) table.append(row(cell('th', r.what), cell('td', r.creative), cell('td', r.survival)));
  return table;
}
const SWITCH = 'You can switch at any time in the menu, and what you have built stays.';

/** The same in a window, for the tutorial. */
export function comparison(close: () => void): HTMLElement {
  const root = document.createElement('div');
  const heading = document.createElement('h2');
  heading.textContent = 'Creative or survival?';
  const done = buttonControl('Got it', close);
  done.className = 'big';
  root.append(heading, table(), note(SWITCH), done);
  return root;
}

registerMenuSection({
  id: 'mode', title: 'How to play', group: 'top',
  render(root, game) {
    const creative = game.settings.mode === 'creative';
    root.append(
      withInfo(toggleControl('Creative mode', creative, (on) => game.changeSettings({ mode: on ? 'creative' : 'survival' })), 'creative and survival', () => [table(), para(SWITCH)]),
      note(creative ? 'Build freely with every block.' : 'Survival is on. Collect blocks, press Tab to open your bag and recipe book, and eat when you are hungry.'),
      ...(creative ? [] : settingControls(game, 'survival')),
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
