/** Draws sheets of the game's own pictures in a page: every item, every creature, some people. Nothing moves in them. */
import * as THREE from 'three';
import { ARMOR_SLOTS, BASKET_KIND, BUTTERFLY_KIND, CAST_KIND, FOLK_KIND, allItems, entityKinds, type EntityView } from '@speech-craft/shared';
import '../../packages/client/src/features';
import { STARTERS } from '../../packages/client/src/characters';
import { entityModels } from '../../packages/client/src/hooks';
import { itemIcon } from '../../packages/client/src/item-icons';
import { picture } from '../../packages/client/src/studio';

// People blink and sway from a moment of chance.
Math.random = () => 0.5;

function sheet(count: number, across: number, size: number, draw: (pen: CanvasRenderingContext2D, i: number, x: number, y: number) => void): string {
  const canvas = document.createElement('canvas');
  canvas.width = across * size;
  canvas.height = Math.ceil(count / across) * size;
  const pen = canvas.getContext('2d')!;
  pen.imageSmoothingEnabled = false;
  pen.fillStyle = '#4a5270';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < count; i++) draw(pen, i, (i % across) * size, Math.floor(i / across) * size);
  return canvas.toDataURL('image/png');
}

/** `names`: what is in each square, so that a difference can be named. */
function items() {
  const all = allItems().sort((a, b) => (a.id < b.id ? -1 : 1));
  return { names: all.map((i) => i.id), across: 24, size: 36, data: sheet(all.length, 24, 36, (pen, i, x, y) => pen.drawImage(itemIcon(all[i].id), x + 2, y + 2, 32, 32)) };
}

function creatures() {
  const size = 160;
  // The villager test room's people and things are in no game; `npm run villager-pictures` draws the people.
  const room = [CAST_KIND, FOLK_KIND, BASKET_KIND, BUTTERFLY_KIND];
  const kinds = [...entityModels.keys()].filter((kind) => !room.includes(kind) && entityKinds().some((k) => k.kind === kind && k.hp > 0 && !k.item)).sort();
  const shots = kinds.flatMap((kind) => [{ kind, night: false, side: 0 }, { kind, night: true, side: 0.7 }]);
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false });
  renderer.setSize(size, size, false);
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(-2, 3, -3);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8aa0, 1.6), sun);
  const camera = new THREE.PerspectiveCamera(25, 1, 0.1, 50);
  const data = sheet(shots.length, 8, size, (pen, i, x, y) => {
    const { kind, night, side } = shots[i];
    const def = entityKinds().find((k) => k.kind === kind)!;
    const view = { id: 'e1', kind, pos: [0, 0, 0], vel: [0, 0, 0], yaw: 0, hp: def.hp, maxHp: def.hp, faction: def.faction, state: night ? { night: true } : {} } as unknown as EntityView;
    const model = entityModels.get(kind)!(view);
    for (let n = 0; n < 5; n++) model.update?.(view, 0.05, { speed: 0, time: 1 });
    const far = Math.max(def.width, def.height, 0.6) * 4;
    camera.position.set(-Math.sin(0.5 + side) * far, def.height * 0.9 + 0.3, -Math.cos(0.5 + side) * far);
    camera.lookAt(0, def.height / 2, 0);
    scene.add(model.object);
    renderer.render(scene, camera);
    scene.remove(model.object);
    pen.drawImage(renderer.domElement, x, y);
  });
  renderer.dispose();
  return { names: shots.map((s) => `${s.kind}${s.night ? ' by night' : ''}`), across: 8, size, data };
}

function people() {
  const size = 160;
  const armor = ARMOR_SLOTS.map((slot) => `iron_${slot}`);
  const shots = STARTERS.flatMap((look, i) => [{ name: `starter ${i + 1}`, look, worn: [] as string[] }, { name: `starter ${i + 1} in armor`, look, worn: armor }]);
  return {
    names: shots.map((s) => s.name), across: 8, size,
    data: sheet(shots.length, 8, size, (pen, i, x, y) => pen.drawImage(picture(shots[i].look, size, size, 'whole', shots[i].worn), x, y)),
  };
}

/** How far a sheet is from the approved one: squares where enough of the dots differ clearly, and a picture that marks them. */
async function compare(now: string, approved: string, size: number, most: number) {
  const load = async (src: string) => { const image = new Image(); image.src = src; await image.decode(); return image; };
  const [a, b] = await Promise.all([load(now), load(approved)]);
  if (a.width !== b.width || a.height !== b.height) return { resized: `${b.width}x${b.height} is now ${a.width}x${a.height}`, squares: [], diff: now, worst: 1 };
  const dots = (image: HTMLImageElement) => { const c = document.createElement('canvas'); c.width = a.width; c.height = a.height; const pen = c.getContext('2d')!; pen.drawImage(image, 0, 0); return { c, pen, d: pen.getImageData(0, 0, a.width, a.height) }; };
  const [one, two] = [dots(a), dots(b)];
  const off = new Map<number, number>();
  const across = a.width / size;
  let worst = 0;
  for (let i = 0; i < one.d.data.length; i += 4) {
    // A shade that nobody would see doesn't count.
    if (![0, 1, 2].some((k) => Math.abs(one.d.data[i + k] - two.d.data[i + k]) > 40)) continue;
    const [x, y] = [(i / 4) % a.width, Math.floor(i / 4 / a.width)];
    const square = Math.floor(y / size) * across + Math.floor(x / size);
    off.set(square, (off.get(square) ?? 0) + 1);
    two.d.data.set([255, 0, 255, 255], i);
  }
  two.pen.putImageData(two.d, 0, 0);
  for (const n of off.values()) worst = Math.max(worst, n / size ** 2);
  return { resized: '', squares: [...off].filter(([, n]) => n / size ** 2 > most).map(([i]) => i), diff: two.c.toDataURL('image/png'), worst };
}

Object.assign(window, { sheets: { items, creatures, people }, compareSheets: compare });
