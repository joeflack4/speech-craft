/** When the small bits fly: digging, placing, splashing, torches, and Pip building. */
import { B, BLOCKS, HEIGHT, type Edit, type Vec3 } from '@speech-craft/shared';
import { registerClientFeature, type ClientGame } from '../hooks';
import { lightLevel } from '../light';
import { look } from '../look';
import { Particles } from '../particles';

const bits = new Particles();
const LIMIT = { low: 0, normal: 220, high: 400 };
const PIP_DUST = [0xfff2a8, 0xffd76a, 0xffffff, 0xb99bff];

/** How brightly a place is lit just now, for bits that don't take the scene's lights. */
function lit(game: ClientGame, x: number, y: number, z: number): number {
  const [sky, lamp] = lightLevel(Math.floor(x), Math.floor(y), Math.floor(z));
  const day = Math.max(0.25, Math.min(1, Math.sin((game.dayTime - 0.25) * Math.PI * 2) * 3 + 0.4));
  return Math.max(0.12, (sky / 15) * day, lamp / 15);
}

function changed(game: ClientGame, [x, y, z, next]: Edit): void {
  const old = game.world.getBlock(x, y, z);
  if (old === next || !bits.limit) return;
  const light = lit(game, x, y + 1, z);
  const at = [x + 0.5, y + 0.5, z + 0.5] as const;
  if (next === B.air) {
    const def = BLOCKS[old];
    if (!def || old === B.water) return;
    bits.burst(...at, { colour: def.side, count: 10, spread: 0.35, out: 1.6, up: 2, size: 0.11, light });
    bits.burst(...at, { colour: def.top, count: 5, spread: 0.35, out: 1.4, up: 2.4, size: 0.09, light });
  } else if (next === B.water) splash([at[0], y + 0.9, at[2]], light);
  else if (old === B.air) bits.burst(at[0], y + 0.1, at[2], { colour: BLOCKS[next].top, count: 8, spread: 0.55, out: 1.1, up: 0.7, fall: 4, life: 0.45, size: 0.07, light });
}

const splash = ([x, y, z]: Vec3, light: number) => bits.burst(x, y, z, { colour: 0xbfe6ff, count: 16, spread: 0.3, out: 1.8, up: 2.8, size: 0.08, light });

const wet = (game: ClientGame, [x, y, z]: Vec3) => game.world.getBlock(Math.floor(x), Math.floor(y), Math.floor(z)) === B.water;
/** Who was in the water a moment ago. */
const swimming = new Map<string, boolean>();
function watch(game: ClientGame, id: string, pos: Vec3): void {
  const now = wet(game, [pos[0], pos[1] + 0.1, pos[2]]);
  if (now && swimming.get(id) === false) {
    const top = Math.floor(pos[1] + 0.1) + 1;
    splash([pos[0], wet(game, [pos[0], top, pos[2]]) ? pos[1] + 0.5 : top, pos[2]], lit(game, pos[0], top, pos[2]));
  }
  swimming.set(id, now);
}

let torches: Vec3[] = [];
let lookAt = 0;
function smoulder(game: ClientGame, dt: number): void {
  if (look.calm) return;
  lookAt -= dt;
  if (lookAt <= 0) {
    lookAt = 1;
    torches = [];
    const [px, py, pz] = game.player.pos.map(Math.floor);
    for (let y = Math.max(0, py - 4); y <= Math.min(HEIGHT - 1, py + 5) && torches.length < 24; y++) {
      for (let x = px - 8; x <= px + 8; x++) for (let z = pz - 8; z <= pz + 8; z++) if (BLOCKS[game.world.getBlock(x, y, z)]?.shape?.family === 'torch') torches.push([x, y, z]);
    }
  }
  // About two sparks a second from each.
  for (const [x, y, z] of torches) {
    if (Math.random() < dt * 2) bits.burst(x + 0.5, y + 0.85, z + 0.5, { colour: Math.random() < 0.7 ? 0xffb84d : 0xfff3a6, count: 1, spread: 0.06, out: 0.12, up: 0.5, fall: -0.2, life: 0.9, size: 0.045 });
  }
}

registerClientFeature({
  id: 'particles',
  entered(game) {
    bits.addTo(game.scene);
    bits.clear();
    swimming.clear();
    torches = [];
  },
  editing: changed,
  message(game, msg) {
    if (msg.type !== 'edits' || !bits.limit) return;
    if (msg.source === 'agent') {
      // A sprinkle over the top of what Pip is making, however big: inside it, nobody would see.
      const tops = new Map<string, Edit>();
      for (const edit of msg.edits) {
        const key = `${edit[0]},${edit[2]}`;
        if (edit[3] !== B.air && edit[1] >= (tops.get(key)?.[1] ?? 0)) tops.set(key, edit);
      }
      const every = Math.max(1, Math.ceil(tops.size / 48));
      let i = 0;
      for (const [x, y, z] of tops.values()) {
        if (i++ % every) continue;
        bits.burst(x + 0.5, y + 1.2, z + 0.5, { colour: PIP_DUST[((i / every) | 0) % PIP_DUST.length], count: 4, spread: 0.5, out: 0.6, up: 1.4, fall: 0.6, life: 1.5, size: 0.13 });
      }
    } else if (msg.edits.length <= 6) for (const edit of msg.edits) changed(game, edit);
  },
  frame(game, dt) {
    bits.limit = LIMIT[look.level];
    if (!bits.limit) return bits.clear();
    watch(game, game.me.id, game.player.pos);
    for (const e of game.entities.values()) watch(game, e.id, e.pos);
    smoulder(game, dt);
    bits.update(dt);
  },
});
