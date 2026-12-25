/** Flowing water on screen: its switch in the menu, the buckets, and scooping water up. */
import { B, BUCKET, WATER_BUCKET, WATER_SETTINGS, raycast, type Vec3 } from '@speech-craft/shared';
import { registerClientFeature, registerMenuSection, type ClientGame } from '../hooks';
import { registerItemIcon } from '../item-icons';
import { para, settingControls, withInfo } from '../menu';
import { play } from '../sounds';
import { held } from './survival';

registerMenuSection({
  id: 'water', title: 'Water', order: 31,
  render(root, game) {
    root.append(withInfo(settingControls(game, WATER_SETTINGS)[0], 'flowing water', () => [
      para('Water **flows** when a block beside it is dug or changed. It runs down, and up to five blocks sideways, and dries up when the water it came from is gone.'),
      para('It **never washes anything away**. Any block holds it back, even a torch or a door, so one block is enough to stop it.'),
      para('Scoop water up and pour it out with a **bucket**, made from iron at a workbench. In creative, hold water and left click on water to take it away.'),
      para('This switch is for everyone in the world. Switched off, the flowing water goes and water lies still.'),
    ]));
  },
});

const bucket = (ctx: CanvasRenderingContext2D, full: boolean) => {
  const box = (colour: string, x: number, y: number, w: number, h: number) => { ctx.fillStyle = colour; ctx.fillRect(x, y, w, h); };
  box('#8d93a8', 4, 2, 8, 1);
  box('#8d93a8', 3, 3, 1, 3);
  box('#8d93a8', 12, 3, 1, 3);
  box('#d9d4cc', 3, 6, 10, 2);
  box('#b9b3aa', 4, 8, 8, 6);
  box('#e9e5de', 5, 8, 2, 5);
  if (full) {
    box('#3b82d6', 4, 5, 8, 2);
    box('#a9d0ff', 5, 5, 3, 1);
  } else box('#5a5f73', 4, 6, 8, 1);
};
registerItemIcon(BUCKET, (ctx) => bucket(ctx, false));
registerItemIcon(WATER_BUCKET, (ctx) => bucket(ctx, true));

/** The still water under the crosshair, if nothing is in front of it. */
function source(game: ClientGame): Vec3 | undefined {
  const hit = raycast(game.world, game.player.eye, game.player.direction, 5.5);
  return hit && game.world.getBlock(...hit.block) === B.water ? hit.block : undefined;
}

registerClientFeature({
  id: 'water',
  mouse(game, button, down, aim) {
    const survival = game.settings.mode === 'survival';
    // A bucket is used with the right button. Creative's water takes water away with the left.
    if (!down || aim.entity || (survival ? button !== 2 || held(game)?.item !== BUCKET : button !== 0 || game.heldBlock !== B.water)) return false;
    const block = source(game);
    if (!block) return false;
    if (survival) game.tell('survival:select', { slot: game.selectedSlot });
    game.tell('water:scoop', { block });
    play('splash_out', { at: [block[0] + 0.5, block[1] + 0.8, block[2] + 0.5], volume: 0.6 });
    return true;
  },
});
