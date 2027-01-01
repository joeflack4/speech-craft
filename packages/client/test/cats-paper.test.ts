import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CATS, CAT_HOLDS, CAT_POSES, type CatId, type CatPose } from '@speech-craft/shared';
import { makeCat } from '../src/cats';
import { PaperCat } from '../src/cats/paper';
import { PAPERS } from '../src/cats/paper-people';
import { VIEWS, flatten, follow, solve, standing } from '../src/cats/paper-body';
import { Pen } from '../src/cats/paper-pen';
import { boxOf, sheetsKept } from '../src/cats/paper-sheet';

/** A canvas that only counts what is filled on it, since there is no page here. */
let filled = 0;
const ctx = { fillStyle: '', globalAlpha: 1, save() {}, restore() {}, beginPath() {}, moveTo(x: number, y: number) { if (!Number.isFinite(x + y)) throw new Error('not a number'); }, lineTo(x: number, y: number) { if (!Number.isFinite(x + y)) throw new Error('not a number'); }, closePath() {}, clip() {}, fill() { filled++; } };
beforeEach(() => { vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) }); });
afterEach(() => { vi.unstubAllGlobals(); });

const made = async (id: CatId) => (await makeCat(id, 'paper')) as PaperCat;
const beats = (cat: PaperCat, n: number, now = { speed: 0, mouth: 0 }, each?: () => void) => { for (let i = 0; i < n; i++) { cat.live(1 / 12 + 1e-6, now); each?.(); } };
/** Which bits of the sheet are up: that is, which drawings. */
const drawing = (cat: PaperCat) => cat.pieces().map((p) => p.name).join() + cat.pieces()[0].uv.join();
const corners = (cat: PaperCat) => [...(cat.mesh.geometry.attributes.position.array as Float32Array)];

describe('the cat people on paper', () => {
  it('are all drawn, whole, with a piece for every part from every side', async () => {
    for (const { id, height } of CATS) {
      filled = 0;
      const cat = await made(id);
      expect(cat, id).toBeInstanceOf(PaperCat);
      expect(cat.height).toBe(height);
      expect(filled, id).toBeGreaterThan(2000);
      for (const view of VIEWS) {
        cat.seenFrom(view);
        beats(cat, 3);
        expect(cat.view).toBe(view);
        const names = cat.pieces().map((p) => p.name);
        for (const part of ['tail', 'trunk', 'hair', 'face', 'leg0', 'leg1', 'foot0', 'foot1', 'sleeve0', 'sleeve1', 'hand0:', 'hand1:', 'ear-far', 'ear-near']) expect(names.some((n) => n.startsWith(part)), `${id} ${view} ${part}`).toBe(true);
        expect(corners(cat).every(Number.isFinite), `${id} ${view}`).toBe(true);
      }
      cat.dispose();
    }
  });

  it('stand as tall as they should, to the crown without hair and ears, with their soles on the ground', () => {
    for (const { id, height } of CATS) {
      const { build, pieces } = PAPERS[id]();
      const flat = flatten(build, standing(), 0);
      const top = (name: string) => { const piece = pieces(0).find((p) => p.name === name)!; const pen = new Pen(); piece.draw(pen); const box = boxOf(pen.ops); return { go: follow(flat, piece.hold), box }; };
      const face = top('face');
      expect(Math.abs(face.go(0, face.box[3])[1] / 100 - height), id).toBeLessThan(0.03);
      const foot = top('foot0');
      expect(Math.abs(foot.go(0, foot.box[1])[1]), id).toBeLessThan(3);
    }
  });

  it('move their mouths as they speak, and shut them again', async () => {
    const cat = await made('cat-woman');
    beats(cat, 2);
    expect(cat.shown.mouth).toBe('rest');
    const before = drawing(cat);
    const seen = new Set<string>();
    beats(cat, 24, { speed: 0, mouth: 0.8 }, () => seen.add(cat.shown.mouth));
    expect(seen.size).toBeGreaterThan(2);
    expect(seen.has('rest')).toBe(false);
    expect(drawing(cat)).not.toBe(before);
    beats(cat, 12);
    expect(cat.shown.mouth).toBe('rest');
    cat.dispose();
  });

  it('blink now and then', async () => {
    const cat = await made('cat-boy');
    const eyes: string[] = [];
    beats(cat, 240, undefined, () => eyes.push(cat.shown.eyes));
    const shut = eyes.filter((e) => e === 'shut').length;
    expect(shut).toBeGreaterThan(1);
    expect(shut).toBeLessThan(20);
    expect(eyes.filter((e) => e === 'open').length).toBeGreaterThan(180);
    cat.dispose();
  });

  it('show another drawing from another side, and turn a little in between', async () => {
    const cat = await made('cat-man');
    beats(cat, 3);
    const front = drawing(cat);
    cat.seenFrom(12);
    beats(cat, 1);
    expect([cat.view, cat.off]).toEqual([0, 12]);
    // Just over the line it does not jump to and fro.
    cat.seenFrom(25);
    beats(cat, 1);
    expect(cat.view).toBe(0);
    cat.seenFrom(-95);
    beats(cat, 1);
    expect(cat.view).toBe(-90);
    expect(drawing(cat)).not.toBe(front);
    cat.dispose();
  });

  it('turn to the camera, which stands in front of or beside them', async () => {
    const cat = await made('cat-girl');
    const camera = new THREE.PerspectiveCamera();
    const see = (x: number, z: number) => {
      camera.position.set(x, 1, z);
      camera.updateMatrixWorld(true);
      cat.object.updateMatrixWorld(true);
      (cat.mesh.onBeforeRender as (...a: unknown[]) => void)(null, null, camera);
      beats(cat, 1);
      // The paper's near side.
      const way = new THREE.Vector3(0, 0, 1).transformDirection(cat.mesh.matrixWorld);
      expect(way.dot(new THREE.Vector3(x, 0, z).normalize())).toBeCloseTo(1, 5);
      return cat.view;
    };
    // They face -z, and their right hand is at +x.
    expect([see(0, -4), see(4, 0), see(0, 4), see(-4, 0), see(-3, -3)]).toEqual([0, -90, 180, 90, 45]);
    cat.dispose();
  });

  it('walk twelve drawings a second, and stand still in between', async () => {
    const cat = await made('cat-woman');
    cat.seenFrom(-90);
    beats(cat, 8, { speed: 1.5, mouth: 0 });
    const held = corners(cat);
    cat.live(0.01, { speed: 1.5, mouth: 0 });
    expect(corners(cat)).toEqual(held);
    beats(cat, 1, { speed: 1.5, mouth: 0 });
    expect(Math.max(...corners(cat).map((n, i) => Math.abs(n - held[i])))).toBeGreaterThan(0.02);
    cat.dispose();
  });

  it('bend at knee and elbow, for what is to come', () => {
    const { build } = PAPERS['cat-man']();
    const pose = standing();
    for (const leg of pose.legs) Object.assign(leg, { lift: 90, bend: 90, out: 0 });
    for (const arm of pose.arms) Object.assign(arm, { lift: 0, bend: 90, out: 0, inward: 0 });
    const { bones, ahead } = flatten(build, pose, -90);
    const [hip, knee, foot] = [bones.thigh0.at, bones.shin0.at, bones.foot0.at];
    expect(knee[0] - hip[0]).toBeCloseTo(build.leg[0], 3);
    expect(knee[1] - foot[1]).toBeCloseTo(build.leg[1], 3);
    expect(ahead[0]).toBeCloseTo(build.arm[1], 3);
  });

  /** After a second and a half of it. */
  const doing = (cat: PaperCat, pose: CatPose, more: { mouth?: number; holds?: (typeof CAT_HOLDS)[number]; speed?: number } = {}) => {
    for (let i = 1; i <= 18; i++) cat.live(1 / 12 + 1e-6, { speed: more.speed ?? 0, mouth: more.mouth ?? 0, pose, since: i / 12, holds: more.holds });
  };
/** How high the corners in use are. */
  const heights = (cat: PaperCat) => { const at = corners(cat); const { index, groups } = cat.mesh.geometry; return [...new Set(index!.array.slice(0, groups[0].count))].map((i) => at[i * 3 + 1]); };

  it('have a picture of everything there is to do, from every side, and keep out of the ground', async () => {
    for (const { id } of CATS) {
      const cat = await made(id);
      for (const pose of Object.keys(CAT_POSES) as CatPose[]) for (const view of VIEWS) {
        cat.seenFrom(view);
        doing(cat, pose, pose === 'walk' || pose === 'stalk' ? { speed: 0.6 } : {});
        expect(corners(cat).every(Number.isFinite), `${id} ${pose} ${view}`).toBe(true);
        // The room round a drawing goes a little further than its ink.
        expect(Math.min(...heights(cat)), `${id} ${pose} ${view}`).toBeGreaterThan(-0.12);
        cat.live(1 / 12 + 1e-6, { speed: 0, mouth: 0 });
      }
      cat.dispose();
    }
  });

  it('talk whatever they do, but not in their sleep', async () => {
    const cat = await made('cat-boy');
    for (const pose of Object.keys(CAT_POSES) as CatPose[]) {
      doing(cat, pose, { mouth: 0.8 });
      const seen = new Set<string>();
      for (let i = 0; i < 6; i++) { cat.live(1 / 12 + 1e-6, { speed: 0, mouth: 0.8, pose, since: 1.5 }); seen.add(cat.shown.mouth); }
      if (pose === 'nap') expect([...seen]).toEqual(['rest']); else expect(seen.size, pose).toBeGreaterThan(2);
    }
    cat.dispose();
  });

  it('sleep curled up, in a drawing of its own, low on the ground, and get up again', async () => {
    const cat = await made('cat-woman');
    beats(cat, 3);
    doing(cat, 'nap');
    const names = cat.pieces().map((p) => p.name);
    expect(names).toContain('nap');
    expect(names).not.toContain('trunk');
    expect(cat.shown.eyes).toBe('shut');
    // The tail lies over everything, up to the nose.
    expect(names.at(-1)).toBe('tail');
    const high = Math.max(...heights(cat));
    expect(high).toBeLessThan(0.75);
    beats(cat, 8);
    expect(cat.pieces().map((p) => p.name)).toContain('trunk');
    cat.dispose();
  });

  it('show what is in their hands, and put it away', async () => {
    const cat = await made('cat-man');
    const held = () => cat.pieces().filter((p) => p.name.startsWith('prop:')).map((p) => p.name.slice(5));
    for (const holds of CAT_HOLDS) { doing(cat, 'stand', { holds }); expect(held()).toEqual([holds]); }
    for (const [pose, what] of [['carry', ['basket']], ['fish', ['line', 'rod']], ['flute', ['flute']], ['sweep', ['broom']]] as const) { doing(cat, pose); expect(held(), pose).toEqual(what); }
    doing(cat, 'stand');
    expect(held()).toEqual([]);
    cat.dispose();
  });

  it('sit with their weight on a seat half a block high, and change to it in steps', async () => {
    for (const { id } of CATS) {
      const cat = await made(id);
      beats(cat, 2);
      const before = cat.flat.bones.hips.at[1];
      const down: number[] = [];
      for (let i = 1; i <= 8; i++) { cat.live(1 / 12 + 1e-6, { speed: 0, mouth: 0, pose: 'sit', since: i / 12 }); down.push(cat.flat.bones.hips.at[1]); }
      expect(down.at(-1)! - 50, id).toBeGreaterThan(2);
      expect(down.at(-1)! - 50, id).toBeLessThan(10);
      if (Math.abs(before - down.at(-1)!) > 15) expect(new Set(down.map((n) => n.toFixed(1))).size, id).toBeGreaterThanOrEqual(4);
      cat.dispose();
    }
  });

  it('reach with an arm to where it is told', () => {
    const { build } = PAPERS['cat-girl']();
    const pose = standing();
    pose.arms[1].to = [15, 80, 20];
    const [elbow, wrist] = solve(build, pose).arms[1];
    wrist.forEach((n, i) => expect(n).toBeCloseTo([15, 80, 20][i], 3));
    expect(Math.hypot(...wrist.map((n, i) => n - elbow[i]))).toBeCloseTo(build.arm[1], 3);
  });

  it('share a sheet, and leave nothing when the last one goes', async () => {
    const before = sheetsKept();
    const [a, b] = [await made('cat-man'), await made('cat-man')];
    expect(sheetsKept()).toBe(before + 1);
    const [ink] = a.mesh.material as THREE.MeshLambertMaterial[];
    expect((b.mesh.material as THREE.MeshLambertMaterial[])[0].map).toBe(ink.map);
    const { width, height } = ink.map!.image as { width: number; height: number };
    // With its smaller copies, under 40 MB.
    expect((width * height * 4 * 4) / 3).toBeLessThan(40e6);
    const gone: string[] = [];
    ink.map!.addEventListener('dispose', () => gone.push('sheet'));
    for (const c of [a, b]) {
      c.mesh.geometry.addEventListener('dispose', () => gone.push('shape'));
      for (const m of c.mesh.material as THREE.Material[]) m.addEventListener('dispose', () => gone.push('material'));
    }
    const scene = new THREE.Scene().add(a.object, b.object);
    a.dispose();
    a.dispose();
    expect(gone.sort()).toEqual(['material', 'material', 'shape']);
    b.dispose();
    expect(gone.sort()).toEqual(['material', 'material', 'material', 'material', 'shape', 'shape', 'sheet']);
    expect([sheetsKept(), scene.children.length]).toEqual([before, 0]);
  });
});
