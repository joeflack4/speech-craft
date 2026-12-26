/**
 * The map: an item in survival, the whole screen on M, a minimap, markers and the compass home. The server says what is
 * on it; the pictures are made here (map-tiles.ts).
 */
import { CHUNK_SIZE, MAP, craftRecipe, itemDef, type Land, type MapMarker, type MapPlace } from '@speech-craft/shared';
import { registerClientFeature, registerDeveloperSection, registerServerMessage, type ClientGame } from '../hooks';
import { registerItemIcon } from '../item-icons';
import { settingControls } from '../menu';
import { compass, point } from './map-compass';
import { frameMap, mapIsOpen, mapStats, openMap } from './map-full';
import { frameMinimap, minimap } from './map-mini';
import { changed, data, know, usable } from './map-state';
import { forget, learned, rebuilt } from './map-tiles';
import './map.css';

registerItemIcon(MAP.item, (ctx) => {
  const fill = (colour: string, ...rects: number[][]) => { ctx.fillStyle = colour; for (const [x, y, w, h] of rects) ctx.fillRect(x, y, w, h); };
  fill('#8a6a45', [1, 2, 14, 12]);
  fill('#e6d6ab', [2, 3, 12, 10]);
  fill('#84c96b', [3, 4, 5, 4], [8, 9, 4, 3]);
  fill('#5b9bd5', [9, 4, 4, 3], [3, 10, 3, 2]);
  fill('#ff4f7b', [7, 7, 2, 2]);
});

/** Chunks built in or dug, and when to paint them again. A big build lands in slices over the next moment. */
const stale = new Map<string, number>();
const edit = (x: number, z: number, wait: number) => stale.set(`${Math.floor(x / CHUNK_SIZE)},${Math.floor(z / CHUNK_SIZE)}`, performance.now() + wait);
function repaint(): void {
  const now = performance.now();
  for (const [chunk, due] of stale) {
    if (due > now) continue;
    stale.delete(chunk);
    const [cx, cz] = chunk.split(',').map(Number);
    rebuilt(cx, cz);
    changed();
  }
}

/** How to make one, from the recipe itself. */
function how(): string {
  const parts = Object.entries(craftRecipe('map:map')!.inputs).map(([item, count]) => `${count} ${itemDef(item)!.name.toLowerCase()}`);
  return `You need a map. Make one in your bag (E) from ${parts.join(' and ')}.`;
}

registerServerMessage('map:state', (_game, told: { land: Land; found: MapPlace[]; markers: MapMarker[]; home: typeof data.home }) => {
  Object.assign(data, { land: told.land, places: told.found, markers: told.markers, home: told.home });
  forget();
  stale.clear();
  changed();
});
registerServerMessage('map:more', (_game, chunks: string[]) => {
  for (const chunk of chunks) {
    const [cx, cz] = chunk.split(',').map(Number);
    if (know(cx, cz)) learned(cx, cz);
  }
  changed();
});
registerServerMessage('map:markers', (_game, markers: MapMarker[]) => { data.markers = markers; changed(); });
registerServerMessage('map:home', (_game, home: typeof data.home) => { data.home = home; changed(); });
registerServerMessage('map:place', (game, place: MapPlace) => {
  data.places = [...data.places.filter((p) => p.id !== place.id), place];
  changed();
  game.hint(usable(game) ? `You found ${place.name}! It is on your map (M).` : `You found ${place.name}! A map would show it.`, 5);
});

registerDeveloperSection({ id: 'map', title: 'Map', render: (root, game) => root.append(...settingControls(game, MAP.item)) });

registerClientFeature({
  id: 'map',
  entered(game) {
    document.getElementById('hud')!.append(compass, minimap);
    point(game);
  },
  frame(game: ClientGame) {
    point(game);
    repaint();
    // The map can be dropped, or go with your bag, while it is open.
    if (mapIsOpen() && !usable(game)) game.closePanel();
    frameMap(game);
    frameMinimap(game);
  },
  message(_game, msg) {
    if (msg.type === 'edits') for (const [x, , z] of msg.edits) edit(x, z, 1000);
  },
  edited(_game, [x, , z]) { edit(x, z, 100); },
  key(game, code, down) {
    if (!down || code !== 'KeyM') return false;
    if (mapIsOpen()) game.closePanel();
    else if (!game.panelOpen) { if (usable(game)) openMap(game); else game.hint(how(), 6); }
    return true;
  },
});

/** For play tests: how the open map is drawing, or null. */
(window as unknown as { speechcraftMap: typeof mapStats }).speechcraftMap = mapStats;
