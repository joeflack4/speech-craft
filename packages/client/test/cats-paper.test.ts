import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CATS, type CatId } from '@speech-craft/shared';
import { makeCat } from '../src/cats';
import { PaperCat } from '../src/cats/paper';
import { PAPERS } from '../src/cats/paper-people';
import { VIEWS, flatten, follow, standing } from '../src/cats/paper-body';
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
