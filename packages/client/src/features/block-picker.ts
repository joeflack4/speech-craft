/** Every block, on E in creative mode. Click one to put it in the picked hotbar slot. */
import { shownItems } from '@speech-craft/shared';
import { registerClientFeature, type ClientGame } from '../hooks';
import { buttonControl, note } from '../menu';

let shown: HTMLElement | undefined;

function picker(game: ClientGame): HTMLElement {
  const root = document.createElement('div');
  const heading = document.createElement('h2');
  heading.textContent = 'All blocks';
  const grid = document.createElement('div');
  grid.className = 'picker';
  for (const item of shownItems(game.settings)) {
    const block = item.block;
    if (block === undefined) continue;
    const button = document.createElement('button');
    const name = document.createElement('span');
    name.textContent = item.name;
    button.append(game.blockIcon(block), name);
    button.onclick = () => game.holdBlock(block);
    grid.append(button);
  }
  const done = buttonControl('Done', () => game.closePanel());
  done.className = 'big';
  root.append(heading, note('Click a block to hold it. Keys 1 to 9 pick the hotbar slot. Tab closes.'), grid, done);
  return root;
}

registerClientFeature({
  id: 'block-picker',
  key(game, code, down) {
    if (!down) return;
    const open = game.panelOpen && !!shown?.isConnected;
    if (code === 'KeyE') {
      if (open) game.closePanel();
      else if (!game.panelOpen && game.settings.mode === 'creative') game.openPanel((shown = picker(game)), () => { shown = undefined; });
      else return;
      return true;
    }
    if (open && /^Digit[1-9]$/.test(code)) {
      game.selectSlot(Number(code.slice(5)) - 1);
      return true;
    }
  },
});
