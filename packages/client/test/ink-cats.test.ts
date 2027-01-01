import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CATS, CAT_HOLDS, CAT_POSES, type CatHold, type CatId, type CatPose } from '@speech-craft/shared';
import { makeCat } from '../src/cats';
import { InkCat, inkKept, makeInk, type Detail } from '../src/cats/ink';
import { KIND } from '../src/cats/ink-shape';

const mesh = (m: InkCat, name: string) => m.object.getObjectByName(name) as THREE.SkinnedMesh;
/** Every so many corners of the body, where they are now. */
function corners(m: InkCat, every = 7, of?: (i: number) => boolean): THREE.Vector3[] {
  m.object.updateMatrixWorld(true);
  const body = mesh(m, 'body');
  const at = body.geometry.attributes.position;
  const out: THREE.Vector3[] = [];
  for (let i = 0; i < at.count; i += every) if (!of || of(i)) out.push(body.applyBoneTransform(i, new THREE.Vector3().fromBufferAttribute(at, i)));
  return out;
}
const act = (m: InkCat, pose: CatPose, seconds: number, holds?: CatHold, speed = 0, from = 0) => { for (let t = from; t < from + seconds; t += 1 / 24) m.live(1 / 24, { speed, mouth: 0, pose, since: t, holds }); };
const bones = (m: InkCat) => Object.values(m.bones).flatMap((b) => [...b.position.toArray(), ...b.quaternion.toArray()]);
const apart = (a: number[], b: number[]) => a.reduce((n, x, i) => n + Math.abs(x - b[i]), 0);
const faceOf = (m: InkCat) => [...mesh(m, 'face').geometry.attributes.uv.array].join();

describe.each(CATS.map((c) => [c.id, c.height] as const))('inked %s', (id, height) => {
  it.each(['full', 'light'] as Detail[])('stands on the ground at its height, %s', (detail) => {
    const m = new InkCat(id, detail);
    act(m, 'stand', 1);
    const kind = mesh(m, 'body').geometry.attributes.ink;
    const made = mesh(m, 'body').geometry.attributes.position;
    // The crown of the skull, under the hair and between the ears.
    const top = Math.max(...corners(m, 1, (i) => kind.getY(i) === KIND.skin && Math.hypot(made.getX(i), made.getZ(i)) < 0.05).map((p) => p.y));
    expect(Math.abs(top - height)).toBeLessThan(0.03);
    expect(m.height).toBe(height);
    expect(Math.abs(Math.min(...corners(m, 1).map((p) => p.y)))).toBeLessThan(0.02);
    if (detail === 'light') expect(m.triangles).toBeLessThanOrEqual(20000);
    m.dispose();
  });

  it('changes its face to speak and to blink, and its body for every pose', () => {
    const m = new InkCat(id, 'light');
    act(m, 'stand', 1);
    m.show('ahead', 'rest');
    const calm = faceOf(m);
    m.show('ahead', 'wide');
    const wide = faceOf(m);
    m.show('shut', 'rest');
    expect(new Set([calm, wide, faceOf(m)]).size).toBe(3);
    // Left alone for a while it blinks by itself, and while it speaks its mouth opens.
    const seen = new Set<string>();
    for (let t = 0; t < 12; t += 1 / 24) { m.live(1 / 24, { speed: 0, mouth: t > 6 ? 0.9 : 0 }); seen.add(m.gaze); seen.add(m.mouth); }
    expect(seen).toContain('shut');
    expect(seen).toContain('wide');

    for (const pose of Object.keys(CAT_POSES) as CatPose[]) {
      if (pose === 'stand') continue;
      act(m, 'stand', 0.6);
      const before = bones(m);
      act(m, pose, 0.45, undefined, pose === 'walk' ? 1.3 : 0);
      expect(apart(before, bones(m)), pose).toBeGreaterThan(1);
    }
    m.dispose();
  });

  it('never comes apart nor sinks into the ground, whatever it does next', () => {
    const m = new InkCat(id, 'light');
    for (const pose of Object.keys(CAT_POSES) as CatPose[]) {
      for (const [at, long] of [[0, 0.15], [0.15, 0.3], [0.45, 1.2], [1.65, 2.5]]) {
        act(m, pose, long, undefined, pose === 'walk' || pose === 'stalk' ? 1 : 0, at);
        for (const p of corners(m, 11)) {
          expect(Number.isFinite(p.x + p.y + p.z), pose).toBe(true);
          expect(p.length(), pose).toBeLessThan(height * 1.5);
          // Cloth that lies under somebody may go into the ground a little.
          expect(p.y, `${pose} ${at}`).toBeGreaterThan(-0.1);
        }
      }
    }
    m.dispose();
  });

  it('has in its hands what it holds, and nothing else', () => {
    const m = new InkCat(id, 'light');
    const bone: Record<CatHold, string> = { basket: 'basket', fish: 'rod', flute: 'flute', broom: 'broom' };
    for (const holds of [undefined, ...CAT_HOLDS]) for (const pose of ['stand', 'walk', 'carry', 'fish', 'flute', 'sweep'] as const) {
      act(m, pose, 0.5, holds, pose === 'walk' ? 1 : 0);
      for (const h of CAT_HOLDS) expect(m.bones[bone[h]].scale.x > 0.5, `${pose} ${holds} ${h}`).toBe(h === holds);
    }
    m.dispose();
  });
});

describe('inked cat people', () => {
  it('share their shapes, and leave nothing behind', async () => {
    const all = await Promise.all([...CATS.map((c) => makeCat(c.id as CatId, 'ink')), makeInk('cat-boy'), makeInk('cat-boy', 'light')]);
    expect(inkKept()).toBe(CATS.length + 1);
    const on = new THREE.Scene();
    for (const m of all) on.add(m.object);
    for (const m of all) { m.dispose(); m.dispose(); }
    expect(inkKept()).toBe(0);
    expect(on.children).toHaveLength(0);
  });

  it('draw four times each, and work nothing out for a camera', () => {
    const m = new InkCat('cat-woman');
    let calls = 0;
    m.object.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      calls += Array.isArray(o.material) ? o.material.length : 1;
      expect(o.onBeforeRender).toBe(THREE.Object3D.prototype.onBeforeRender);
    });
    expect(calls).toBe(4);
    m.dispose();
  });
});
