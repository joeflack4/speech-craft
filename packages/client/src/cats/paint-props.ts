/** What the watercolour cat people can have in their hands, painted as they are. Everybody shares one set, kept while anybody is there. */
import * as THREE from 'three';
import { Figure } from './paint-body';
import * as art from './paint-brushwork';
import { FOLK } from './paint-folk';
import type { Prop } from './paint-moves';
import { Page } from './paint-page';
import { KIND, Solid, run, type V } from './paint-shape';

const { PI, sin, cos } = Math;
type Shapes = Record<Prop, [THREE.BufferGeometry, THREE.BufferGeometry]>;
export interface Props { shapes: Shapes; page: THREE.Texture }

function make(light: boolean): Props {
  const page = new Page(1024, 512);
  const f = new Figure(FOLK['cat-girl'].build, page, light ? 0.6 : 1);
  const one = (draw: () => void): [THREE.BufferGeometry, THREE.BufferGeometry] => { f.s = new Solid(['hips'], light ? 0.6 : 1); draw(); return f.s.geometry(); };
  const hips = f.only('hips');
  const wood = f.piece('wood', 40, 300, (b) => { b.wash('#b58a5c', '#9c7148'); for (let i = 0; i < 6; i++) { const x = b.any() * b.w; b.line([[x, b.any() * 80], [x + 3, 150], [x - 2, 220 + b.any() * 80]], 2, '#6b4a30', 0.55); } });
  const wicker = f.piece('wicker', 300, 130, art.wicker('#cda468'));
  const rim = f.piece('rim', 200, 20, art.plain('#a97f4a'));
  const cloth = f.piece('cloth', 120, 90, (b) => { b.wash('#f2e8d2'); for (let i = 0; i < 5; i++) { b.line([[0, i * 20 + 6], [60, i * 20 + 9], [120, i * 20 + 6]], 4, '#b8655a', 0.6); b.line([[i * 26 + 8, 0], [i * 26 + 10, 45], [i * 26 + 8, 90]], 4, '#b8655a', 0.45); } });
  const apple = f.piece('apple', 64, 64, (b) => { b.wash('#d97b4f', '#c8584a').cloud(20, 18, 20, '#f2cf74', 0.8); });
  const scales = f.piece('scales', 90, 220, (b) => {
    b.wash('#8fb0bd', '#dfe8e0');
    b.cloud(b.w / 2, 110, 60, '#eef3ea', 0.5);
    for (let j = 3; j < 10; j++) for (let i = 0; i < 6; i++) { const [x, y] = [(i + (j & 1) * 0.5) * 16, j * 19]; b.line([[x, y], [x + 7, y + 8], [x + 14, y]], 2, '#55798c', 0.5); }
    for (const x of [22, 68]) { b.spot(x, 34, 7, 7, '#fffaf0', 1, 1).spot(x, 34, 3.5, 3.5, '#33313c', 1, 0); }
  });
  const fin = f.piece('fin', 48, 90, art.hair('#7c9fb0', '#9fbcc4', '#d9e4dc', { strands: 5 }));
  const reed = f.piece('reed', 40, 240, (b) => { b.wash('#d8b878', '#c49a58'); for (const y of [30, 120, 210]) b.line([[0, y], [20, y + 1], [40, y]], 5, '#8a5f3a', 0.8); for (const y of [90, 108, 140, 158, 176]) b.spot(20, y, 4, 4, '#4f3628', 0.95, 1); });
  const brush = f.piece('brush', 90, 130, art.hair('#a98348', '#d0ab66', '#e6cf96', { strands: 9 }));
  const band = f.piece('band', 60, 16, art.plain('#7f9160'));
  const thread = f.piece('thread', 16, 16, art.plain('#e9e3d2'));
  const red = f.piece('float', 32, 32, (b) => { b.wash('#f4e6c4', '#f4e6c4'); b.ctx.fillStyle = '#c8584a'; b.ctx.fillRect(-4, -4, 40, 18); });
  const shapes: Shapes = {
    basket: one(() => {
      f.basket([0, 0, 0], [0.155, 0.075, 0.115], wicker, rim, 'hips');
      // A handle over it, a cloth, and something round and red under that.
      f.cord(Array.from({ length: 9 }, (_, i): V => { const a = PI * (i / 8); return [0.15 * cos(a), 0.06 + 0.15 * sin(a), 0]; }), [0.008, 0.01], rim, hips, { nv: 16, line: 1 });
      f.ball([0, 0.05, 0], [0.135, 0.045, 0.098], cloth, 'hips', { square: 0.8, line: 0.6 });
      for (const [x, z, r] of [[-0.05, -0.03, 0.036], [0.035, -0.045, 0.034], [0.05, 0.035, 0.036], [-0.03, 0.045, 0.033]] as const) f.ball([x, 0.09, z], [r, r * 0.94, r], apple, 'hips', { nu: 9, nv: 7 });
    }),
    fish: one(() => {
      const wide = run([0, 0.014], [0.2, 0.038], [0.45, 0.046], [0.8, 0.018], [1, 0.011]);
      f.cord([[0, 0.012, 0], [0, -0.03, 0]], 0.0022, thread, hips, { nv: 3, line: 0.5 });
      f.s.tube({ path: [[0, -0.02, 0], [0.004, -0.1, 0], [-0.003, -0.18, 0], [0, -0.25, 0]], r: (v) => [wide(v) * 0.42, wide(v)], rect: scales, bones: hips, nu: 12, nv: 14, caps: [0.1, 0], uv: (u, v) => [(u * 2) % 1, v] });
      for (const k of [-1, 1]) f.lock({ loose: true, at: [[0, -0.24, 0], [0, -0.275, k * 0.02], [0.004, -0.32, k * 0.045]], w: 0.17, rect: fin, bones: hips, kind: KIND.cloth, nv: 5 });
      f.lock({ loose: true, at: [[0, -0.1, 0.035], [0, -0.13, 0.06], [0, -0.17, 0.062]], w: 0.14, rect: fin, bones: hips, kind: KIND.cloth, nv: 4 });
      for (const k of [-1, 1]) f.lock({ loose: true, at: [[k * 0.016, -0.095, -0.004], [k * 0.032, -0.12, 0], [k * 0.034, -0.15, 0.006]], w: 0.1, rect: fin, bones: hips, kind: KIND.cloth, nv: 4 });
    }),
    flute: one(() => {
      const wide = run([0, 0.008], [0.1, 0.011], [0.85, 0.0125], [1, 0.019]);
      f.s.tube({ path: [[0, 0, 0.012], [0, 0, -0.18], [0, 0, -0.37]], r: (v) => [wide(v), wide(v)], rect: reed, bones: hips, nu: 9, nv: 12 });
      f.lock({ loose: true, at: [[0.012, -0.004, -0.34], [0.03, -0.05, -0.35], [0.026, -0.11, -0.345]], w: 0.07, rect: band, bones: hips, kind: KIND.cloth, nv: 5 });
    }),
    broom: one(() => {
      f.s.tube({ path: [[0, 0.6, 0], [0.004, 0.1, 0], [0, -0.4, 0]], r: () => [0.0115, 0.0115], rect: wood, bones: hips, nu: 8, nv: 12, caps: [0.02, 0] });
      const wide = run([0, 0.018], [0.15, 0.03], [0.6, 0.058], [1, 0.075]);
      f.s.tube({ path: [[0, -0.34, 0], [0, -0.46, 0], [0.006, -0.6, 0]], r: (v, a) => { const r = wide(v) * (1 + 0.07 * sin(a * 9) * v); return [r, r * 0.6]; }, rect: brush, bones: hips, nu: 20, nv: 8 });
      for (let i = 0; i < 9; i++) { const a = (i / 9) * PI * 2; f.lock({ loose: true, at: [[0.02 * cos(a), -0.38, 0.014 * sin(a)], [0.052 * cos(a), -0.5, 0.032 * sin(a)], [(0.075 + 0.014 * (i % 3)) * cos(a) + 0.006, -0.6 - 0.012 * (i % 2), 0.05 * sin(a)]], w: 0.13, rect: brush, bones: hips, kind: KIND.cloth, nv: 5, line: 0.8 }); }
      for (const y of [-0.385, -0.42]) f.cord(Array.from({ length: 9 }, (_, i): V => { const a = (i / 8) * PI * 2; const r = y < -0.4 ? 0.041 : 0.034; return [r * cos(a), y, r * 0.62 * sin(a)]; }), 0.005, band, hips, { nv: 14 });
    }),
    // Both run from where they are held: the rod ahead and bending up a little, the line down, one block long.
    rod: one(() => {
      f.s.tube({ path: [[0, 0, 0], [0, 0, -0.4], [0, 0.008, -0.8], [0, 0.05, -1.15]], r: (v) => [0.0125 - 0.009 * v, 0.0125 - 0.009 * v], rect: wood, bones: hips, nu: 7, nv: 16 });
      f.s.tube({ path: [[0, 0, 0.01], [0, 0, -0.1], [0, 0, -0.2]], r: (v) => [0.0165 + 0.001 * sin(v * 9), 0.0165], rect: band, bones: hips, nu: 8, nv: 4, caps: [0.1, 0.1] });
    }),
    line: one(() => {
      f.cord([[0, 0, 0], [0, -0.5, 0], [0, -1, 0]], 0.0017, thread, hips, { nu: 4, nv: 3, line: 0.4 });
      f.ball([0, -0.93, 0], [0.013, 0.02, 0.013], red, 'hips', { nu: 8, nv: 6 });
    }),
  };
  return { shapes, page: page.finish(light ? 0.5 : 1) };
}

const kept: Partial<Record<'full' | 'light', { made: Props; users: number }>> = {};
export function takeProps(light: boolean): Props {
  const one = (kept[light ? 'light' : 'full'] ??= { made: make(light), users: 0 });
  one.users++;
  return one.made;
}
export function giveBackProps(light: boolean): void {
  const key = light ? 'light' : 'full';
  const one = kept[key];
  if (!one || --one.users) return;
  for (const pair of Object.values(one.made.shapes)) for (const g of pair) g.dispose();
  one.made.page.dispose();
  delete kept[key];
}
export const propsKept = (): number => Object.keys(kept).length;
