/** Tools on screen: their pictures, the thing in your hand and in other players', drawing the bow, and arrows. */
import * as THREE from 'three';
import {
  ARROW, B, BLOCKS, KINDS, TOOL_MATERIALS, MIN_DRAW, RECHARGE, allItems, blockItem, bowShot, canOpen, itemDef, writeLook, type ItemDef,
  type Level,
} from '@speech-craft/shared';
import { registerClientFeature, registerDeveloperSection, registerEntityModel, registerMenuSection, registerServerMessage, type ClientGame } from '../hooks';
import { blockCube, makeHand } from '../hand';
import { css, itemIcon, registerItemIcon } from '../item-icons';
import { labelExtras } from '../label';
import { buttonControl, note, para, rowOf, settingControls, withInfo } from '../menu';
import { CellLight } from '../light';
import { hands } from '../remote';
import { bagCount, held, select, usableBlocks } from './survival';
import './tools.css';

// ---------- pictures ----------

const WOOD = '#7a5230';
const INK = '#1f2030';
type Dots = [number, number][];
const line = (x: number, y: number, dx: number, dy: number, n: number): Dots => Array.from({ length: n }, (_, i) => [x + dx * i, y + dy * i]);
const area = (x: number, y: number, w: number, h: number): Dots => Array.from({ length: w * h }, (_, i) => [x + (i % w), y + Math.floor(i / w)]);
const shade = (hex: number, k: number) => css([16, 8, 0].reduce((sum, at) => sum | (Math.min(255, Math.round(((hex >> at) & 255) * k)) << at), 0));
const painter = (ctx: CanvasRenderingContext2D) => (colour: string, list: Dots) => { ctx.fillStyle = colour; for (const [x, y] of list) ctx.fillRect(x, y, 1, 1); };

/** The head or blade of each kind, on a stick that runs from bottom left toward top right. */
const SHAPES: Record<string, { grip: number; head: Dots; light: Dots }> = {
  pickaxe: {
    grip: 10,
    head: [...area(5, 2, 4, 2), ...area(8, 1, 3, 2), ...area(10, 2, 3, 3), ...area(12, 4, 2, 4), ...area(13, 7, 2, 3), ...area(3, 3, 3, 2)],
    light: [...line(5, 2, 1, 0, 3), ...line(8, 1, 1, 0, 3)],
  },
  // A blade on one side only, with the stick showing past it.
  axe: {
    grip: 12,
    head: [...area(6, 1, 3, 2), ...area(4, 2, 2, 4), ...area(5, 6, 2, 1), ...area(6, 3, 4, 2), ...area(7, 5, 3, 1), ...area(9, 2, 1, 1), ...area(10, 4, 1, 2)],
    light: line(4, 2, 0, 1, 4),
  },
  // A narrow spade, the same on both sides of the stick.
  shovel: {
    grip: 9,
    head: [...area(11, 2, 3, 3), ...area(10, 3, 3, 3), [14, 1], [13, 1], [14, 2], [9, 4], [9, 5], [11, 6], [10, 6]],
    light: [[11, 2], [12, 2], [13, 1], [10, 3], [9, 4]],
  },
  // A flat blade turned down from the end of a long stick.
  hoe: {
    grip: 11,
    head: [...area(6, 2, 7, 2), ...area(6, 4, 3, 2), ...area(6, 6, 2, 1), [13, 2], [13, 3]],
    light: line(6, 2, 1, 0, 6),
  },
  sword: {
    grip: 4,
    head: [...line(5, 9, 1, -1, 9), ...line(6, 9, 1, -1, 8), ...line(5, 8, 1, -1, 8), [13, 1], [14, 1], [14, 2], ...line(3, 7, 1, 1, 6), ...line(3, 8, 1, 1, 5)],
    light: line(5, 8, 1, -1, 8),
  },
};

/** Each level's colour. Its number is also shown by as many tally marks, for those who can't tell the colours apart. */
const LEVEL_COLOURS: Record<Level, string> = { 1: '#6fe07a', 2: '#4fb4ff', 3: '#cd85ff', 4: '#ffc93a' };
labelExtras.push((label, stack) => {
  const { level, haste } = itemDef(stack.item)?.tool ?? {};
  if (!level) return;
  label.colour = LEVEL_COLOURS[level as Level];
  if (haste && haste > 1) label.lines.push(`${Math.round((haste - 1) * 100)}% quicker to use`);
});
/** Where the tally marks sit, below and beside every shape. The thing in your hand leaves them out. */
const tally = (x: number, y: number) => x >= 8 && y >= 13;

/** A dark edge round everything drawn, so shapes read against any slot. */
function outline(ctx: CanvasRenderingContext2D, colour = INK): void {
  const { data } = ctx.getImageData(0, 0, 16, 16);
  const solid = (x: number, y: number) => x >= 0 && x < 16 && y >= 0 && y < 16 && data[(y * 16 + x) * 4 + 3] > 0;
  painter(ctx)(colour, area(0, 0, 16, 16).filter(([x, y]) => !solid(x, y) && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))));
}

function paintTool(ctx: CanvasRenderingContext2D, item: ItemDef): void {
  const px = painter(ctx);
  const { kind, material, level } = item.tool!;
  const m = TOOL_MATERIALS.find((x) => x.id === material)!;
  const shape = SHAPES[kind];
  px(WOOD, [...line(2, 13, 1, -1, shape.grip), ...line(2, 12, 1, -1, shape.grip - 1)]);
  px(css(m.colour), shape.head);
  px(shade(m.colour, 1.25), shape.light);
  const marks = (colour: string, every: number, from: number) => px(colour, shape.head.filter((_, i) => i % every === from));
  // Each material also has a mark of its own, for those who can't tell the colours apart.
  if (material === 'wooden') marks(shade(m.colour, 0.7), 5, 2);
  if (material === 'stone') marks(shade(m.colour, 0.6), 4, 1);
  if (material === 'diamond') marks('#ffffff', 7, 3);
  if (material === 'breezestone') marks('#ffffff', 3, 1);
  if (material === 'lanternstone') marks('#fff6a0', 4, 2);
  if (level) {
    const colour = LEVEL_COLOURS[level as Level];
    // A bright edge, and a soft glow round that.
    outline(ctx, colour);
    ctx.globalAlpha = 0.35;
    outline(ctx, colour);
    ctx.globalAlpha = 1;
    for (let i = 0; i < level; i++) {
      ctx.clearRect(14 - 2 * i, 13, 2, 3);
      px(colour, area(15 - 2 * i, 13, 1, 3));
    }
  } else outline(ctx);
  // Glints of light round a glowing one, and lines of wind behind a quick one.
  if (material === 'lanternstone') px('#fff6a0', [[1, 3], [3, 1], [1, 1], [14, 13], [12, 14], [14, 11]]);
  if (material === 'breezestone') px('#ffffff', [...line(10, 11, 1, 0, 5), ...line(11, 13, 1, 0, 3)]);
}

for (const item of allItems()) if (item.tool && Object.hasOwn(KINDS, item.tool.kind)) registerItemIcon(item.id, paintTool);

registerItemIcon('shears', (ctx) => {
  const px = painter(ctx);
  px('#e9e3da', [...line(4, 2, 1, 1, 8), ...line(5, 2, 1, 1, 7), ...line(11, 2, -1, 1, 8), ...line(10, 2, -1, 1, 7)]);
  px('#e0574f', [...line(3, 10, 0, 1, 3), ...line(4, 9, 1, 0, 2), ...line(4, 13, 1, 0, 2), [6, 12], [6, 10], ...line(12, 10, 0, 1, 3), ...line(10, 9, 1, 0, 2), ...line(10, 13, 1, 0, 2), [9, 12], [9, 10]]);
  px('#8d93a8', area(7, 7, 2, 2));
  outline(ctx);
});
registerItemIcon('bow', (ctx) => {
  const px = painter(ctx);
  px('#f2f0e6', line(3, 12, 1, -1, 10));
  px('#c4935a', [[2, 12], [2, 11], [2, 10], [2, 9], [3, 8], [3, 7], [3, 6], [4, 5], [5, 4], [6, 3], [7, 2], [8, 2], [9, 2], [10, 2], [11, 2], [12, 2]]);
  px('#c4935a', [[3, 12], [3, 11], [3, 10], [3, 9], [4, 7], [4, 6], [5, 5], [6, 4], [7, 3], [8, 3], [9, 3], [10, 3], [11, 3], [12, 3]]);
  px('#52b55a', [[2, 13], [3, 13], [13, 2], [13, 3], [14, 1], [1, 14]]);
  outline(ctx);
});
registerItemIcon('arrow', (ctx) => {
  const px = painter(ctx);
  px('#b08a55', line(3, 12, 1, -1, 9));
  px('#8d93a8', [...area(11, 2, 3, 2), [13, 1], [14, 1], [13, 4], [12, 4]]);
  px('#e0574f', [[2, 11], [3, 10], [4, 14], [5, 13], [2, 13], [1, 12], [3, 14]]);
  outline(ctx);
});

// ---------- things in hands ----------

/** Whether it is held as a little cube. Shaped blocks look better as their picture. */
const cubed = (item: ItemDef | undefined) => item?.block !== undefined && !['shape', 'plant', 'crop'].includes(BLOCKS[item.block].kind);
const made = new Map<string, THREE.Object3D>();
/** An item with a solid shape and a way of being held that are its own, such as a shield. */
export const heldThings = new Map<string, {
  make(): THREE.Object3D;
  own(arm: THREE.Group, item: THREE.Object3D): void;
  other(id: string, hand: THREE.Group, item: THREE.Object3D): void;
}>();

/** An item as a solid thing about one block across: a cube for a block, and otherwise its picture made thick. */
export function model(id: string): THREE.Object3D | null {
  const item = itemDef(id);
  if (!item) return null;
  const own = heldThings.get(id);
  if (own) return own.make();
  let object = made.get(id);
  if (!object) {
    if (cubed(item)) {
      object = blockCube(item.block!);
    } else {
      const { data } = itemIcon(id).getContext('2d')!.getImageData(0, 0, 16, 16);
      const marked = item.tool?.level;
      const solid = area(0, 0, 16, 16).filter(([x, y]) => data[(y * 16 + x) * 4 + 3] > 100 && !(marked && tally(x, y)));
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1 / 16, 1 / 16, 1 / 12), new THREE.MeshLambertMaterial({ userData: { shared: true } }), solid.length);
      const at = new THREE.Matrix4();
      const colour = new THREE.Color();
      solid.forEach(([x, y], i) => {
        const p = (y * 16 + x) * 4;
        mesh.setMatrixAt(i, at.makeTranslation((x - 7.5) / 16, (7.5 - y) / 16, 0));
        mesh.setColorAt(i, colour.setRGB(data[p] / 255, data[p + 1] / 255, data[p + 2] / 255, THREE.SRGBColorSpace));
      });
      object = mesh;
    }
    made.set(id, object);
  }
  return object.clone();
}

/** Seconds for one swing of the arm. */
const SWING = 0.3;
const swingAngle = (since: number) => (since < SWING ? Math.sin((since / SWING) * Math.PI) : 0);
const seconds = () => performance.now() / 1000;

/** Keeps a group holding the right item. Returns it, or null for an empty hand. */
function holding(group: THREE.Group, id: string): THREE.Object3D | null {
  if (group.userData.item !== id) {
    group.userData.item = id;
    // Copies made to light it go with it.
    group.traverse((o) => {
      const material = (o as THREE.Mesh).material;
      for (const m of Array.isArray(material) ? material : [material]) if (m?.userData.cell) m.dispose();
    });
    group.clear();
    const object = id ? model(id) : null;
    if (object) group.add(object);
  }
  return group.children[0] ?? null;
}

function arrowModel(length: number): THREE.Group {
  const group = new THREE.Group();
  const part = (w: number, h: number, d: number, color: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w * length, h * length, d * length), new THREE.MeshLambertMaterial({ color }));
    mesh.position.z = z * length;
    group.add(mesh);
  };
  // The point is toward -z.
  part(0.06, 0.06, 1, 0xb08a55, 0);
  part(0.14, 0.14, 0.18, 0x8d93a8, -0.55);
  part(0.24, 0.02, 0.22, 0xe0574f, 0.42);
  part(0.02, 0.24, 0.22, 0xe0574f, 0.42);
  return group;
}

registerEntityModel(ARROW, (entity) => {
  const object = new THREE.Group();
  const arrow = arrowModel(0.7);
  object.add(arrow);
  const tilt = (now: typeof entity) => {
    const [x, y, z] = now.vel;
    if (now.state.stuck) arrow.rotation.x = Number(now.state.pitch);
    else if (x || y || z) arrow.rotation.x = Math.atan2(y, Math.hypot(x, z));
  };
  tilt(entity);
  return { object, update: tilt };
});

// Your own hand sits just in front of the camera, nearer than any wall can be.
const view = new THREE.Group();
const viewLight = new CellLight();
view.rotation.order = 'YXZ';
const arm = new THREE.Group();
const nocked = new THREE.Group();
nocked.add(arrowModel(0.16));
view.add(arm, nocked);
/** Your own hand, made again when you are another character. */
let fist: THREE.Group | undefined;
let fistOf = '';
let swungAt = -Infinity;
let leftHeld = false;
/** When the bow started to be drawn, or 0. */
let drawing = 0;
let hitAt = -Infinity;
let act = '';
let shownBlock = -1;

const charge = document.createElement('div');
charge.id = 'charge';
charge.hidden = true;
charge.append(document.createElement('i'));

const survival = (game: ClientGame) => game.settings.mode === 'survival';
function tellAct(game: ClientGame, next: '' | 'dig'): void {
  if (act === next) return;
  act = next;
  game.tell('tools:act', { act });
}
function cancelDraw(game: ClientGame): void {
  drawing = 0;
  act = '';
  game.tell('tools:act', { act: '' });
}

function poseOwn(game: ClientGame, dt: number): void {
  const now = seconds();
  const id = survival(game) ? held(game)?.item ?? '' : (game.heldBlock !== B.air && blockItem(game.heldBlock)) || '';
  view.visible = !game.me.vitals.dead;
  view.position.set(...game.player.eye);
  view.rotation.set(game.player.pitch, game.player.yaw, 0);
  const item = holding(arm, id);
  viewLight.at(...game.player.eye, dt);
  viewLight.on(view);
  if (leftHeld && now - swungAt >= SWING) swungAt = now;
  const swing = swingAngle(now - swungAt);
  const solid = cubed(itemDef(id));
  const pull = drawing ? bowShot(now - drawing).power : 0;
  nocked.visible = drawing > 0;
  if (drawing) {
    // Brought to the middle and turned upright, with the arrow sliding back as it is drawn.
    arm.position.set(0.07, -0.06, -0.34);
    arm.rotation.set(0, 0, 0);
    item?.rotation.set(0, -0.75, Math.PI / 4);
    item?.scale.setScalar(0.19);
    nocked.position.set(0.045, -0.06, -0.34 + pull * 0.07);
  } else {
    arm.position.set(0.23 - swing * 0.09, -0.14 - swing * 0.03, -0.31 - swing * 0.03);
    arm.rotation.set(-swing * 1.1, 0, swing * 0.25);
    item?.rotation.set(0, solid ? 0.6 : Math.PI - 0.12, 0);
    item?.scale.setScalar(solid ? 0.11 : 0.17);
  }
  if (item) heldThings.get(id)?.own(arm, item);
  const look = writeLook(game.me.look);
  if (fistOf !== look) {
    fist?.removeFromParent();
    fistOf = look;
    view.add((fist = makeHand(game.me.look)));
  }
  if (!fist) return;
  // Under the thing it holds, and swinging with it. Empty, it rests in the corner.
  fist.visible = !drawing && !heldThings.has(id);
  const grip = !item ? [0.035, -0.005] : solid ? [0.022, -0.047] : [0.05, -0.055];
  fist.position.set(arm.position.x + grip[0], arm.position.y + grip[1], arm.position.z - 0.005);
  fist.rotation.copy(arm.rotation);
}

// ---------- other players ----------

const theirs = new Map<string, { item: string; act: string; swungAt: number }>();
const of = (id: string) => theirs.get(id) ?? theirs.set(id, { item: '', act: '', swungAt: -Infinity }).get(id)!;
registerServerMessage('tools:held', (_game, data) => { Object.assign(of(data.id), { item: data.item, act: data.act }); });
registerServerMessage('tools:swing', (_game, data) => { of(data.id).swungAt = seconds(); });

function poseOthers(): void {
  const now = seconds();
  for (const [id, hand] of hands) {
    const state = theirs.get(id);
    if (!state) continue;
    const item = holding(hand, state.item);
    const solid = cubed(itemDef(state.item));
    const drawn = state.act === 'draw';
    if (state.act === 'dig' && now - state.swungAt >= SWING) state.swungAt = now;
    const swing = swingAngle(now - state.swungAt);
    // An empty hand that does nothing swings along with the walking.
    hand.userData.busy = !!item || swing > 0;
    if (!hand.userData.busy) { hand.rotation.x = 0; continue; }
    hand.rotation.x = -swing * 1.1;
    hand.position.set(drawn ? 0.2 : 0.29 - swing * 0.07, (drawn ? 0.72 : 0.585) + swing * 0.14, (drawn ? -0.32 : -0.17) - swing * 0.12);
    if (!item) continue;
    item.scale.setScalar(solid ? 0.4 : 0.62);
    // Flat pictures stand nearly upright, turned a little outward so they can be seen from the front too. A bow is upright.
    item.rotation.set(0, solid ? 0 : Math.PI / 2 - 0.85, solid ? 0 : drawn || state.item === 'bow' ? Math.PI / 4 : 0.5);
    if (solid) item.position.set(0.02, 0.04, -0.24);
    else if (state.item === 'bow') item.position.set(0.02, 0.03, -0.08);
    else item.position.set(0.05, 0.25, -0.12);
    heldThings.get(state.item)?.other(id, hand, item);
  }
}

// ---------- the feature ----------

addEventListener('mouseup', (e) => { if (e.button === 0) leftHeld = false; });

registerClientFeature({
  id: 'tools',
  entered(game) {
    game.scene.add(view);
    document.getElementById('hud')!.append(charge);
    shownBlock = -1;
  },
  settingsChanged() {
    shownBlock = -1;
    drawing = 0;
    act = '';
  },
  frame(game, dt) {
    const playing = !game.menuOpen && !game.panelOpen && !game.me.vitals.dead;
    if (!playing) leftHeld = false;
    if (survival(game)) {
      // So others can see what is in hand.
      select(game);
      if (drawing && (!playing || held(game)?.item !== 'bow')) cancelDraw(game);
      if (!drawing) tellAct(game, leftHeld ? 'dig' : '');
    } else if (game.heldBlock !== shownBlock) {
      shownBlock = game.heldBlock;
      game.tell('tools:show', { block: shownBlock });
    }
    poseOwn(game, dt);
    poseOthers();
    const ready = drawing ? bowShot(seconds() - drawing).power : (seconds() - hitAt) * ((survival(game) && itemDef(held(game)?.item ?? '')?.tool?.haste) || 1) / RECHARGE;
    charge.hidden = !survival(game) || (!drawing && ready >= 1);
    charge.classList.toggle('full', ready >= 1);
    (charge.firstChild as HTMLElement).style.width = `${Math.min(1, ready) * 100}%`;
  },
  mouse(game, button, down, aim) {
    const now = seconds();
    if (button === 0) {
      leftHeld = down && survival(game) && !aim.entity && !aim.player;
      if (!down) return;
      swungAt = now;
      // The server ignores hits closer together than this.
      if ((aim.entity || aim.player) && now - hitAt >= 0.35) hitAt = now;
      return;
    }
    if (button !== 2 || !survival(game)) return;
    if (!down) {
      if (!drawing) return;
      if (now - drawing < MIN_DRAW) cancelDraw(game);
      else {
        game.tell('tools:shoot', { yaw: game.player.yaw, pitch: game.player.pitch });
        drawing = 0;
        act = '';
      }
      return true;
    }
    if (held(game)?.item !== 'bow') return;
    // A right click on a door or a chest still uses it.
    const aimed = aim.block ? game.world.getBlock(...aim.block.block) : B.air;
    if (!aim.entity && (usableBlocks.has(aimed) || canOpen(aimed))) return;
    if (!bagCount('arrow')) { game.hint('You need arrows.'); return true; }
    select(game);
    drawing = now;
    act = 'draw';
    game.tell('tools:draw');
    return true;
  },
  died() { drawing = 0; leftHeld = false; act = ''; },
});

registerMenuSection({
  id: 'tools', title: 'Tools', order: 20,
  render(root, game) {
    root.append(...settingControls(game, 'tools').map((control) => withInfo(control, 'tools that wear out', () => [
      para('**On:** in survival, each tool and weapon lasts for a number of uses and then breaks. A bar under it shows how much is left, and you get a warning before it breaks. Better materials last longer.'),
      para('**Off:** tools last forever. Good for younger players.'),
    ])));
  },
});

registerDeveloperSection({
  id: 'tools', title: 'Upgraded tools', order: 30,
  render(root, game) {
    root.append(
      note('Drops one tool of each level, +1 to +4, in front of you. Only survival players can pick them up.'),
      rowOf(buttonControl('Drop upgraded tools', () => game.tell('tools:drop_upgrades'))),
    );
  },
});
