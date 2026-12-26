/** Every block, on E in creative mode, in groups and with a search. Click one to put it in the picked hotbar slot. */
import { shownItems } from '@speech-craft/shared';
import { Pause, blockGroups, matches } from '../block-groups';
import { registerClientFeature, type ClientGame } from '../hooks';
import { buttonControl, note } from '../menu';

let shown: { root: HTMLElement; search: HTMLInputElement; pause: Pause } | undefined;

function picker(game: ClientGame): NonNullable<typeof shown> {
  const root = document.createElement('div');
  const heading = document.createElement('h2');
  heading.textContent = 'All blocks';
  const search = document.createElement('input');
  search.type = 'search';
  search.className = 'blocksearch';
  search.placeholder = 'Search: just start typing';
  search.setAttribute('aria-label', 'Search the blocks');
  search.autocomplete = 'off';
  search.spellcheck = false;
  search.maxLength = 40;
  const list = document.createElement('div');
  list.className = 'blocklist';
  const none = note('');
  none.setAttribute('role', 'status');
  // Made once. A search only hides what doesn't match, so it is done at once.
  const groups = blockGroups(shownItems(game.settings)).map(({ title, items }) => {
    const section = document.createElement('section');
    const name = document.createElement('h3');
    name.textContent = title;
    const grid = document.createElement('div');
    grid.className = 'picker';
    const blocks = items.map((item) => {
      const button = document.createElement('button');
      const label = document.createElement('span');
      label.textContent = item.name;
      button.type = 'button';
      button.append(game.blockIcon(item.block!), label);
      button.onclick = () => game.holdBlock(item.block!);
      grid.append(button);
      return { name: item.name, button };
    });
    section.append(name, grid);
    list.append(section);
    return { section, blocks };
  });
  const pause = new Pause(() => {
    let found = 0;
    for (const { section, blocks } of groups) {
      let here = 0;
      for (const { name, button } of blocks) if (!(button.hidden = !matches(name, search.value))) here++;
      section.hidden = !here;
      found += here;
    }
    none.textContent = found ? '' : `No block is called "${search.value.trim()}".`;
    list.scrollTop = 0;
  });
  search.oninput = () => (search.value ? pause.typed() : pause.now());
  search.onkeydown = (e) => {
    // Esc, Tab and the slots' numbers do in here what they do outside. All else is for the search.
    if (e.key === 'Escape' || e.key === 'Tab' || /^Digit[1-9]$/.test(e.code)) return;
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); pause.now(); }
  };
  const done = buttonControl('Done', () => game.closePanel());
  done.className = 'big';
  root.append(heading, search, list, none, note('Click a block to hold it. Keys 1 to 9 pick the hotbar slot. Tab closes.'), done);
  return { root, search, pause };
}

/** The box lets go of the keyboard, or it would keep the next keys from the game. */
function closed(): void {
  shown?.pause.stop();
  shown?.search.blur();
  shown = undefined;
}

registerClientFeature({
  id: 'block-picker',
  key(game, code, down) {
    if (!down) return;
    const open = game.panelOpen && !!shown?.root.isConnected;
    if (code === 'KeyE') {
      if (open) game.closePanel();
      else if (!game.panelOpen && game.settings.mode === 'creative') game.openPanel((shown = picker(game)).root, closed);
      else return;
      return true;
    }
    if (!open) return;
    if (/^Digit[1-9]$/.test(code)) {
      game.selectSlot(Number(code.slice(5)) - 1);
      return true;
    }
    // Any other letter begins a search. It lands in the box, which has the keyboard by the time it is typed.
    if (/^Key[A-Z]$/.test(code)) shown!.search.focus();
  },
});
