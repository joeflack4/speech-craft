/** Fixed worlds and camera paths for the benchmarks. Everything is worked out from one seed, so each run sees the same. */
import { B, HEIGHT, World, biomeAt, heightAt, shapeId, type Edit, type EntityView } from '@speech-craft/shared';

export const SEED = 12345;
export const SCENES = ['hills', 'forest', 'cave', 'build', 'critters'] as const;
export type Scene = (typeof SCENES)[number];
export interface Pose { pos: [number, number, number]; yaw: number; pitch: number }
export interface Setup { edits: Edit[]; path: (t: number) => Pose; views: Pose[]; entities: EntityView[] }

/** The first place, spiralling out, that is this kind of land. */
function find(biome: string): [number, number] {
  for (let r = 0; r < 2000; r += 24) for (let a = 0; a < 16; a++) {
    const [x, z] = [Math.round(Math.cos(a / 16 * Math.PI * 2) * r), Math.round(Math.sin(a / 16 * Math.PI * 2) * r)];
    if ([[0, 0], [16, 0], [-16, 0], [0, 16], [0, -16]].every(([dx, dz]) => biomeAt(SEED, x + dx, z + dz) === biome)) return [x, z];
  }
  return [0, 0];
}

/** Turns right round while walking a little. */
const circle = (x: number, y: number, z: number, pitch: number): Setup['path'] => (t) =>
  ({ pos: [x + Math.sin(t * Math.PI * 2) * 6, y, z + Math.cos(t * Math.PI * 2) * 6], yaw: t * Math.PI * 2, pitch });

export function setup(scene: Scene): Setup {
  const edits: Edit[] = [];
  const set = (x: number, y: number, z: number, b: number) => { if (y > 0 && y < HEIGHT) edits.push([x, y, z, b]); };
  const fill = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, b: number) => {
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) set(x, y, z, b);
  };
  const [x, z] = find(scene === 'forest' ? 'forest' : 'meadow');
  const ground = heightAt(SEED, x, z);
  let path = circle(x + 0.5, ground + 9, z + 0.5, -0.3);
  const views: Pose[] = [0, 2.1, 4.2].map((yaw) => ({ pos: [x + 0.5, ground + 9, z + 0.5], yaw, pitch: -0.3 }));
  const entities: EntityView[] = [];

  if (scene === 'cave') {
    const y = 8;
    fill(x - 14, y, z - 14, x + 14, y + 6, z + 14, B.air);
    fill(x - 14, y - 1, z - 14, x + 14, y - 1, z + 14, B.stone);
    fill(x - 14, y + 7, z - 14, x + 14, y + 7, z + 14, B.stone);
    for (let dx = -12; dx <= 12; dx += 8) for (let dz = -12; dz <= 12; dz += 8) {
      fill(x + dx, y, z + dz, x + dx + 1, y + 6, z + dz + 1, dx % 3 ? B.cobble : B.coal_ore);
      set(x + dx + 3, y, z + dz + 3, shapeId('torch', 0));
    }
    fill(x - 3, y - 1, z + 4, x + 3, y - 1, z + 8, B.water);
    path = circle(x + 0.5, y + 1, z + 0.5, -0.1);
    views.length = 0;
    for (const yaw of [0, 2.1, 4.2]) views.push({ pos: [x + 0.5, y + 1, z + 0.5], yaw, pitch: -0.15 });
  }
  if (scene === 'build') {
    const y = ground + 1;
    fill(x - 24, y - 1, z - 24, x + 24, y - 1, z + 24, B.planks);
    fill(x - 24, y, z - 24, x + 24, y + 14, z + 24, B.air);
    const shapes = [B.wood_stairs, B.stone_slab, B.fence, shapeId('door', 1), shapeId('trapdoor', 2), shapeId('stone_stairs', 3, 1), shapeId('torch', 0), shapeId('ladder', 0)];
    for (let dx = -22; dx <= 22; dx += 2) for (let dz = -22; dz <= 22; dz += 2) {
      if (Math.abs(dx) < 8 && Math.abs(dz) < 8) continue;
      set(x + dx, y, z + dz, shapes[Math.abs(dx * 3 + dz) % shapes.length]);
      if ((dx + dz) % 8 === 0) fill(x + dx + 1, y, z + dz, x + dx + 1, y + 3, z + dz, (dx & 2) ? B.brick : B.glass);
    }
    for (const side of [-24, 24]) { fill(x + side, y, z - 24, x + side, y + 5, z + 24, B.brick); fill(x - 24, y, z + side, x + 24, y + 5, z + side, B.wool_blue); }
    fill(x - 5, y - 1, z - 5, x + 5, y - 1, z + 5, B.water);
    fill(x - 20, y + 8, z - 20, x + 20, y + 8, z - 8, B.leaves);
    path = circle(x + 0.5, y + 7, z + 0.5, -0.35);
    views.forEach((v) => { v.pos[1] = y + 7; });
  }
  if (scene === 'critters') {
    const y = ground + 12;
    fill(x - 16, y - 1, z - 16, x + 16, y - 1, z + 16, B.grass);
    const kinds = ['mossling', 'dustnip', 'grumblestone', 'glumcap', 'fluffkin', 'butterbun', 'tumblet', 'nuzzlet'];
    for (let i = 0; i < 40; i++) {
      entities.push({
        id: `e${i + 1}`, kind: kinds[i % kinds.length], pos: [x + (i % 8) * 2.2 - 7.5, y, z - 3 - Math.floor(i / 8) * 2.4],
        vel: [1, 0, 0], yaw: Math.PI + (i % 5 - 2) * 0.3, hp: 10, maxHp: 10, faction: i % 8 < 4 ? 'hostile' : 'friendly',
        state: i % 8 === 7 ? { owner: 'bench', name: `Pal ${i}` } : {},
      });
    }
    path = (t) => ({ pos: [x + 0.5 + Math.sin(t * Math.PI * 2) * 4, y + 3, z + 7], yaw: Math.sin(t * Math.PI * 2) * 0.4, pitch: -0.3 });
    views.length = 0;
    views.push({ pos: [x + 0.5, y + 3, z + 7], yaw: 0, pitch: -0.3 }, { pos: [x + 0.5, y + 1, z + 1], yaw: 0.3, pitch: -0.2 });
  }
  return { edits, path, views, entities };
}

export const worldOf = (s: Setup): World => { const w = new World(SEED); w.apply(s.edits); return w; };
