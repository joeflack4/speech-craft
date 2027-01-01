/**
 * The four cat people on paper: who is built how, what they wear, and every piece of them from every side. River and
 * forest folk: linen and wool, oiled leather, collars plaited from reeds, toggles turned from wood and painted.
 */
import type { CatId } from '@speech-craft/shared';
import { Pen, Tube, dim, lerp, mix, oval, smooth, type P, type Row } from './paper-pen';
import { EYES, MOUTHS, drawBrows, drawEar, drawEyes, drawFace, drawMouth, earFoot, type Face } from './paper-face';
import { braided, bunches, knotted, tousled, drawBackHair, drawHair, shadowsOf, type Hair } from './paper-hair';
import { border, braid, cloth, coil, edging, folds, hand, line, reeds, shoe, strap, tail, toggle, type Shoe, type Trim } from './paper-cloth';
import { napBraid, napPiece, propPieces, type NapLook } from './paper-props';
import { headSide, type Build, type Piece, type Pose, type View } from './paper-body';

export interface Paper {
  build: Build; pieces(view: View): Piece[];
  /** How they look curled up. */
  nap: NapLook;
  /** How lively, and how heavy on their feet. */ manner: { pace: number; lively: number }; /** How they stand when nothing else is going on. */ stance(pose: Pose): void;
}

function headPieces(b: Build, f: Face, hair: Hair, view: View): Piece[] {
  const side = headSide(view);
  const flip = view > 0 && view < 180 ? -1 : 1;
  const k = b.head / 100;
  // `p.at` puts a head of 100 high at its size, mirrored for the other side.
  const on = (draw: (p: Pen) => void) => (p: Pen) => p.at(0, 0, 0, flip * k, k, () => draw(p));
  const ear = (n: 0 | 1): P => { const [x, y] = earFoot(side, n); return [flip * x, y]; };
  const far = side === 'side' ? 1 : 0;
  const out: Piece[] = [
    ...(hair.sides[side].back.length ? [{ name: 'hair-back', hold: { on: 'head', depth: -4, hang: 30 }, over: 5, fine: 1.2, draw: on((p) => drawBackHair(p, hair, side)) } satisfies Piece] : []),
    { name: 'ear-far', hold: { on: 'head', depth: -1.5, ear: ear(far ? 1 : 0) }, over: 50, fine: 1.5, draw: on((p) => drawEar(p, f, side, far ? 1 : 0)) },
    { name: 'ear-near', hold: { on: 'head', depth: -1.5, ear: ear(far ? 0 : 1) }, over: 51, fine: 1.5, draw: on((p) => drawEar(p, f, side, far ? 0 : 1)) },
    { name: 'face', hold: { on: 'head', depth: 0 }, over: 52, fine: 1.9, draw: on((p) => drawFace(p, f, side, shadowsOf(hair, side))) },
    { name: 'hair', hold: { on: 'head', depth: side === 'back' ? -1 : 1.4, hang: side === 'back' ? 30 : 46 }, over: 60, fine: 1.6, draw: on((p) => drawHair(p, hair, side)) },
  ];
  if (side !== 'back') {
    const depth = side === 'side' ? 2 : 2.6;
    for (const set of EYES) out.push({ name: `eyes:${set}`, set: 'eyes', hold: { on: 'head', depth }, over: 55, fine: 2.1, draw: on((p) => drawEyes(p, f, side, set)) });
    for (const set of MOUTHS) out.push({ name: `mouth:${set}`, set: 'mouth', hold: { on: 'head', depth: depth + 0.5 }, over: 54, fine: 2.1, draw: on((p) => drawMouth(p, f, side, set)) });
    out.push({ name: 'brows', hold: { on: 'head', depth }, over: 56, fine: 2, draw: on((p) => drawBrows(p, f, side)) });
  }
  return out;
}

const isNear = (view: View, i: 0 | 1) => (view < 0 && view > -180 ? i === 0 : i === 1);
const fromSide = (view: View) => view !== 0 && view !== 180;
/** Which layer an arm or leg is on: the far one lies under the trunk. */
const armOver = (view: View, i: 0 | 1) => (fromSide(view) && !isNear(view, i) ? 15 : 40);
const legOver = (view: View, i: 0 | 1) => (isNear(view, i) ? 11 : 8);
/** The thumb is at the front of a hanging hand. */
const thumbLeft = (view: View, i: 0 | 1) => (view === 0 ? i === 1 : view === 180 ? i === 0 : view > 0);

const limb = (rows: readonly Row[], view: View) => new Tube(rows, view, 0.14);
const handPieces = (view: View, i: 0 | 1, skin: string, k: number, glove?: string): Piece[] => (['rest', 'open', 'hold'] as const).map((set) => ({
  name: `hand${i}:${set}`, set: `hand${i}`, hold: { on: 'hand', i }, over: armOver(view, i) - 1, fine: 1.2,
  draw: (p) => hand(p, set, skin, view === 0 || view === 180 ? k * 0.94 : k, thumbLeft(view, i), glove),
}));
const footPiece = (view: View, i: 0 | 1, s: Shoe, b: Build): Piece => ({
  name: `foot${i}`, hold: { on: 'foot', i }, over: legOver(view, i) - 0.5, draw: (p) => shoe(p, view, s, b.foot, b.ankle, (view === 180 ? i === 0 : i === 1) ? 1 : -1),
});
/** The flap the tail comes out under. */
const tailFlap = (b: Build, view: View, colour: string, edge: string, paint: string, trunk: Tube, more: number): Piece[] => (Math.abs(view) < 100 ? [] : [{ name: 'flap', hold: { on: 'trunk' }, over: 46, draw(p) {
  const [x, y] = trunk.at(180, b.hip[1] + 5, more);
  const k = b.tail / 78;
  p.at(x, y, 0, k * Math.max(0.5, trunk.facing(180)), k, () => { p.form('-4.6 7!, 4.6 7!, 4.8 1, 3.4 -2.4, 0 -3.4, -3.4 -2.4, -4.8 1', colour, { line: 0.42, shade: 0.9 }, () => p.ink('-3.8 7, -3.9 1, -2.6 -1.6, 0 -2.4, 2.6 -1.6, 3.9 1, 3.8 7', 0.4, { ink: edge, from: 1, to: 1 })); toggle(p, [0, 3.4], 1, paint, 4); });
} }]);
const tailOver = (view: View) => (Math.abs(view) > 100 ? 45 : 3);

// ---------- Sorrel and Isolde: a scout in a wrap dress ----------

function woman(): Paper {
  const b: Build = { head: 25.4, chin: 144.6, shoulder: [13.9, 134.5], waist: 106, hip: [7.5, 88], arm: [26, 23], leg: [41, 38], ankle: 9, hand: 1, foot: 1, tail: 78 };
  const hair = { base: '#a5552f', lit: '#d08746', dark: '#713624' };
  const face: Face = { age: 'adult', skin: '#f0c19c', blush: '#d9795f', lip: '#b9584f', iris: ['#3f3a14', '#9c8426', '#e8cf62'], brow: '#6b3520', eye: [1.05, 1.16], at: 42, lids: 0.84, fur: hair.base, furDark: '#4b2620', inner: '#dd9c86' };
  const [dress, linen, leather] = ['#2f7274', '#f1e6cd', '#7a4a2c'];
  const trim: Trim = { ground: '#a63f30', edge: '#e2b457', mark: '#f4e3bd', step: 17, kind: 'ripple' };
  const trunkRows: Row[] = [[76, 15, 10, -1], [88, 15.6, 10.5, -1.5], [98, 13, 9, -0.5], [106, 10.8, 7.8, 0], [114, 11.8, 8.6, 0.8], [122, 13.4, 9.6, 1.3], [130, 14.4, 8.8, 0], [135, 13.4, 7.4, -1], [138.5, 8.6, 6.4, -1.3], [141.5, 5.2, 5.2, -1.2], [147, 4.7, 5, -0.4], [156, 4.7, 5, 0]];
  const skirtRows: Row[] = [[24, 24, 22, -3], [45, 21, 19, -2.6], [70, 18, 14, -2], [88, 16.8, 11.8, -1.5], [99, 13.2, 9.3, -0.5], [107, 11.1, 8.1, 0]];
  const armRows: Row[] = [[-49, 2.5, 2.3], [-40, 3.2, 2.9], [-28, 3.7, 3.4], [-15, 4.3, 4.1], [-4, 4.8, 4.6], [3, 3.6, 4], [5, 1.4, 2]];
  const sleeveRows: Row[] = [[-44, 9.4, 8.8], [-36, 7.6, 7.2], [-27, 5.6, 5.4], [-15, 5, 4.8], [-6, 5, 5], [-2, 4.6, 4.8], [0.6, 3.8, 4.2], [2.4, 2.6, 3.2], [3.3, 1.2, 1.8]];
  const legRows: Row[] = [[-82, 3.9, 4.2], [-70, 4.4, 5], [-56, 5.9, 6.2, -0.6], [-44, 5.2, 5.4], [-36, 5.9, 6], [-15, 7.6, 8], [4, 8.2, 9]];
  return {
    build: b, manner: { pace: 1, lively: 1 },
    nap: { size: 1, top: dress, sleeve: dress, cuff: leather, skin: face.skin, sash: '#d3a951', collar: '#d8b25a', lower: dress, hem: [trim.ground, trim.edge, trim.mark], leg: leather, shoe: { upper: leather, sole: '#3a2620', trim: '#e2c68d' }, more: (p, side) => { if (side === 'front') napBraid(p, hair, '#3c8d8a'); } },
    stance(q) { q.hips.roll = 2; q.chest.roll = -3; q.head.roll = 2.5; Object.assign(q.arms[0], { out: 15, lift: 4, bend: 24 }); Object.assign(q.arms[1], { out: 24, lift: 0, bend: 60, inward: 46 }); q.legs[1].out = 1; q.legs[0].out = 5; },
    pieces(view) {
      const trunk = new Tube(trunkRows, view, 0.12);
      const skirt = new Tube(skirtRows, view, (h) => lerp(0.17, 0.1, smooth(24, 107, h)));
      const hem = (a: number) => 31 + 1 * Math.sin((a * Math.PI) / 30);
      const over = (h: number) => lerp(-26, 30, smooth(20, 118, h));
      const out: Piece[] = headPieces(b, face, { ...braided(hair) }, view);
      out.push({ name: 'tail', hold: { on: 'tail' }, over: tailOver(view), draw: (p) => tail(p, b.tail, 2.5, hair.base, face.furDark, { bushy: 1.35 }) }, ...tailFlap(b, view, dress, trim.edge, '#a63f30', trunk, 1.5));
      for (const i of [0, 1] as const) {
        const s = i ? 1 : -1;
        out.push({ name: `leg${i}`, hold: { on: 'leg', i }, over: legOver(view, i), draw(p) {
          const t = limb(legRows, view);
          cloth(p, t, { top: 3, bottom: -50 }, dim(linen, 0.35), { shade: 2 });
          cloth(p, t, { top: -42, bottom: -80, more: 0.7 }, leather, { shade: 1.6, line: 0.5 });
          cloth(p, t, { top: -41, bottom: -46, more: 1.2 }, linen, { shade: 1 });
          for (const h of [-50, -57, -64, -71]) { strap(p, t, `-80 ${h + 3}, 0 ${h - 1}, 80 ${h + 3}`, 1, '#e2c68d', { line: 0.22 }, 0.9); strap(p, t, `-80 ${h - 2}, 0 ${h + 1}, 80 ${h - 2}`, 1, '#d1b074', { line: 0.22 }, 0.9); }
        } });
        out.push(footPiece(view, i, { upper: leather, sole: '#3a2620', trim: '#e2c68d' }, b));
        out.push(...handPieces(view, i, face.skin, 0.9));
        out.push({ name: `cuff${i}`, hold: { on: 'arm', i }, over: armOver(view, i) - 0.5, draw(p) {
          const t = limb(armRows, view);
          cloth(p, t, { top: -28, bottom: -42, more: 0.3 }, linen, { shade: 1.2 });
          cloth(p, t, { top: -40, bottom: -48.5, more: 0.5 }, leather, { shade: 1 });
          for (const h of [-42.5, -46]) line(p, t, `-95 ${h}, 0 ${h}, 95 ${h}`, 0.35, { ink: '#e2b457', from: 1, to: 1 }, 0.5);
        } });
        out.push({ name: `sleeve${i}`, hold: { on: 'arm', i, hem: 44 }, over: armOver(view, i), draw(p) {
          const t = limb(sleeveRows, view);
          const low = (a: number) => -43.5 + 0.8 * Math.sin(a / 14);
          // The inside of the wide end.
          p.fill(oval(t.at(view, -43.5)[0], -43.4, t.size(-43.5)[0], 2), dim(dress, 1.4));
          cloth(p, t, { top: 3.3, bottom: low }, dress, { shade: 1.8 }, () => folds(p, t, dress, [[s * 60, -40, -20, 16, -8], [s * 105, -40, -16, 14, 6], [s * 10, -40, -24, 12, 4], [s * 150, -40, -18, 14, 4], [s * 75, 1, -12, 9, 12], [-s * 40, -40, -25, 12, 0]]));
          border(p, t, low, 5, { ...trim, step: 36 });
        } });
      }
      out.push({ name: 'trunk', hold: { on: 'trunk' }, over: 20, draw(p) {
        // Neck, shirt, and the two halves of the dress, the left one over the right.
        cloth(p, trunk, { top: 155, bottom: 138 }, face.skin, { line: 0.3, shade: 1.6, dark: mix(dim(face.skin, 0.62), face.blush, 0.22) });
        cloth(p, trunk, { top: (a) => 143.5 - 1.2 * Math.cos(a / 57), bottom: 100, more: 0.3 }, linen, { shade: 1.2 });
        const right = (h: number) => lerp(24, -24, smooth(108, 142, h));
        const left = (h: number) => lerp(-34, 25, smooth(106, 142, h));
        const neck = (a: number) => 140.8 - 1 * Math.cos(a / 57);
        cloth(p, trunk, { top: neck, bottom: 99, lo: -190, hi: right, more: 0.7 }, dress, { shade: 1.4 });
        edging(p, trunk, '-22 136, -14 130, 0 120, 22 108', 2.6, { ...trim }, 0.9);
        cloth(p, trunk, { top: neck, bottom: 99, lo: left, hi: 170, more: 0.9 }, dress, { shade: 1.6 }, () => folds(p, trunk, dress, [[60, 108, 124, 12, 10], [25, 108, 118, 10, 14], [85, 108, 120, 10, 2], [140, 108, 122, 10, 0], [-150, 108, 122, 10, 0]]));
        edging(p, trunk, '21 136, 10 130, -12 119, -33 107', 3.4, trim, 1.2);
      } });
      out.push({ name: 'skirt', hold: { on: 'skirt', hem: 30 }, over: 25, draw(p) {
        cloth(p, skirt, { top: 100, bottom: (a) => hem(a) - 3.4, more: -1 }, linen, { shade: 2 }, () => { for (let a = -360; a < 360; a += 9) if (skirt.facing(a) > 0.1) p.ink([skirt.at(a, 26, -1), skirt.at(a, 34, -1)], 0.22, { ink: dim(linen) }); });
        cloth(p, skirt, { top: 107, bottom: hem, more: 0.1 }, dress, { shade: 3 }, () => folds(p, skirt, dress, [[-62, 30, 78, 13, 10], [-40, 30, 66, 9, 12], [20, 30, 84, 13, 6], [48, 30, 70, 10, -4], [74, 30, 88, 12, -10], [104, 30, 72, 12, -6], [135, 30, 84, 14, 0], [165, 30, 66, 11, 4], [195, 30, 88, 14, 2], [228, 30, 70, 12, 6], [258, 30, 80, 12, 10]].flatMap(([a, ...r]) => [[a, ...r], [a - 360, ...r]]) as [number, number, number, number, number][]));
        border(p, skirt, hem, 8, trim);
        // Where the front laps over, the shirt's hem looks out below.
        const lap = (h: number) => over(h);
        for (const ring of skirt.patch({ top: 52, bottom: (a) => hem(a) - 1.5, lo: (h) => lap(h) - 24 * smooth(54, 26, h), hi: lap, more: 0.4 })) p.form(ring, linen, { line: 0.3, shade: 1.4 });
        edging(p, skirt, Array.from({ length: 30 }, (_, i): P => { const h = lerp(106, 31, i / 29); return [lap(h), h]; }), 5, trim, 0.7);
      } });
      out.push({ name: 'sash', hold: { on: 'trunk' }, over: 28, draw(p) {
        cloth(p, trunk, { top: 111.5, bottom: 100.5, more: 1.5 }, leather, { shade: 1.5 }, () => { for (const h of [102, 110]) line(p, trunk, Array.from({ length: 41 }, (_, i): P => [view - 100 + i * 5, h]), 0.34, { ink: '#e2b457', from: 1, to: 1 }, 1.5); });
        reeds(p, trunk, 103.4, 108.6, '#d3a951', 1.9, 1);
        for (const [a, c] of [[18, '#3c8d8a'], [34, '#a63f30']] as const) if (trunk.facing(a) > 0.1) toggle(p, trunk.at(a, 106, 2.6), 1, c, 7, 90);
      } });
      if (trunk.facing(20) > 0.15) for (const [n, a, len] of [[0, 20, 30], [1, 31, 25]] as const) {
        const [x, y] = trunk.at(a, 102, 2.4);
        out.push({ name: `tie${n}`, hold: { on: 'hang', from: [x, y], long: len, of: 'hips' }, over: 29 + n * 0.1, draw: (p) => p.form(`${x - 1.3} ${y}!, ${x + 1.3} ${y}!, ${x + 1.8} ${y - len}!, ${x} ${y - len + 1.6}!, ${x - 1.8} ${y - len}!`, n ? '#a63f30' : leather, { line: 0.3, shade: 0.7 }, () => p.fill([[x - 3, y - len + 5], [x + 3, y - len + 5], [x + 3, y - len + 4], [x - 3, y - len + 4]], '#e2b457')) });
      }
      // The scout's rope, at her right hip.
      const at = -72;
      const seen = trunk.facing(at);
      if (seen > -0.3) {
        const [x, y] = trunk.at(at, 102, 3);
        out.push({ name: 'rope', hold: { on: 'hang', from: [x, y], long: 26, of: 'hips', loose: 0.4 }, over: seen > 0.05 ? 32 : 7, draw(p) {
          coil(p, x, y - 12, 3.6 + 5.2 * Math.max(0, seen), 12.5, '#dcc391', leather);
          // A float, painted in rings, so that the end is found in the water.
          p.ink([[x + 2, y - 3], [x + 5.4, y - 9], [x + 4.6, y - 15]], 0.7, { ink: '#c9ad74', from: 0.8, to: 0.8 });
          p.at(x + 4.6, y - 18, 8, 1, 1, () => p.form('0 4.2, 2.2 2.2, 2.3 -2, 0 -4.2, -2.3 -2, -2.2 2.2', '#f1e6cd', { line: 0.34, shade: 0.7 }, () => { p.fill('-4 1.9!, 4 1.9!, 4 0!, -4 0!', '#a63f30'); p.fill('-4 -1.2!, 4 -1.2!, 4 -2.4!, -4 -2.4!', '#2f7274'); }));
        } });
      }
      out.push({ name: 'collar', hold: { on: 'trunk' }, over: 42, draw(p) {
        reeds(p, trunk, (a) => 135 - 1.5 * Math.cos(a / 57), (a) => 141 - 1.2 * Math.cos(a / 57), '#d8b25a', 1.5, 2);
        if (trunk.facing(0) > 0.2) toggle(p, trunk.at(0, 136.6, 2.6), trunk.facing(0), '#3c8d8a', 5);
      } });
      const near = trunk.facing(44);
      if (Math.abs(view) < 130) out.push({ name: 'braid', hold: { on: 'hang', from: trunk.at(70, 146, 2), long: 46, of: 'chest', loose: 0.35 }, over: near > 0.2 ? 43 : 17, draw: (p) => braid(p, [[95, 149, 1], [72, 143, 3], [52, 136, 4.5], [44, 126, 3.6], [42, 114, 3.6], [44, 98, 4]].map(([a, h, m]) => trunk.at(a, h, m)).map(([x, y]) => `${x} ${y}`).join(', '), 7.4, hair, '#3c8d8a') });
      return out;
    },
  };
}

// ---------- what the children and the man have in common ----------

/** The outside of an arm in a sleeve that ends at `to`, with what shows of the arm below it. */
function armPiece(view: View, i: 0 | 1, rows: readonly Row[], skin: string, colour: string, to: number, more: number, extra?: (p: Pen, t: Tube, s: number) => void): Piece {
  const s = i ? 1 : -1;
  return { name: `sleeve${i}`, hold: { on: 'arm', i }, over: armOver(view, i), draw(p) {
    const t = limb(rows, view);
    const top = rows[rows.length - 1][0];
    cloth(p, t, { top: to + 4, bottom: rows[0][0] }, skin, { line: 0.34, shade: 1.3, dark: mix(dim(skin, 0.65), '#c05a48', 0.14) });
    const low = (a: number) => to + 0.5 * Math.sin(a / 16);
    cloth(p, t, { top, bottom: low, more }, colour, { shade: 1.5 }, () => folds(p, t, colour, [[s * 70, to, to * 0.5, 15, -8], [s * 115, to, to * 0.35, 12, 8], [s * 20, to, to * 0.55, 12, 4], [s * 160, to, to * 0.45, 12, 0], [s * 75, 0, to * 0.3, 10, 14]], more));
    extra?.(p, t, s);
  } };
}
const around = (view: View, h: At2): P[] => Array.from({ length: 43 }, (_, i): P => { const a = view - 105 + i * 5; return [a, typeof h === 'number' ? h : h(a)]; });
type At2 = number | ((a: number) => number);

// ---------- Pella and Minna: finds things, climbs things, writes down every bird ----------

function girl(): Paper {
  const b: Build = { head: 26, chin: 104, shoulder: [10.2, 97.2], waist: 77, hip: [5.2, 63], arm: [18.5, 16.5], leg: [28, 27], ankle: 8, hand: 0.74, foot: 0.8, tail: 52 };
  const hair = { base: '#6a4434', lit: '#a67350', dark: '#452a26', tip: '#e9cfa4' };
  const face: Face = { age: 'child', skin: '#e6ae80', blush: '#d06a4c', lip: '#b4564a', iris: ['#123f3c', '#2c8f83', '#8fe0c4'], brow: '#4a2c26', eye: [1.08, 1.24], at: 39, freckles: true, fur: hair.base, furDark: '#ecd6ae', inner: '#e09a86' };
  const [dress, teal, linen, leather] = ['#dfa437', '#2f6c6e', '#f4e9d2', '#8a5532'];
  const trim: Trim = { ground: '#2f6c6e', edge: '#f4e3bd', mark: '#b9d077', step: 24, kind: 'leaf' };
  const trunkRows: Row[] = [[54, 10.5, 8, -0.6], [63, 10.8, 8.4, -0.6], [70, 9.8, 7.8, 0], [77, 9.2, 7.3, 0.4], [84, 9.8, 7.5, 0.3], [91, 10.3, 7.2, 0], [97, 9.8, 6.4, -0.6], [100.5, 6.8, 5.4, -0.9], [103, 4.1, 4.2, -0.9], [107, 3.7, 4, -0.4], [115, 3.7, 4, 0]];
  const skirtRows: Row[] = [[34, 19.5, 18, -1.6], [48, 17, 15, -1.2], [63, 13.6, 11.2, -0.8], [72, 10.8, 8.6, 0], [79, 9.4, 7.5, 0.4]];
  const armRows: Row[] = [[-35.5, 2, 1.8], [-28, 2.5, 2.3], [-19, 2.7, 2.6], [-10, 3, 3], [-4, 3.1, 3.3], [-1, 2.7, 3.1], [1, 1.9, 2.4], [2.2, 0.7, 1.2]];
  const legRows: Row[] = [[-57, 2.9, 3], [-48, 3.5, 3.8], [-40, 4.1, 4.4, -0.3], [-29, 3.9, 4.1], [-15, 5, 5.3], [3, 5.6, 6.2]];
  return {
    build: b, manner: { pace: 1.35, lively: 1.5 },
    nap: { size: 0.78, top: dress, sleeve: dress, cuff: face.skin, skin: face.skin, sash: '#e5c77d', collar: linen, lower: dress, hem: [trim.ground, trim.edge, trim.mark], leg: teal, shoe: { upper: leather, sole: '#3f2922', trim: '#8fe0c4' } },
    stance(q) { q.hips.roll = -2; q.chest.roll = 3; q.head.roll = -4; Object.assign(q.arms[0], { out: 20, bend: 20, lift: -4 }); Object.assign(q.arms[1], { out: 16, lift: 12, bend: 118, inward: 44, hand: 'hold' }); q.legs[0].out = 1; q.legs[1].out = 6; },
    pieces(view) {
      const trunk = new Tube(trunkRows, view, 0.12);
      const skirt = new Tube(skirtRows, view, (h) => lerp(0.17, 0.1, smooth(38, 79, h)));
      const hem = (a: number) => 39 + 1.1 * Math.sin((a * Math.PI) / 26);
      const out: Piece[] = headPieces(b, face, bunches(hair, '#c9503a'), view);
      out.push({ name: 'tail', hold: { on: 'tail' }, over: tailOver(view), draw: (p) => tail(p, b.tail, 2.3, hair.base, hair.tip, { bushy: 1.9 }) }, ...tailFlap(b, view, dress, teal, '#c9503a', trunk, 1.5));
      for (const i of [0, 1] as const) {
        out.push({ name: `leg${i}`, hold: { on: 'leg', i }, over: legOver(view, i), draw(p) {
          const t = limb(legRows, view);
          cloth(p, t, { top: 3, bottom: -54 }, teal, { shade: 1.6, line: 0.45 });
          for (const h of [-31, -36.5, -42]) line(p, t, around(view, h), 0.9, { ink: '#8fbfae', from: 1, to: 1 }, 0);
          cloth(p, t, { top: (a) => -46 + 0.5 * Math.cos(a / 30), bottom: -56, more: 0.8 }, leather, { shade: 1.2 });
          cloth(p, t, { top: -44.5, bottom: -48, more: 1.2 }, linen, { shade: 0.8 });
        } });
        out.push(footPiece(view, i, { upper: leather, sole: '#3f2922', trim: i ? '#c9503a' : '#8fe0c4' }, b));
        out.push(...handPieces(view, i, face.skin, b.hand));
        out.push(armPiece(view, i, armRows, face.skin, dress, -11, 1.5, (p, t) => {
          border(p, t, -12.6, 2.8, { ...trim, step: 48 }, { more: 1.5 });
          if (i === 0) for (const [h, c] of [[-31, '#c9503a'], [-32.3, '#8fe0c4']] as const) strap(p, t, around(view, h), 1, c, { line: 0.2 }, 0.3);
        }));
      }
      out.push({ name: 'trunk', hold: { on: 'trunk' }, over: 20, draw(p) {
        cloth(p, trunk, { top: 114, bottom: 100 }, face.skin, { line: 0.3, shade: 1.2, dark: mix(dim(face.skin, 0.62), face.blush, 0.22) });
        cloth(p, trunk, { top: (a) => 101.8 - 2.2 * Math.cos(a / 57), bottom: 74, more: 0.5 }, dress, { shade: 1.5 }, () => folds(p, trunk, dress, [[40, 78, 88, 10, 6], [-40, 78, 88, 10, -6], [150, 78, 90, 10, 0], [-150, 78, 90, 10, 0]], 0.5));
        line(p, trunk, '0 98, 0 86, 0 78', 0.3, { from: 1 }, 0.5);
        if (trunk.facing(0) > 0.2) for (const [h, c] of [[93.5, '#c9503a'], [86.5, '#2f6c6e']] as const) toggle(p, trunk.at(0, h, 1.2), trunk.facing(0), c, 3.6);
      } });
      out.push({ name: 'skirt', hold: { on: 'skirt', hem: 38 }, over: 25, draw(p) {
        cloth(p, skirt, { top: 72, bottom: (a) => hem(a) - 2.6, more: -0.8 }, linen, { shade: 1.6 });
        cloth(p, skirt, { top: 78.5, bottom: hem, more: 0.3 }, dress, { shade: 2.2 }, () => folds(p, skirt, dress, [[-75, 39, 74, 13, 8], [-48, 39, 66, 10, 8], [-22, 39, 75, 12, 4], [8, 39, 64, 10, 0], [55, 39, 76, 12, -6], [82, 39, 66, 11, -6], [110, 39, 75, 13, -4], [142, 39, 66, 12, 0], [172, 39, 76, 13, 0], [205, 39, 66, 12, 2], [236, 39, 75, 12, 6], [262, 39, 66, 10, 6]].flatMap(([a, ...r]) => [[a, ...r], [a - 360, ...r]]) as [number, number, number, number, number][], 0.3));
        border(p, skirt, hem, 5.2, trim);
        // A pocket for what is found.
        if (skirt.facing(38) > 0.25) for (const ring of skirt.patch({ lo: 22, hi: 56, top: 67, bottom: (a) => 55 + 0.006 * (a - 39) ** 2, more: 1 })) p.form(ring, mix(dress, '#c9762a', 0.5), { line: 0.34, shade: 0.9 }, () => { line(p, skirt, '20 65, 39 65, 58 65', 0.8, { ink: teal, from: 1, to: 1 }, 1); });
      } });
      out.push({ name: 'belt', hold: { on: 'trunk' }, over: 28, draw(p) {
        reeds(p, trunk, 76, 79.2, '#e5c77d', 0.9, 1);
        // The strap of her bag, over the right shoulder.
        strap(p, trunk, '-52 100, -24 94, 10 84, 48 76, 88 70', 1.9, leather, { shade: 0.5 }, 1.2);
        strap(p, trunk, '-62 100, -110 96, -160 86, -215 77, -268 70', 1.9, leather, { shade: 0.5 }, 1.2);
      } });
      out.push({ name: 'collar', hold: { on: 'trunk' }, over: 42, draw(p) {
        // Two round wings of linen.
        for (const [lo, hi] of [[1, 178], [-178, -1]] as const) cloth(p, trunk, { lo, hi, top: (a) => 102.8 - 2 * Math.cos(a / 57), bottom: (a) => 96.6 - 1.6 * Math.cos(a / 57) + 2.4 * smooth(26, 0, Math.abs(a)) + 2.4 * smooth(150, 179, Math.abs(a)), more: 1.3 }, linen, { shade: 0.9, line: 0.36 }, () => line(p, trunk, around(view, (a) => 98.1 - 1.6 * Math.cos(a / 57)), 0.34, { ink: '#c9503a', from: 1, to: 1 }, 1.3));
      } });
      const bag = 92;
      const seen = trunk.facing(bag);
      const [x, y] = trunk.at(bag, 70, 3);
      const wide = 4.4 + 4.2 * Math.max(0, seen);
      out.push({ name: 'bag', hold: { on: 'hang', from: [x, y], long: 15, of: 'hips', loose: 0.35 }, over: seen > -0.2 ? 31 : 7, draw(p) {
        // Feathers stick out of it: one from a jay, one from a gull.
        for (const [dx, turn, c, d, l] of [[-0.3, 12, '#4d86b8', '#223a5c', 13], [0.32, -10, '#f6efe2', '#8a8794', 11]] as const) p.at(x + dx * wide, y - 2, turn, 1, 1, () => {
          p.form(`0 0!, -1.9 4, -2 ${l - 4}, 0.4 ${l}!, 2 ${l - 4}, 1.7 4`, c, { line: 0.3, shade: 0.7 }, () => { for (let k = 5; k < l; k += 2.6) p.fill(`-3 ${k}!, 0 ${k - 1}!, 3 ${k}!, 3 ${k + 1}!, 0 ${k}!, -3 ${k + 1}!`, d); });
          p.ink(`0 -1, 0.1 ${l - 2}`, 0.26);
        });
        p.form(`${x - wide} ${y}!, ${x + wide} ${y}!, ${x + wide * 1.06} ${y - 9}, ${x + wide * 0.86} ${y - 12.4}, ${x} ${y - 12.9}, ${x - wide * 0.86} ${y - 12.4}, ${x - wide * 1.06} ${y - 9}`, leather, { line: 0.44, shade: 1.3 });
        p.form(`${x - wide * 1.04} ${y + 0.6}!, ${x + wide * 1.04} ${y + 0.6}!, ${x + wide} ${y - 5}, ${x} ${y - 8}, ${x - wide} ${y - 5}`, mix(leather, '#c98a4c', 0.5), { line: 0.36, shade: 0.9 }, () => p.ink(`${x - wide * 0.9} ${y - 4}, ${x} ${y - 6.8}, ${x + wide * 0.9} ${y - 4}`, 0.3, { ink: '#f0dfb4', from: 1, to: 1 }));
        toggle(p, [x, y - 7.4], Math.max(0.5, seen), '#c9503a', 3);
      } });
      return out;
    },
  };
}

// ---------- Tuck and Jory: going to be a fisherman, and up on every roof ----------

function boy(): Paper {
  const b: Build = { head: 26.2, chin: 106.8, shoulder: [10.8, 98], waist: 79, hip: [5.4, 64.5], arm: [19, 17], leg: [29, 27.5], ankle: 8, hand: 0.78, foot: 0.86, tail: 56, trousers: true };
  const hair = { base: '#b9bcc0', lit: '#e9ebe8', dark: '#7f8493', tip: '#5b6072' };
  const face: Face = { age: 'child', man: true, skin: '#f2c8a4', blush: '#dd7a5e', lip: '#b9584f', iris: ['#1d3a63', '#3f82c0', '#a6dcf2'], brow: '#5b6072', eye: [1.05, 1.16], at: 39, fur: '#a9adb4', furDark: '#565b6c', inner: '#e5a593' };
  const [smock, slate, linen, leather] = ['#b5452f', '#4b5468', '#efe3c8', '#6b4630'];
  const trim: Trim = { ground: '#efe3c8', edge: '#b5452f', mark: '#3a5f78', step: 22, kind: 'rungs' };
  const trunkRows: Row[] = [[55, 10.6, 8.4, -0.6], [64.5, 11, 8.6, -0.5], [72, 10.4, 8.2, 0], [79, 10, 7.8, 0.3], [87, 10.6, 7.9, 0.3], [93, 11, 7.6, 0], [98, 10.4, 6.6, -0.6], [101.5, 7.2, 5.6, -0.9], [104, 4.3, 4.4, -0.9], [109, 3.9, 4.2, -0.4], [118, 3.9, 4.2, 0]];
  const skirtRows: Row[] = [[56, 14.2, 12, -0.6], [66, 12.8, 10.6, -0.4], [74, 11.2, 9, 0], [81, 10.2, 8, 0.3]];
  const armRows: Row[] = [[-36.5, 2.1, 1.9], [-28, 2.7, 2.4], [-19.5, 2.8, 2.7], [-10, 3.3, 3.3], [-4, 3.4, 3.6], [-1, 3, 3.4], [1, 2.1, 2.7], [2.3, 0.8, 1.3]];
  const legRows: Row[] = [[-57, 3, 3.1], [-48, 3.6, 3.9], [-41, 4.2, 4.5, -0.3], [-29, 4.1, 4.3], [-15, 5.2, 5.5], [3, 5.8, 6.4]];
  return {
    build: b, manner: { pace: 1.3, lively: 1.6 },
    nap: { size: 0.79, top: smock, sleeve: smock, cuff: face.skin, skin: face.skin, sash: '#dcc391', collar: '#3a7f8c', lower: slate, leg: linen, shoe: { upper: leather, sole: '#33231f', trim: linen } },
    stance(q) { q.hips.roll = 2.5; q.chest.roll = -3; q.head.roll = 3; Object.assign(q.arms[0], { out: 42, lift: -6, bend: 62, inward: 62, hand: 'hold' }); Object.assign(q.arms[1], { out: 14, bend: 20 }); q.legs[0].out = 7; q.legs[1].out = 4; },
    pieces(view) {
      const trunk = new Tube(trunkRows, view, 0.12);
      const skirt = new Tube(skirtRows, view, 0.14);
      const hem = (a: number) => 58.5 + 0.7 * Math.sin(a / 9);
      const out: Piece[] = headPieces(b, face, tousled(hair), view);
      out.push({ name: 'tail', hold: { on: 'tail' }, over: tailOver(view), draw: (p) => tail(p, b.tail, 2.2, '#a9adb4', '#565b6c', { bushy: 1.3, rings: '#6d7284' }) }, ...tailFlap(b, view, smock, linen, '#3a7f8c', trunk, 1.5));
      for (const i of [0, 1] as const) {
        const s = i ? 1 : -1;
        out.push({ name: `leg${i}`, hold: { on: 'leg', i }, over: legOver(view, i), draw(p) {
          const t = limb(legRows, view);
          // Long socks, and trousers turned up under the knee.
          cloth(p, t, { top: -30, bottom: -54 }, linen, { shade: 1.5, line: 0.45 }, () => { for (const h of [-40, -43]) line(p, t, around(view, h), 0.8, { ink: '#3a5f78', from: 1, to: 1 }, 0); });
          cloth(p, t, { top: 3, bottom: -36, more: 1.3 }, slate, { shade: 1.8 }, () => folds(p, t, slate, [[s * 50, -35, -20, 14, 6], [s * 110, -34, -16, 14, -8], [-s * 30, -35, -24, 12, 6], [s * 170, -35, -22, 14, 0]], 1.3));
          cloth(p, t, { top: -33.4, bottom: (a) => -37.6 + 0.4 * Math.sin(a / 20), more: 2 }, mix(slate, '#c6cbd6', 0.35), { shade: 1 });
          cloth(p, t, { top: -47.5, bottom: -56, more: 1 }, leather, { shade: 1.2 });
          cloth(p, t, { top: -46.6, bottom: -49, more: 1.5 }, dim(leather, 0.3), { shade: 0.7 });
          // One patched knee.
          if (i === 0 && t.facing(-20) > 0.2) for (const ring of t.patch({ lo: -58, hi: 20, top: -22, bottom: -30, more: 1.7 })) p.form(ring, '#a8804e', { line: 0.34, shade: 0.7 }, () => { for (let h = -23; h > -30; h -= 1.6) line(p, t, [[-62, h], [-54, h + 0.3]], 0.3, { ink: '#f0dfb4', from: 1, to: 1 }, 1.7); });
        } });
        out.push(footPiece(view, i, { upper: leather, sole: '#33231f', trim: '#efe3c8' }, b));
        out.push(...handPieces(view, i, face.skin, b.hand));
        out.push(armPiece(view, i, armRows, face.skin, smock, -19, 1.2, (p, t) => cloth(p, t, { top: -16.5, bottom: (a) => -21.4 + 0.4 * Math.sin(a / 12), more: 1.9 }, mix(smock, '#f0c9a0', 0.4), { shade: 0.9 })));
      }
      out.push({ name: 'trunk', hold: { on: 'trunk' }, over: 20, draw(p) {
        cloth(p, trunk, { top: 117, bottom: 101 }, face.skin, { line: 0.3, shade: 1.2, dark: mix(dim(face.skin, 0.62), face.blush, 0.22) });
        cloth(p, trunk, { top: (a) => 103 - 1.8 * Math.cos(a / 57), bottom: 76, more: 0.9 }, smock, { shade: 1.6 }, () => folds(p, trunk, smock, [[48, 80, 92, 11, 8], [-44, 80, 90, 11, -8], [140, 80, 93, 11, 0], [-150, 80, 92, 11, 0], [95, 80, 90, 9, 0], [-95, 80, 90, 9, 0]], 0.9));
        // The smocking over the chest.
        for (const ring of trunk.patch({ lo: -42, hi: 42, top: 97, bottom: 87, more: 1 })) p.form(ring, mix(smock, '#efe3c8', 0.16), { line: 0.26 }, () => { for (let r = 0; r < 3; r++) for (let a = -48; a < 48; a += 8) { const h = 88.5 + r * 3.2; line(p, trunk, [[a, h], [a + 4, h + 2.4], [a + 8, h]], 0.34, { ink: '#f0dfb4', from: 0.8, to: 0.8 }, 1); } });
      } });
      out.push({ name: 'skirt', hold: { on: 'skirt', hem: 57, tight: 0.7 }, over: 25, draw(p) {
        cloth(p, skirt, { top: 80, bottom: hem, more: 0.9 }, smock, { shade: 1.9 }, () => folds(p, skirt, smock, [[-70, 59, 78, 13, 6], [-30, 59, 76, 12, 6], [12, 59, 74, 11, 0], [50, 59, 78, 12, -6], [95, 59, 76, 12, 0], [140, 59, 78, 13, 0], [185, 59, 75, 12, 0], [230, 59, 78, 13, 0]].flatMap(([a, ...r]) => [[a, ...r], [a - 360, ...r]]) as [number, number, number, number, number][], 0.9));
        border(p, skirt, hem, 3.6, trim, { more: 1.1 });
      } });
      out.push({ name: 'belt', hold: { on: 'trunk' }, over: 28, draw(p) {
        for (const h of [79.6, 77.4]) { strap(p, trunk, around(view, h), 1.9, '#dcc391', { line: 0.3, shade: 0.5 }, 2); for (let a = view - 96; a < view + 96; a += 7) line(p, trunk, [[a, h - 0.9], [a + 4, h + 0.9]], 0.2, { ink: '#8f7748', from: 0.8, to: 0.8 }, 2); }
      } });
      // A kerchief, knotted in front.
      out.push({ name: 'collar', hold: { on: 'trunk' }, over: 42, draw(p) {
        cloth(p, trunk, { top: (a) => 104.2 - 1.6 * Math.cos(a / 57), bottom: (a) => 99.6 - 2.4 * Math.cos(a / 57) - (Math.abs(a) > 120 ? 5 * smooth(120, 180, Math.abs(a)) : 0), more: 1.7 }, '#3a7f8c', { shade: 1.1 }, () => { for (let a = -360; a < 360; a += 15) if (trunk.facing(a) > 0.15) p.fill(oval(...trunk.at(a, 101.4 - 1.8 * Math.cos(a / 57), 1.7), 0.55), '#efe3c8'); });
      } });
      if (trunk.facing(8) > 0.2) { const [x, y] = trunk.at(8, 98.4, 2.6); out.push({ name: 'knot', hold: { on: 'hang', from: [x, y], long: 9, of: 'chest' }, over: 43, draw(p) {
        for (const d of [-1, 1]) p.form(`${x} ${y}!, ${x + d * 3.6} ${y - 5}, ${x + d * 2.6} ${y - 8.4}!, ${x + d * 0.5} ${y - 5}`, '#3a7f8c', { line: 0.34, shade: 0.7 });
        p.form(oval(x, y, 1.7, 1.5), '#3a7f8c', { line: 0.34, shade: 0.5 });
      } }); }
      // His net, with cork floats, and a line on its winder.
      for (const [at, n] of [[78, 'net'], [-62, 'winder']] as const) {
        const seen = trunk.facing(at);
        if (seen < -0.35) continue;
        const [x, y] = trunk.at(at, 77, 3.2);
        const w = 2.8 + 4 * Math.max(0, seen);
        out.push({ name: n, hold: { on: 'hang', from: [x, y], long: 15, of: 'hips', loose: 0.5 }, over: seen > -0.05 ? 32 : 7, draw(p) {
          if (n === 'winder') {
            p.ink([[x, y + 1], [x, y - 4]], 0.5, { from: 1, to: 1, ink: '#c9ad74' });
            p.form(`${x - w * 0.62} ${y - 3}!, ${x - w * 0.3} ${y - 4}!, ${x + w * 0.3} ${y - 4}!, ${x + w * 0.62} ${y - 3}!, ${x + w * 0.5} ${y - 12}!, ${x + w * 0.2} ${y - 10.6}!, ${x - w * 0.2} ${y - 10.6}!, ${x - w * 0.5} ${y - 12}!`, '#b27b45', { line: 0.34, shade: 0.6 });
            p.form([[x - w * 0.5, y - 5], [x + w * 0.5, y - 5], [x + w * 0.5, y - 9.6], [x - w * 0.5, y - 9.6]], '#efe3c8', { line: 0.26 }, () => { for (let k = 5.6; k < 9.6; k += 0.9) p.ink([[x - w, y - k], [x + w, y - k - 0.3]], 0.22, { ink: '#3a5f78', from: 1, to: 1 }); });
            return;
          }
          const bag = `${x - w * 0.7} ${y}!, ${x + w * 0.7} ${y}!, ${x + w * 1.05} ${y - 8}, ${x + w * 0.5} ${y - 14}, ${x - w * 0.5} ${y - 14}, ${x - w * 1.05} ${y - 8}`;
          p.form(bag, '#8b9a86', { line: 0.38, shade: 1.2 }, () => {
            p.form(`${x - w * 0.8} ${y - 9}, ${x} ${y - 6.4}, ${x + w * 0.8} ${y - 9}, ${x + w} ${y - 16}, ${x - w} ${y - 16}`, '#a8c0c4', { line: 0.3, shade: 0.8 });
            for (let k = -4; k <= 4; k++) { p.ink([[x + k * w * 0.42 - 5, y + 1], [x + k * w * 0.42 + 5, y - 15]], 0.26, { ink: '#f0e6cc', from: 1, to: 1 }); p.ink([[x + k * w * 0.42 + 5, y + 1], [x + k * w * 0.42 - 5, y - 15]], 0.26, { ink: '#f0e6cc', from: 1, to: 1 }); }
          });
          for (const k of [-1, 0, 1]) p.form(oval(x + k * w * 0.62, y - 0.4 - (k ? 0 : 0.7), 1.25, 1.55), k ? '#c98a4c' : '#b5452f', { line: 0.3, shade: 0.5 });
        } });
      }
      return out;
    },
  };
}

// ---------- Corin and Bram: saddles, boats and the ferry ----------

function man(): Paper {
  const b: Build = { head: 26.2, chin: 155.8, shoulder: [18, 144.4], waist: 112, hip: [8.4, 94], arm: [29.5, 26], leg: [44, 40.5], ankle: 9.5, hand: 1.16, foot: 1.1, tail: 84, trousers: true };
  const hair = { base: '#2f3448', lit: '#6c7fa6', dark: '#1d1f2e' };
  const face: Face = { age: 'adult', man: true, skin: '#a8714c', blush: '#a04a34', lip: '#7d3f34', iris: ['#1f4028', '#4c9455', '#b6e08a'], brow: '#1d1f2e', eye: [0.96, 0.92], at: 43, lids: 0.85, beard: '#2b2c3c', fur: '#2f3448', furDark: '#151722', inner: '#a8685a' };
  const [coat, lining, linen, leather, trousers] = ['#34456f', '#d09a3e', '#efe6d2', '#74482c', '#7d6a52'];
  const trim: Trim = { ground: '#d09a3e', edge: '#f4e3bd', mark: '#7c2f28', step: 15, kind: 'rungs' };
  const trunkRows: Row[] = [[80, 15, 11.5, -1], [94, 14.4, 11.2, -1], [104, 13.3, 10, -0.2], [112, 12.7, 9.4, 0.4], [122, 14.8, 10.8, 1], [132, 17, 11.8, 1.6], [140, 17.6, 10.8, 0.6], [146, 15.4, 8.8, -0.8], [150, 10.8, 7.4, -1.3], [153.4, 6.4, 6.3, -1.1], [159, 5.8, 6, -0.4], [168, 5.8, 6, 0]];
  const skirtRows: Row[] = [[46, 21, 19, -2.4], [66, 18.6, 16, -2], [90, 15.8, 12.4, -1.2], [104, 13.7, 10.3, -0.2], [113, 12.9, 9.6, 0.4]];
  const armRows: Row[] = [[-55.5, 3.1, 2.7], [-45, 4.1, 3.7], [-36, 4.7, 4.4], [-29, 4.3, 4.3], [-16, 5.1, 5.2], [-6, 5.6, 5.8], [-1, 5, 5.6], [2, 3.5, 4.3], [3.8, 1.2, 2]];
  const legRows: Row[] = [[-88, 3.9, 4.4], [-75, 4.3, 5], [-60, 5.6, 6.2, -0.6], [-47, 5.3, 5.7], [-36, 5.9, 6.3], [-15, 7.4, 8.2], [4, 8, 9.4]];
  return {
    build: b, manner: { pace: 0.86, lively: 0.8 },
    nap: { size: 1.1, top: coat, sleeve: linen, cuff: leather, skin: face.skin, sash: leather, collar: '#d8b25a', lower: trousers, leg: leather, shoe: { upper: leather, sole: '#2f201c', trim: dim(leather, 0.45) } },
    stance(q) { q.hips.roll = -1.5; q.chest.roll = 2; q.head.roll = -1.5; Object.assign(q.arms[0], { out: 17, lift: 2, bend: 22 }); Object.assign(q.arms[1], { out: 32, lift: -4, bend: 58, inward: 52, hand: 'hold' }); q.legs[0].out = 6; q.legs[1].out = 4; },
    pieces(view) {
      const trunk = new Tube(trunkRows, view, 0.12);
      const skirt = new Tube(skirtRows, view, (h) => lerp(0.16, 0.1, smooth(46, 113, h)));
      const hem = (a: number) => 53 + 1 * Math.sin((a * Math.PI) / 34);
      const out: Piece[] = headPieces(b, face, knotted(hair, '#c9503a'), view);
      out.push({ name: 'tail', hold: { on: 'tail' }, over: tailOver(view), draw: (p) => tail(p, b.tail, 2.9, '#2f3448', '#151722', { bushy: 1.25 }) }, ...tailFlap(b, view, coat, lining, '#c9503a', trunk, 2));
      for (const i of [0, 1] as const) {
        const s = i ? 1 : -1;
        out.push({ name: `leg${i}`, hold: { on: 'leg', i }, over: legOver(view, i), draw(p) {
          const t = limb(legRows, view);
          cloth(p, t, { top: 4, bottom: -54, more: 1.5 }, trousers, { shade: 2.4 }, () => folds(p, t, trousers, [[s * 50, -50, -28, 14, 8], [s * 110, -50, -24, 15, -8], [-s * 25, -50, -34, 12, 8], [s * 170, -50, -30, 14, 0], [s * 20, -16, -34, 10, 14]], 1.5));
          cloth(p, t, { top: (a) => -47 + 2.4 * Math.cos(a / 57), bottom: -87, more: 1.1 }, leather, { shade: 2 }, () => folds(p, t, leather, [[s * 40, -84, -72, 16, 10], [-s * 40, -84, -74, 14, -8], [s * 140, -82, -66, 16, 0]], 1.1));
          cloth(p, t, { top: (a) => -46 + 2.4 * Math.cos(a / 57), bottom: (a) => -53 + 1.6 * Math.cos(a / 57), more: 2 }, dim(leather, 0.35), { shade: 1.4 }, () => line(p, t, around(view, (a) => -51.4 + 1.6 * Math.cos(a / 57)), 0.34, { ink: lining, from: 1, to: 1 }, 2));
          strap(p, t, around(view, -79), 2.2, dim(leather, 0.45), { shade: 0.6 }, 1.5);
          if (t.facing(s * 50) > 0.2) { const [x, y] = t.at(s * 50, -79, 2); p.form(oval(x, y, 1.5, 1.8), lining, { line: 0.34, shade: 0.5 }); }
        } });
        out.push(footPiece(view, i, { upper: leather, sole: '#2f201c', trim: dim(leather, 0.45) }, b));
        out.push(...handPieces(view, i, face.skin, b.hand));
        out.push(armPiece(view, i, armRows, face.skin, linen, -33, 1.5, (p, t) => {
          cloth(p, t, { top: -29.5, bottom: (a) => -35.6 + 0.5 * Math.sin(a / 12), more: 2.4 }, mix(linen, '#ffffff', 0.3), { shade: 1.1 });
          cloth(p, t, { top: -40, bottom: -53, more: 0.9 }, leather, { shade: 1.3 }, () => { for (const h of [-42, -51]) line(p, t, around(view, h), 0.36, { ink: lining, from: 1, to: 1 }, 0.9); });
          for (const h of [-44.5, -48]) if (t.facing(s * 95) > 0.2) toggle(p, t.at(s * 95, h, 1.4), t.facing(s * 95), '#c9503a', 3.6);
          // The cap of the coat's shoulder.
          cloth(p, t, { top: 3.9, bottom: (a) => -8 - 3 * Math.cos((a - s * 90) / 57), more: 1.9 }, coat, { shade: 1.6 }, () => line(p, t, around(view, (a) => -6 - 3 * Math.cos((a - s * 90) / 57)), 0.8, { ink: lining, from: 1, to: 1 }, 1.9));
        }));
      }
      const open = (h: number) => lerp(13, 30, smooth(146, 118, h)) - 8 * smooth(122, 110, h);
      out.push({ name: 'trunk', hold: { on: 'trunk' }, over: 20, draw(p) {
        cloth(p, trunk, { top: 167, bottom: 149 }, face.skin, { line: 0.34, shade: 1.8, dark: dim(face.skin, 0.75) });
        cloth(p, trunk, { top: (a) => 152.6 - 2.4 * Math.cos(a / 57), bottom: 104, more: 0.4 }, linen, { shade: 1.6 }, () => folds(p, trunk, linen, [[14, 112, 128, 8, 8], [-16, 112, 130, 8, -6]], 0.4));
        cloth(p, trunk, { top: 108, bottom: (a) => 87 - 2 * Math.cos((a - view) / 57), more: 0.6 }, trousers, { shade: 2 }, () => line(p, trunk, '0 106, 0 94, 0 82', 0.34, { from: 1, to: 1 }, 0.6));
        line(p, trunk, '0 150, 1 142, 0 134', 0.34, { from: 1 }, 0.4);
        for (const h of [146, 141, 136.5]) line(p, trunk, `-5 ${h}, 0 ${h - 1}, 5 ${h}`, 0.5, { ink: leather, from: 1, to: 1 }, 0.5);
        cloth(p, trunk, { top: (a) => 151.6 - 2 * Math.cos(a / 57), bottom: 104, lo: (h) => open(h), hi: (h) => 360 - open(h), more: 1.3 }, coat, { shade: 2.2 }, () => {
          folds(p, trunk, coat, [[62, 112, 132, 11, 8], [110, 112, 126, 10, 0], [150, 112, 134, 11, 0], [-62, 112, 132, 11, -8], [-110, 112, 126, 10, 0], [-150, 112, 134, 11, 0]], 1.3);
          line(p, trunk, '180 150, 180 128, 180 106', 0.34, { from: 1, to: 1 }, 1.3);
        });
        for (const s of [1, -1]) edging(p, trunk, Array.from({ length: 24 }, (_, i): P => { const h = lerp(147, 106, i / 23); return [s * (open(h) + 4), h]; }), 3.2, trim, 1.6);
      } });
      out.push({ name: 'skirt', hold: { on: 'skirt', hem: 52, tight: 0.72 }, over: 25, draw(p) {
        const lap = (h: number) => lerp(44, 16, smooth(50, 108, h));
        // The lining, where the far side of the open coat is seen.
        cloth(p, skirt, { top: 113, bottom: hem, lo: lap, hi: (h) => 360 - lap(h), more: 0.9 }, coat, { shade: 3 }, () => folds(p, skirt, coat, [[66, 53, 92, 14, -6], [92, 53, 80, 11, -4], [124, 53, 96, 14, 0], [156, 53, 82, 11, 4], [202, 53, 84, 12, -4], [234, 53, 96, 14, 0], [264, 53, 80, 11, 4], [290, 53, 92, 13, 6]].flatMap(([a, ...r]) => [[a, ...r], [a - 360, ...r]]) as [number, number, number, number, number][], 0.9));
        for (const [lo, hi] of [[44, 180], [-180, -44]]) border(p, skirt, hem, 5, trim, { lo, hi, more: 1.1 });
        for (const s of [1, -1]) edging(p, skirt, Array.from({ length: 24 }, (_, i): P => { const h = lerp(112, 53, i / 23); return [s * (lap(h) + 4), h]; }), 3.4, trim, 1.2);
        line(p, skirt, '180 92, 180 74, 180 56', 0.4, { from: 0, to: 1 }, 1);
      } });
      out.push({ name: 'belt', hold: { on: 'trunk' }, over: 28, draw(p) {
        cloth(p, trunk, { top: 115, bottom: 108.4, more: 2.2 }, leather, { shade: 1.3 }, () => { for (const h of [109.6, 113.8]) line(p, trunk, around(view, h), 0.34, { ink: lining, from: 1, to: 1 }, 2.2); });
        if (trunk.facing(0) > 0.15) { const [x, y] = trunk.at(0, 111.7, 2.8); const w = 4.2 * trunk.facing(0) + 0.6; p.form(oval(x, y, w, 4), '#b27b45', { line: 0.42, shade: 0.9 }, () => { p.fill(oval(x, y, w * 0.66, 2.6), '#3c8d8a'); p.fill(`${x - w * 0.5} ${y - 0.4}!, ${x} ${y + 1.6}, ${x + w * 0.5} ${y - 0.4}!, ${x} ${y + 0.3}`, '#f1e6cd'); }); }
      } });
      // The roll of tools at his right, and waxed thread at his left.
      for (const [at, n] of [[-66, 'tools'], [70, 'thread']] as const) {
        const seen = trunk.facing(at);
        if (seen < -0.35) continue;
        const [x, y] = trunk.at(at, 109, 3.4);
        const w = 3.4 + 4.6 * Math.max(0, seen);
        out.push({ name: n, hold: { on: 'hang', from: [x, y], long: 24, of: 'hips', loose: 0.3 }, over: seen > -0.05 ? 32 : 7, draw(p) {
          if (n === 'thread') {
            p.ink([[x, y + 1], [x, y - 7]], 0.6, { ink: '#c9ad74', from: 1, to: 1 });
            for (const [dy, c] of [[-9, '#c9503a'], [-15.4, '#f1e6cd']] as const) p.at(x, y + dy, 0, w / 7, 1, () => { p.form('-4 2.8!, 4 2.8!, 4 1.6!, 3 1.4!, 3 -1.4!, 4 -1.6!, 4 -2.8!, -4 -2.8!, -4 -1.6!, -3 -1.4!, -3 1.4!, -4 1.6!', '#b27b45', { line: 0.34 }); p.form('-3.6 1.6, 3.6 1.6, 3.8 0, 3.6 -1.6, -3.6 -1.6, -3.8 0', c, { line: 0.28, shade: 0.6 }, () => { for (const k of [-0.9, 0, 0.9]) p.ink([[-5, k], [5, k + 0.4]], 0.2, { ink: dim(c), from: 1, to: 1 }); }); });
            return;
          }
          // A mallet, an awl and a knife for reeds stand in it.
          p.form([[x - w * 0.62, y + 9], [x - w * 0.3, y + 9], [x - w * 0.3, y - 6], [x - w * 0.62, y - 6]], '#c99a5e', { line: 0.34, shade: 0.5 });
          p.form(`${x - w * 1.1} ${y + 13}!, ${x + w * 0.2} ${y + 13}!, ${x + w * 0.16} ${y + 7.4}!, ${x - w * 1.06} ${y + 7.4}!`, '#9a6a3c', { line: 0.4, shade: 1 });
          p.form(oval(x + w * 0.42, y + 4.4, w * 0.2 + 0.3, 2.8), '#c9503a', { line: 0.34, shade: 0.5 });
          p.form(`${x - w} ${y + 1}!, ${x + w} ${y + 1}!, ${x + w * 0.9} ${y - 17}, ${x} ${y - 19.4}, ${x - w * 0.9} ${y - 17}`, mix(leather, '#c98a4c', 0.35), { line: 0.44, shade: 1.5 }, () => { for (const k of [-0.36, 0.34]) p.ink([[x + w * k, y + 1], [x + w * k, y - 16]], 0.32, { from: 1 }); p.ink([[x - w, y - 1.4], [x + w, y - 1.4]], 0.4, { ink: lining, from: 1, to: 1 }); });
          toggle(p, [x, y - 9], Math.max(0.5, seen), '#3c8d8a', 4.4);
        } });
      }
      out.push({ name: 'collar', hold: { on: 'trunk' }, over: 42, draw(p) {
        // Open in front, where the shirt is.
        const high = (a: number) => 153.8 - 2 * Math.cos(a / 57);
        for (const ring of trunk.patch({ lo: 18, hi: 342, top: high, bottom: (a) => high(a) - 6.6, more: 2.2 })) p.form(ring, '#d8b25a', { line: 0.42, shade: 1, dark: dim('#d8b25a', 0.9) }, () => reeds(p, trunk, (a) => high(a) - 6.6, high, '#d8b25a', 2.2, 2));
      } });
      return out;
    },
  };
}

/** What is the same from every side: what they hold. And the sleeper, from in front and from behind. */
export const loosePieces = (paper: Paper): { held: Piece[]; naps: { front: Piece; back: Piece } } => ({ held: propPieces(), naps: { front: napPiece(paper.nap, 'front'), back: napPiece(paper.nap, 'back') } });

export const PAPERS: Record<CatId, () => Paper> = { 'cat-girl': girl, 'cat-woman': woman, 'cat-boy': boy, 'cat-man': man };
