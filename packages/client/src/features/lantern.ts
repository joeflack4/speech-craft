/** Pip's lantern flickers softly when rare ore is near. It looks for itself: the server knows nothing of it. */
import { registerClientFeature } from '../hooks';
import { RareSearch, closeness } from '../lantern';

const TOLD = 'speech-craft-lantern-told';
let search = new RareSearch();

registerClientFeature({
  id: 'lantern',
  entered() { search = new RareSearch(); },
  frame(game) {
    const strength = closeness(search.nearest);
    if (!game.lantern(strength)) return;
    search.step(game.world, game.player.pos);
    if (!strength || game.menuOpen || game.panelOpen || localStorage.getItem(TOLD)) return;
    localStorage.setItem(TOLD, '1');
    game.hint("✨ Pip's lantern is flickering: something rare is close by!", 6);
  },
});
