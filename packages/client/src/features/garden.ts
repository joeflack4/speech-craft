/**
 * How the garden mod's plants look and move. All boxes. Each shows that it is growing, ready or hurt, and they curl up
 * to sleep while the mod is off.
 */
import * as THREE from 'three';
import { DEW, GARDEN, LEAVES_PER_DEW, PLANTS, PUFF, isPlant, plant, type EntityView, type GardenOptions } from '@speech-craft/shared';
import { registerClientFeature, registerDeveloperSection, registerEntityModel, registerServerMessage, type ClientGame, type EntityModel } from '../hooks';
import { itemIcon, registerItemIcon } from '../item-icons';
import { buttonControl, note, para, registerModGuide, rowOf, settingControls } from '../menu';
import { usableBlocks } from './survival';

type At = [number, number, number];
const soft = (colour: number) => new THREE.MeshLambertMaterial({ color: colour });
const bright = (colour: number) => new THREE.MeshBasicMaterial({ color: colour });

function box(parent: THREE.Object3D, size: At, at: At, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.position.set(...at);
  parent.add(mesh);
  return mesh;
}
function joint(parent: THREE.Object3D, at: At = [0, 0, 0]): THREE.Group {
  const group = new THREE.Group();
  group.position.set(...at);
  parent.add(group);
  return group;
}

let asleep = false;

interface Look {
  time: number;
  dt: number;
  grown: boolean;
  ready: boolean;
  /** Doing its thing right now: a puff, a pinch, or holding someone. */
  acting: boolean;
  dew: number;
}

const WILTED = new THREE.Color(0x8a6a3a);
const DROWSY = new THREE.Color(0x6f7590);

/** Wraps a body with what they all share: the seed mound, growing, wilting when hurt and sleeping. */
function model(kind: string, build: (body: THREE.Group) => (look: Look) => void): EntityModel {
  const p = plant(kind)!;
  const object = new THREE.Group();
  const mound = joint(object);
  box(mound, [0.55, 0.1, 0.55], [0, 0.05, 0], soft(0x7a5234));
  box(mound, [0.3, 0.08, 0.3], [0, 0.13, 0], soft(0x93663f));
  const body = joint(object);
  const pose = build(body);
  const shades: { material: THREE.MeshLambertMaterial | THREE.MeshBasicMaterial; own: THREE.Color }[] = [];
  body.traverse((o) => {
    const material = (o as THREE.Mesh).material as THREE.MeshLambertMaterial | undefined;
    if (material) shades.push({ material, own: material.color.clone() });
  });
  let shown = -1;
  return {
    object,
    update(entity: EntityView, dt, { time }) {
      const secs = (entity.state.secs as number) ?? 0;
      const grown = secs >= p.grow;
      const size = grown ? 1 : 0.3 + 0.5 * (secs / p.grow);
      body.scale.setScalar(body.scale.x + (size - body.scale.x) * Math.min(1, dt * 6));
      mound.visible = !grown;
      const hurt = entity.hp < entity.maxHp ? 0.4 + 0.45 * (1 - entity.hp / entity.maxHp) : 0;
      body.rotation.z = hurt * 0.35;
      body.scale.y = body.scale.x * (1 - hurt * 0.2) * (asleep ? 0.7 : 1);
      const tone = asleep ? 2 : hurt;
      if (tone !== shown) {
        shown = tone;
        for (const { material, own } of shades) material.color.copy(own).lerp(asleep ? DROWSY : WILTED, asleep ? 0.55 : hurt);
      }
      if (asleep) return;
      pose({
        time: time + Number(entity.id.slice(1)) * 0.7, dt, grown, ready: grown && entity.state.ready !== false,
        acting: entity.state.act === 'go', dew: (entity.state.dew as number) ?? 0,
      });
    },
  };
}

/** A wide cup of four leaves. A bead of dew shows for each one it holds. */
function dewcup(body: THREE.Group): (look: Look) => void {
  box(body, [0.1, 0.3, 0.1], [0, 0.15, 0], soft(0x24794c));
  for (const side of [-1, 1]) box(body, [0.3, 0.06, 0.18], [side * 0.2, 0.06, 0], soft(0x3fae6a)).rotation.z = side * 0.25;
  const cup = joint(body, [0, 0.34, 0]);
  box(cup, [0.34, 0.08, 0.34], [0, 0, 0], soft(0x2f9a62));
  for (let i = 0; i < 4; i++) {
    const side = joint(cup);
    side.rotation.y = (i * Math.PI) / 2;
    const leaf = box(side, [0.4, 0.3, 0.06], [0, 0.15, 0.22], soft(i % 2 ? 0x3fae6a : 0x52c47e));
    leaf.rotation.x = 0.35;
    box(side, [0.16, 0.12, 0.05], [0, 0.34, 0.3], soft(0x6fd996)).rotation.x = 0.5;
  }
  const beads = [[0, 0], [-0.13, -0.1], [0.14, -0.07], [-0.09, 0.14], [0.11, 0.12]].map(([x, z], i) =>
    box(cup, [0.13, 0.13, 0.13], [x, i ? 0.3 : 0.38, z], bright(0x8ef6e4)));
  return ({ time, dew }) => {
    for (const [i, bead] of beads.entries()) {
      bead.visible = i < dew;
      bead.position.y = (i ? 0.3 : 0.38) + Math.sin(time * 3 + i) * 0.025;
      bead.rotation.y = time + i;
    }
    cup.rotation.y = Math.sin(time * 0.8) * 0.15;
  };
}

/** A bellflower on a bent stalk, facing what it blows at, with a pale stone for a clapper. */
function breezebell(body: THREE.Group): (look: Look) => void {
  box(body, [0.09, 0.85, 0.09], [0, 0.42, 0.2], soft(0x24794c));
  box(body, [0.09, 0.09, 0.3], [0, 0.88, 0.07], soft(0x24794c));
  for (const side of [-1, 1]) box(body, [0.3, 0.06, 0.16], [side * 0.18, 0.07, 0.15], soft(0x3fae6a)).rotation.z = side * 0.2;
  const bell = joint(body, [0, 0.86, -0.1]);
  box(bell, [0.24, 0.16, 0.24], [0, -0.08, 0], soft(0x7b88f0));
  box(bell, [0.36, 0.2, 0.36], [0, -0.24, 0], soft(0x8f9cff));
  for (const [x, z, w, d] of [[0, -0.22, 0.48, 0.06], [0, 0.22, 0.48, 0.06], [-0.22, 0, 0.06, 0.4], [0.22, 0, 0.06, 0.4]]) box(bell, [w, 0.08, d], [x, -0.36, z], soft(0xb9c3ff));
  const clapper = box(bell, [0.13, 0.13, 0.13], [0, -0.44, 0], bright(0xf0f7ff));
  let swing = 0;
  return ({ time, dt, ready, acting }) => {
    swing += ((acting ? 1 : 0) - swing) * Math.min(1, dt * 14);
    bell.rotation.x = swing * 1.1 + (ready ? Math.sin(time * 2.2) * 0.12 : -0.15);
    clapper.position.x = ready ? Math.sin(time * 5) * 0.05 : 0;
    // Big and chiming when ready, small while it gets its breath back.
    clapper.scale.setScalar(ready ? 1.25 + Math.sin(time * 6) * 0.1 : 0.7);
  };
}

/** A tangle of thick roots looped over each other, with moss on top. */
function rootknot(body: THREE.Group): (look: Look) => void {
  const knot = joint(body);
  for (let i = 0; i < 4; i++) {
    const loop = joint(knot);
    loop.rotation.y = (i * Math.PI) / 4;
    const tall = 0.55 + (i % 2) * 0.2;
    for (const side of [-1, 1]) box(loop, [0.15, tall, 0.15], [side * 0.34, tall / 2, 0], soft(i % 2 ? 0x8a6a45 : 0x6e4f31)).rotation.z = side * 0.14;
    box(loop, [0.66, 0.14, 0.15], [0, tall, 0], soft(i % 2 ? 0xa17f55 : 0x8a6a45));
  }
  box(knot, [0.34, 0.5, 0.34], [0, 0.25, 0], soft(0x6e4f31));
  for (const [x, y, z] of [[0, 0.83, 0], [-0.26, 0.6, 0.16], [0.24, 0.62, -0.2]]) box(knot, [0.26, 0.1, 0.26], [x, y, z], soft(0x6fbf4a));
  return ({ time }) => { knot.rotation.y = Math.sin(time * 0.6) * 0.06; };
}

/** A flat sticky mat with bubbles that swell and pop, faster while it has hold of someone. */
function syrupmoss(body: THREE.Group): (look: Look) => void {
  box(body, [0.96, 0.07, 0.96], [0, 0.035, 0], soft(0xb9842a));
  box(body, [0.7, 0.05, 0.6], [0.05, 0.09, -0.05], soft(0xd9a63a));
  for (const [x, z] of [[-0.3, 0.3], [0.32, 0.28], [-0.34, -0.3]]) box(body, [0.2, 0.06, 0.2], [x, 0.09, z], soft(0x6fbf4a));
  const bubbles = [[-0.2, -0.05], [0.22, -0.2], [0.05, 0.2], [0.3, 0.1], [-0.1, -0.28]].map(([x, z]) => box(body, [0.14, 0.14, 0.14], [x, 0.14, z], soft(0xf4c65a)));
  let beat = 0;
  return ({ dt, acting, ready }) => {
    beat += dt * (acting ? 5 : 1.2);
    for (const [i, bubble] of bubbles.entries()) {
      const swell = (beat * 0.5 + i * 0.37) % 1;
      bubble.visible = ready;
      bubble.scale.set(0.5 + swell * 0.8, 0.4 + swell, 0.5 + swell * 0.8);
    }
  };
}

/** Two curled fronds that face each other like tongs, open when ready and clapped shut on a pinch. */
function pinchfern(body: THREE.Group): (look: Look) => void {
  for (const [x, z] of [[-0.25, 0.2], [0.25, 0.2], [0, -0.28], [0, 0.3]]) box(body, [0.22, 0.05, 0.22], [x, 0.05, z], soft(0x24794c));
  box(body, [0.14, 0.22, 0.14], [0, 0.11, 0], soft(0x24794c));
  const fronds = [-1, 1].map((side) => {
    const frond = joint(body, [side * 0.06, 0.2, 0]);
    box(frond, [0.11, 0.34, 0.16], [side * 0.05, 0.16, 0], soft(0x3fae6a));
    box(frond, [0.11, 0.24, 0.16], [side * 0.08, 0.43, 0], soft(0x52c47e));
    box(frond, [0.2, 0.1, 0.16], [side * 0.02, 0.58, 0], soft(0x6fd996));
    box(frond, [0.09, 0.09, 0.16], [-side * 0.07, 0.5, 0], soft(0x6fd996));
    for (const y of [0.18, 0.32, 0.46]) box(frond, [0.07, 0.05, 0.05], [-side * 0.01, y, -0.06], soft(0xf4ffd8));
    return frond;
  });
  let open = 0;
  return ({ time, dt, ready, acting }) => {
    open += ((acting ? -0.12 : ready ? 0.6 : 0.15) - open) * Math.min(1, dt * (acting ? 30 : 4));
    for (const [i, frond] of fronds.entries()) frond.rotation.z = (i ? -1 : 1) * (open + (ready ? Math.sin(time * 2.5) * 0.05 : 0));
  };
}

/** A bunch of round berries on a short stalk. They swell and fly apart when it bursts. */
function bangleberry(body: THREE.Group): (look: Look) => void {
  box(body, [0.09, 0.3, 0.09], [0, 0.15, 0], soft(0x24794c));
  for (const side of [-1, 1]) box(body, [0.3, 0.06, 0.18], [side * 0.2, 0.06, 0], soft(0x3fae6a)).rotation.z = side * 0.2;
  const bunch = joint(body, [0, 0.45, 0]);
  const berries = ([[0, 0.14, 0], [-0.17, -0.02, 0.06], [0.17, -0.02, 0.04], [0, -0.04, -0.17], [0.02, -0.02, 0.18]] as At[]).map((at, i) =>
    ({ at, mesh: box(bunch, [0.22, 0.22, 0.22], at, soft(i % 2 ? 0xf4604f : 0xff7f6a)) }));
  box(bunch, [0.2, 0.06, 0.12], [0.06, 0.3, 0], soft(0x6fd996)).rotation.z = 0.4;
  let burst = 0;
  return ({ time, dt, acting }) => {
    burst = acting ? Math.min(1, burst + dt * 3) : 0;
    bunch.rotation.z = Math.sin(time * 2) * 0.1;
    for (const { at, mesh } of berries) {
      mesh.position.set(at[0] * (1 + burst * 5), at[1] * (1 + burst * 5), at[2] * (1 + burst * 5));
      mesh.scale.setScalar(1 + Math.sin(burst * Math.PI) * 0.9);
    }
  };
}

const bodies: Record<string, (body: THREE.Group) => (look: Look) => void> = { dewcup, breezebell, rootknot, syrupmoss, pinchfern, bangleberry };
for (const p of PLANTS) {
  registerEntityModel(p.kind, () => model(p.kind, bodies[p.item]));
  usableBlocks.add(p.block);
}

registerEntityModel(PUFF, () => {
  const object = new THREE.Group();
  const ring = joint(object, [0, 0.15, 0]);
  for (let i = 0; i < 6; i++) {
    const material = bright(i % 2 ? 0xffffff : 0xcfe8ff);
    material.transparent = true;
    material.opacity = 0.85;
    box(ring, [0.09, 0.09, 0.09], [Math.cos((i * Math.PI) / 3) * 0.16, Math.sin((i * Math.PI) / 3) * 0.16, 0], material);
  }
  return { object, update(_e, _dt, { time }) { ring.rotation.z = time * 9; } };
});

registerItemIcon(DEW, (ctx) => {
  const fill = (colour: string, x: number, y: number, w: number, h: number) => { ctx.fillStyle = colour; ctx.fillRect(x, y, w, h); };
  fill('#cfd6ee', 7, 1, 2, 3);
  fill('#8ef6e4', 6, 4, 4, 2);
  fill('#8ef6e4', 4, 6, 8, 3);
  fill('#5fd0b4', 3, 9, 10, 4);
  fill('#5fd0b4', 5, 13, 6, 2);
  fill('#ffffff', 5, 8, 2, 3);
});

// ---------- the plant tray, on R in creative ----------

let purse = { dew: 0, wait: {} as Record<string, number>, at: 0 };
let tray: { root: HTMLElement; game: ClientGame; fill: () => void; timer: number } | undefined;

registerServerMessage('garden:purse', (_game, data: { dew: number; wait: Record<string, number> }) => {
  purse = { ...data, at: performance.now() };
  tray?.fill();
});

function openTray(game: ClientGame): void {
  const root = document.createElement('div');
  const heading = document.createElement('h2');
  heading.textContent = 'Plants';
  const dew = document.createElement('p');
  const grid = document.createElement('div');
  grid.className = 'picker';
  const values = () => game.options<GardenOptions>(GARDEN);
  const cards = PLANTS.map((p) => {
    const button = document.createElement('button');
    const name = document.createElement('span');
    const cost = document.createElement('small');
    button.title = `${p.help} Health ${Math.round((p.hp * values().health) / 100 / 2)} hearts.`;
    button.append(game.blockIcon(p.block), name, cost);
    name.textContent = p.name;
    button.onclick = () => { game.holdBlock(p.block); game.closePanel(); game.hint(`Right click the ground to plant your ${p.name}.`); };
    grid.append(button);
    return { p, button, cost };
  });
  // Changed in place, so a click is never lost to a redraw.
  const fill = () => {
    const { costs, cooldown } = values();
    dew.textContent = costs ? `You have ${purse.dew} glimmerdew.` : 'Plants are free.';
    for (const { p, button, cost } of cards) {
      const left = cooldown ? Math.ceil((purse.wait[p.item] ?? 0) - (performance.now() - purse.at) / 1000) : 0;
      const short = costs && purse.dew < p.cost[DEW];
      cost.textContent = left > 0 ? `ready in ${left} s` : costs ? `${p.cost[DEW]} dew` : 'free';
      button.disabled = left > 0 || short;
    }
  };
  const done = buttonControl('Done', () => game.closePanel());
  done.className = 'big';
  root.append(heading, dew, grid, note('Click a plant, then right click on grass, dirt, sand or snow. R closes.'), done);
  fill();
  game.openPanel(root, () => { window.clearInterval(tray?.timer); tray = undefined; });
  tray = { root, game, fill, timer: window.setInterval(fill, 500) };
  game.tell('garden:ask');
}

registerDeveloperSection({
  id: GARDEN, title: 'Defense plants', order: 92,
  render(root, game) {
    if (!game.mod(GARDEN)) { root.append(note('Turn the mod on under Mods to tune it.')); return; }
    root.append(...settingControls(game, GARDEN), rowOf(buttonControl('Send test pests', () => game.tell('garden:pests'))));
  },
});

registerClientFeature({
  id: GARDEN,
  key(game, code, down) {
    if (!down || code !== 'KeyR') return;
    if (tray?.root.isConnected && game.panelOpen) game.closePanel();
    else if (!game.panelOpen && game.mod(GARDEN) && game.settings.mode === 'creative') openTray(game);
    else return;
    return true;
  },
  entered(game) { asleep = !game.mod(GARDEN); },
  settingsChanged(game) {
    // Another player may switch it off while our bag or block list shows its things.
    if (!asleep && !game.mod(GARDEN)) game.closePanel();
    asleep = !game.mod(GARDEN);
  },
  /** In creative, a right click on a plant mends it. Survival's own handling sends this already. */
  mouse(game, button, down, aim) {
    if (button !== 2 || !down || aim.entity || game.settings.mode !== 'creative' || !aim.block || !isPlant(game.world.getBlock(...aim.block.block))) return;
    game.send({ type: 'interact', block: aim.block.block });
    return true;
  },
});

// ---------- how to use them, in the menu ----------

function picture(file: string, caption: string): HTMLElement {
  const figure = document.createElement('figure');
  const img = document.createElement('img');
  img.src = `help/${file}`;
  img.alt = caption;
  const words = document.createElement('figcaption');
  words.textContent = caption;
  figure.append(img, words);
  return figure;
}

function plantList(): HTMLElement {
  const list = document.createElement('div');
  list.className = 'plantlist';
  for (const p of PLANTS) {
    const words = document.createElement('span');
    const name = document.createElement('b');
    name.textContent = p.name;
    words.append(name, ` ${p.help}`);
    list.append(itemIcon(p.item), words);
  }
  return list;
}

registerModGuide(GARDEN, () => [
  para('**Defense plants guard your home.** Plant them around your house, and they fight creatures and raiders by themselves.'),
  picture('plants.webp', 'From left to right: Dewcup, Breezebell, Rootknot, Syrupmoss, Pinchfern and Bangleberry.'),
  para('**In creative:** tick the box, close the menu and press **R**. Click a plant in the tray, then right click on grass, dirt, sand or snow. Planting costs glimmerdew, and each plant makes you wait a few seconds for the next one. You get more drops as time goes by, and from Dewcups. Now start an enemy raid and watch!'),
  para(`**In survival:** plants cost **glimmerdew**. Dig up the leaves of an oak, press **Tab** and turn ${LEAVES_PER_DEW} **Leaves** into one drop. Other trees' leaves don't work. A Rootknot needs the plain **Wood Log**, from an oak, pine or willow. Make a **Dewcup** first, because it gathers more dew for you. Walk up to it to collect.`),
  picture('plants-recipes.webp', 'The plants in your recipe book.'),
  plantList(),
  para('**A good start:** put Rootknots and Syrupmoss in front, where creatures come from, a Pinchfern beside them, and Breezebells behind. A Bangleberry bursts once, so save it for a crowd. A new plant needs a few seconds to grow.'),
  picture('plants-fight.webp', 'Breezebells blow at creatures that are held up by a Rootknot.'),
  para('**Hurt plants:** right click with glimmerdew in your hand to mend them. In creative, right click is enough. If you turn this off, the plants sleep and nothing is lost.'),
]);
