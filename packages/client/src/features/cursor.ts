/** The stack that follows the pointer, and the keys that throw things down or swap them. The server holds the stack. */
import type { Stack } from '@speech-craft/shared';
import { registerClientFeature, registerServerMessage, type ClientGame } from '../hooks';
import { itemLabel, pointer, quiet } from '../label';
import { carried, slotContents, slotKey } from '../slots';
import './cursor.css';

const follower = document.createElement('div');
follower.id = 'carried';
follower.hidden = true;

const move = () => { follower.style.transform = `translate(${pointer.x}px, ${pointer.y}px)`; };
addEventListener('pointermove', move);
function draw(): void {
  const { stack } = carried;
  follower.hidden = !stack || !!document.getElementById('panel')!.hidden;
  if (follower.hidden) return;
  if (!follower.isConnected) document.body.append(follower);
  follower.setAttribute('aria-label', `Carrying ${itemLabel(stack!).name}`);
  follower.replaceChildren(...slotContents(stack));
  move();
}
quiet.when = () => !follower.hidden;

/** Called when a window of slots closes: what is carried goes back in the bag. */
export function putAway(game: ClientGame): void {
  game.tell('cursor:act', { do: 'close' });
  carried.stack = null;
  follower.hidden = true;
}

registerServerMessage('cursor:held', (_game, stack: Stack | null) => {
  carried.stack = stack;
  draw();
});

registerClientFeature({
  id: 'cursor',
  key(game, code, down) {
    if (!down) return false;
    if (game.panelOpen) return slotKey(code);
    if ((code !== 'KeyQ' && code !== 'Ctrl+KeyQ') || game.settings.mode !== 'survival') return false;
    game.tell('cursor:act', { do: 'toss', slot: game.selectedSlot, all: code !== 'KeyQ' });
    return true;
  },
});
