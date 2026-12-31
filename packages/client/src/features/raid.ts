/** The enemy raid on screen: a red tint, its own music, the countdown, cracks and dust, and the menu. */
import * as THREE from 'three';
import { BLOCKS, RAID_BADGE, RAID_WARNING, blockBoxes, settingFields, type RaidOptions, type Vec3 } from '@speech-craft/shared';
import { registerClientFeature, registerDeveloperSection, registerMenuSection, registerServerMessage, registerWorldEvent, type ClientGame } from '../hooks';
import { registerItemIcon } from '../item-icons';
import { buttonControl, note, para, rowOf, settingControls, toggleControl, unfoldGroup, withInfo } from '../menu';

/** Darker at the edges and clear enough in the middle. It never flashes or moves. */
const TINT = 'radial-gradient(ellipse at center, rgba(190, 20, 30, 0.16) 35%, rgba(150, 10, 25, 0.5) 100%)';
const TINT_KEY = 'speech-craft-raid-tint';
const wantsTint = (): boolean => { try { return localStorage.getItem(TINT_KEY) !== 'off'; } catch { return true; } };

interface Status { left?: number; wave?: number; waves?: number; broken: number }
interface Result { outcome: 'won' | 'time' | 'stopped'; chased: number; total: number; damaged: { name: string; blocks: number }[]; saved: string[]; reward: boolean }

let status: Status = { broken: 0 };
let running: { ends: number; starts: number } | null = null;
let menu: { root: HTMLElement; game: ClientGame } | null = null;
let banner: HTMLElement | null = null;

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, text = ''): HTMLElementTagNameMap[K] => {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
};
const blocks = (n: number) => `${n} block${n === 1 ? '' : 's'}`;
const listed = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

function tint(game: ClientGame): void {
  game.tint('raid', running && wantsTint() ? TINT : null);
}

function drawBanner(): void {
  if (!banner) return;
  banner.hidden = !running;
  if (!running) return;
  const now = performance.now();
  const seconds = Math.max(0, Math.ceil((running.ends - now) / 1000));
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  const wait = Math.ceil((running.starts - now) / 1000);
  const text = wait > 0 ? `Enemy raid! Get ready, they come in ${wait}`
    : `Enemy raid! ${clock} left · Raiders left: ${status.left ?? '?'}${status.wave ? ` · Wave ${status.wave} of ${status.waves}` : ''}`;
  if (banner.textContent !== text) banner.textContent = text;
}

// ---------- the menu ----------

const guide = (game: ClientGame) => [
  para('A raid is a battle that you start yourself. Creatures come in waves, usually for up to 3 minutes, and break what you have built. Hit them to chase them off!'),
  para(game.settings.mode === 'creative' ? '**In creative** they only go for buildings. They can\'t hurt you.' : '**In survival** they go for your buildings, and for you too. If you chase them all off, you win a badge.'),
  para('**Nothing is lost:** afterwards, **Repair everything** puts back what they broke, for free. You can also stop the raid at any time in this menu.'),
  para('**Try this:** ask Pip to build a house, then start a raid and defend it. Defense plants, under Mods, can help you.'),
];

function drawMenu(): void {
  if (!menu) return;
  const { root, game } = menu;
  const items: HTMLElement[] = [];
  if (running) {
    // Stop raid is wanted while one is on.
    unfoldGroup(root);
    items.push(note('A raid is on! Chase the raiders off.'), rowOf(buttonControl('Stop raid', () => game.tell('raid:stop'))));
  } else {
    if (game.settings.peaceful) {
      items.push(
        note('Peaceful is on, and a raid needs it off. It comes back on when the raid ends.'),
        withInfo(buttonControl('Turn Peaceful off and start enemy raid', () => { game.tell('raid:start', { unpeace: true }); game.closeMenu(); }), 'enemy raids', () => guide(game)),
      );
    } else items.push(withInfo(buttonControl('Start enemy raid', () => { game.tell('raid:start'); game.closeMenu(); }), 'enemy raids', () => guide(game)));
    if (status.broken) {
      items.push(note(`${blocks(status.broken)} broken by raiders.`), rowOf(buttonControl('Repair everything', () => game.tell('raid:repair'))));
    }
  }
  items.push(toggleControl('Red screen during raids (just for you)', wantsTint(), (on) => {
    try { localStorage.setItem(TINT_KEY, on ? 'on' : 'off'); } catch { /* not kept */ }
    tint(game);
  }));
  root.replaceChildren(...items);
}

registerMenuSection({
  id: 'raid', title: 'Enemy raid', group: 'play', order: -5,
  render(root, game) {
    const box = make('div');
    root.append(box);
    menu = { root: box, game };
    drawMenu();
  },
});

registerDeveloperSection({
  id: 'raid', title: 'Raid', order: 80,
  render(root, game) {
    // How close only matters while they go after players.
    const { hunt } = game.options<RaidOptions>('raid');
    const fields = settingFields('raid');
    root.append(...settingControls(game, 'raid').filter((_, i) => hunt || fields[i].key !== 'near'));
  },
});

// ---------- the server's news ----------

registerWorldEvent('raid', {
  start(game, payload, elapsed) {
    const began = performance.now() - elapsed * 1000;
    running = { starts: began + RAID_WARNING * 1000, ends: began + Number(payload.seconds) * 1000 };
    tint(game);
    game.music('raid', 'something-at-the-gate');
    drawMenu();
    drawBanner();
  },
  stop(game) {
    running = null;
    tint(game);
    game.music('raid', null);
    drawMenu();
    drawBanner();
  },
});

registerServerMessage('raid:status', (_game, data: Status) => {
  const redraw = status.broken !== data.broken;
  status = data;
  if (redraw) drawMenu();
  drawBanner();
});

registerServerMessage('raid:hint', (game, text) => { game.hint(String(text), 6); game.log(String(text)); });

registerServerMessage('raid:result', (game, result: Result) => {
  const title = result.outcome === 'won' ? 'You won! All the raiders are gone.' : result.outcome === 'time' ? 'Time is up. The raiders are going home.' : 'The raid is over.';
  const lines = [
    `You chased off ${result.chased} of ${result.total} raiders.`,
    result.saved.length ? `Saved: ${listed(result.saved)}.` : '',
    result.damaged.length ? `Damaged: ${listed(result.damaged.map((d) => `${d.name} (${blocks(d.blocks)})`))}.` : 'Nothing was damaged. Great job!',
    result.reward ? 'You got a Brave Badge!' : '',
  ].filter(Boolean);
  game.log([title, ...lines].join(' '));
  // Not over a chest or a furnace somebody has open.
  if (game.panelOpen || game.me.vitals.dead) return;
  const card = make('div');
  const close = buttonControl('OK', () => game.closePanel());
  const repair = buttonControl('Repair everything', () => { game.tell('raid:repair'); game.closePanel(); });
  card.append(make('h2', title), ...lines.map((line) => make('p', line)), rowOf(...(status.broken || result.damaged.length ? [repair, close] : [close])));
  game.closeMenu();
  game.openPanel(card);
});

// ---------- cracks and dust ----------

/** Jagged lines, more of them the nearer the block is to breaking. */
function crackTexture(stage: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  ctx.strokeStyle = 'rgba(20, 14, 30, 0.95)';
  ctx.lineWidth = 2;
  let seed = 7;
  const roll = () => (seed = (seed * 75) % 65537) / 65537;
  for (let i = 0; i < 3 + stage * 3; i++) {
    let [x, y] = [16 + (roll() - 0.5) * 8, 16 + (roll() - 0.5) * 8];
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let step = 0; step < 2 + stage; step++) ctx.lineTo((x += (roll() - 0.5) * 16), (y += (roll() - 0.5) * 16));
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

let materials: THREE.MeshBasicMaterial[] | null = null;
const cube = new THREE.BoxGeometry(1, 1, 1);
const speck = new THREE.BoxGeometry(0.11, 0.11, 0.11);
const cracks = new Map<string, { mesh: THREE.Mesh; at: THREE.Vector3; wobble: number }>();
let dust: { mesh: THREE.Mesh; vel: THREE.Vector3; left: number }[] = [];

function puff(game: ClientGame, centre: THREE.Vector3, colour: number, count: number): void {
  for (let i = 0; i < count && dust.length < 200; i++) {
    const mesh = new THREE.Mesh(speck, new THREE.MeshBasicMaterial({ color: i % 2 ? colour : 0xd8d0c4 }));
    const spread = () => Math.random() - 0.5;
    mesh.position.set(centre.x + spread() * 1.2, centre.y + spread() * 1.2, centre.z + spread() * 1.2);
    game.scene.add(mesh);
    dust.push({ mesh, vel: new THREE.Vector3(spread() * 3, Math.random() * 2, spread() * 3), left: 0.5 + Math.random() * 0.4 });
  }
}

registerServerMessage('raid:crack', (game, { at, stage, block }: { at: Vec3; stage: number; block: number }) => {
  const key = at.join(',');
  let shown = cracks.get(key);
  if (stage <= 0 || stage >= 1) {
    if (shown) game.scene.remove(shown.mesh);
    cracks.delete(key);
    if (stage >= 1) puff(game, new THREE.Vector3(at[0] + 0.5, at[1] + 0.5, at[2] + 0.5), BLOCKS[block]?.side ?? 0x999999, 22);
    return;
  }
  materials ??= [0, 1, 2].map((s) => new THREE.MeshBasicMaterial({ map: crackTexture(s), transparent: true, depthWrite: false }));
  const material = materials[Math.min(2, Math.floor(stage * 3))];
  if (!shown) {
    // Round the block's own shape, such as a door's thin panel.
    const boxes = blockBoxes(block);
    const low = [0, 1, 2].map((i) => Math.min(...boxes.map((b) => b[i])));
    const high = [0, 1, 2].map((i) => Math.max(...boxes.map((b) => b[i + 3])));
    const mesh = new THREE.Mesh(cube, material);
    mesh.scale.set(high[0] - low[0] + 0.02, high[1] - low[1] + 0.02, high[2] - low[2] + 0.02);
    const middle = new THREE.Vector3(at[0] + (low[0] + high[0]) / 2, at[1] + (low[1] + high[1]) / 2, at[2] + (low[2] + high[2]) / 2);
    game.scene.add(mesh);
    cracks.set(key, (shown = { mesh, at: middle, wobble: 0 }));
  }
  shown.mesh.material = material;
  shown.mesh.position.copy(shown.at);
  shown.wobble = 0.35;
  puff(game, shown.at, BLOCKS[block]?.side ?? 0x999999, 6);
});

registerClientFeature({
  id: 'raid',
  entered() {
    status = { broken: 0 };
    banner ??= (() => {
      const el = make('div');
      el.id = 'raidbanner';
      el.setAttribute('role', 'status');
      el.style.cssText = 'top:48px;left:50%;transform:translateX(-50%);background:rgba(70,16,30,0.9);color:#fff;border:2px solid #ffd76a;border-radius:12px;padding:6px 16px;font-weight:700;font-size:17px;white-space:nowrap;pointer-events:none';
      el.hidden = true;
      document.getElementById('hud')!.append(el);
      return el;
    })();
  },
  frame(_game, dt) {
    drawBanner();
    for (const c of cracks.values()) {
      if (c.wobble <= 0) continue;
      c.wobble = Math.max(0, c.wobble - dt);
      c.mesh.position.set(c.at.x + Math.sin(c.wobble * 70) * c.wobble * 0.08, c.at.y, c.at.z);
    }
    dust = dust.filter((d) => {
      d.left -= dt;
      d.vel.y -= 7 * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      if (d.left > 0) return true;
      d.mesh.removeFromParent();
      (d.mesh.material as THREE.Material).dispose();
      return false;
    });
  },
});

registerItemIcon(RAID_BADGE, (ctx) => {
  ctx.fillStyle = '#d64545';
  ctx.fillRect(4, 1, 3, 6);
  ctx.fillRect(9, 1, 3, 6);
  ctx.fillStyle = '#ffd76a';
  ctx.fillRect(4, 6, 8, 8);
  ctx.fillRect(5, 5, 6, 10);
  ctx.fillStyle = '#fff2c4';
  ctx.fillRect(7, 8, 2, 4);
  ctx.fillRect(6, 9, 4, 2);
});
