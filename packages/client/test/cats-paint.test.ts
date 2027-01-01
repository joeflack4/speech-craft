import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CATS, CAT_POSES, type CatHold, type CatId, type CatPose } from '@speech-craft/shared';
import { makeCat } from '../src/cats';
import { PaintCat, paintKept } from '../src/cats/paint';
import { JOINTS } from '../src/cats/paint-body';
import { paper } from '../src/cats/paint-material';
import { propsKept } from '../src/cats/paint-props';
import { CellLight } from '../src/light';

const meshes = (o: THREE.Object3D): THREE.SkinnedMesh[] => { const all: THREE.SkinnedMesh[] = []; o.traverse((m) => { if ((m as THREE.SkinnedMesh).isSkinnedMesh) all.push(m as THREE.SkinnedMesh); }); return all; };
/** Where their corners are as they stand now, or one in so many, with the joint each follows most. */
function corners(cat: PaintCat, every = 1): { at: THREE.Vector3; joint: string }[] {
  cat.object.updateMatrixWorld(true);
  const [mesh] = meshes(cat.object);
  mesh.skeleton.update();
  return Array.from({ length: Math.floor(mesh.geometry.attributes.position.count / every) }, (_, n) => n * every).map((i) => ({ at: mesh.getVertexPosition(i, new THREE.Vector3()), joint: JOINTS[mesh.geometry.attributes.skinIndex.getX(i)] }));
}

describe('the watercolour cat people', () => {
  it('stand as tall as they should without their ears, with their feet on the ground, and are not too much to draw', async () => {
    for (const { id, height } of CATS) {
      const cat = await makeCat(id, 'paint') as PaintCat;
      expect(cat, id).toBeInstanceOf(PaintCat);
      const all = corners(cat);
      for (const a of Object.values(meshes(cat.object)[0].geometry.attributes)) expect(Array.from(a.array).every(Number.isFinite), id).toBe(true);
      const top = Math.max(...all.filter((c) => c.joint === 'head').map((c) => c.at.y));
      const low = Math.min(...all.filter((c) => c.joint.startsWith('foot')).map((c) => c.at.y));
      expect(Math.abs(top - height), `${id} is ${top}`).toBeLessThan(0.03);
      expect(cat.height).toBe(height);
      expect(Math.abs(low), `${id}'s feet are at ${low}`).toBeLessThan(0.03);
      expect(meshes(cat.object).length).toBe(2);
      expect(meshes(cat.object).reduce((n, m) => n + m.geometry.index!.count / 3, 0), id).toBeLessThan(45_000);
      cat.dispose();
    }
  });

  it('open their mouths as they speak and shut them again, and blink', () => {
    for (const { id } of CATS) {
      const cat = new PaintCat(id);
      const seen = { mouth: new Set<number>(), eyes: new Set<number>() };
      const live = (seconds: number, mouth: number) => { for (let n = 0; n < seconds * 60; n++) { cat.live(1 / 60, { speed: 0, mouth }); seen.mouth.add(cat.face.drawn.value.y); seen.eyes.add(cat.face.drawn.value.x); } };
      live(1, 0);
      expect([...seen.mouth], id).toEqual([0]);
      live(1, 0.15);
      live(1, 0.4);
      live(1, 1);
      expect(seen.mouth.size, id).toBeGreaterThan(3);
      live(0.5, 0);
      expect(cat.face.drawn.value.y, id).toBe(0);
      live(20, 0);
      expect([...seen.eyes].sort(), id).toEqual([0, 1, 2]);
      cat.dispose();
    }
  });

  it('change about twelve times a second, not every frame', () => {
    const cat = new PaintCat('cat-girl');
    let [before, changes] = ['', 0];
    for (let n = 0; n < 120; n++) {
      cat.live(1 / 60, { speed: 1, mouth: 0 });
      const now = cat.object.getObjectByName('thighL')!.quaternion.toArray().join();
      if (now !== before) changes++;
      before = now;
    }
    expect(changes).toBeGreaterThan(20);
    expect(changes).toBeLessThan(27);
    cat.dispose();
  });

  const HELD: Partial<Record<CatPose, CatHold>> = { carry: 'basket', flute: 'flute', sweep: 'broom', fish: 'fish' };
  const held = (cat: PaintCat) => Object.entries(cat.held).filter(([, g]) => g.visible).map(([n]) => n).sort();

  it('do everything there is to do, above the ground, near where they stand, and with the right thing in their hands', () => {
    for (const { id } of CATS) for (const light of [false, true]) {
      const cat = new PaintCat(id, light);
      for (const pose of Object.keys(CAT_POSES) as CatPose[]) for (const since of light ? [1] : [0.3, 0.6, 1.4, 2.3]) {
        const speed = pose === 'walk' ? 1.2 : 0;
        for (let t = 0; t <= since; t += 1 / 30) cat.live(1 / 30, { speed, mouth: 0, pose, since: t, holds: HELD[pose] });
        for (const { at, joint } of corners(cat, 11)) {
          const where = `${id} ${pose} ${since} ${joint} ${at.toArray().map((n) => n.toFixed(2))}`;
          expect(Math.hypot(at.x, at.z), where).toBeLessThan(1.6);
          // Cloth is laid on the ground as it is drawn.
          if (!/hem|low|hips|hat|plait|hair|braid/.test(joint)) expect(at.y, where).toBeGreaterThan(-0.07);
        }
        expect(held(cat), `${id} ${pose}`).toEqual(pose === 'fish' ? ['line', 'rod'] : HELD[pose] ? [HELD[pose]] : []);
        cat.live(0.5, { speed: 0, mouth: 0 });
      }
      cat.dispose();
    }
  });

  it('have their hands on what they hold, not near it', () => {
    for (const { id } of CATS) for (const [pose, holds, hands] of [['carry', 'basket', 'LR'], ['reach', 'basket', 'LR'], ['sweep', 'broom', 'LR'], ['flute', 'flute', 'LR'], ['fish', 'rod', 'LR'], ['walk', 'broom', 'R'], ['walk', 'fish', 'R'], ['stand', 'flute', 'R']] as const) {
      const cat = new PaintCat(id);
      for (let n = 0; n < 50; n++) {
        cat.live(1 / 30, { speed: pose === 'walk' ? 1 : 0, mouth: 0, pose, since: n / 30, holds: holds === 'rod' ? 'fish' : holds });
        if (n < 15) continue;
        const all = corners(cat);
        const thing = cat.held[holds].children[0] as THREE.Mesh;
        const at = thing.geometry.attributes.position;
        const points = Array.from({ length: at.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(at, i).applyMatrix4(thing.matrixWorld));
        for (const hand of hands) {
          const fingers = all.filter((c) => c.joint === `tip${hand}` || c.joint === `grip${hand}`);
          const near = Math.min(...fingers.map((f) => Math.min(...points.map((p) => p.distanceTo(f.at)))));
          // A long thin thing has few corners, so they may be a little way along it.
          expect(near, `${id} ${pose} ${holds} ${hand} ${n}`).toBeLessThan(0.055);
        }
        if (n > 20) break;
      }
      cat.dispose();
    }
  });

  it('sleep with their eyes and their mouth shut whatever is said, and can talk in everything else', () => {
    for (const { id } of CATS) {
      const cat = new PaintCat(id);
      for (const pose of Object.keys(CAT_POSES) as CatPose[]) {
        const mouths = new Set<number>();
        for (let n = 0; n < 60; n++) { cat.live(1 / 30, { speed: 0, mouth: 0.8, pose, since: n / 30 }); if (n > 24) mouths.add(cat.face.drawn.value.y); }
        // 0 is shut, and 1 a little open: the boy snores.
        if (pose === 'nap') { expect(cat.face.drawn.value.x).toBe(2); expect(Math.max(...mouths), id).toBeLessThan(2); } else expect(Math.max(...mouths), `${id} ${pose}`).toBeGreaterThan(1);
      }
      cat.dispose();
    }
  });

  it('go from one move to the next without a jump', () => {
    const cat = new PaintCat('cat-woman');
    const head = () => { cat.object.updateMatrixWorld(true); return cat.object.getObjectByName('head')!.getWorldPosition(new THREE.Vector3()); };
    for (let n = 0; n < 30; n++) cat.live(1 / 30, { speed: 0, mouth: 0, pose: 'stand', since: n / 30 });
    let was = head();
    for (let n = 0; n < 30; n++) {
      cat.live(1 / 30, { speed: 0, mouth: 0, pose: 'ground', since: n / 30 });
      const now = head();
      expect(now.distanceTo(was)).toBeLessThan(0.5);
      was = now;
    }
    expect(was.y).toBeLessThan(0.9);
    cat.dispose();
  });

  it('have a light build for a headset', () => {
    for (const { id } of CATS) {
      const cat = new PaintCat(id, true);
      cat.live(0.1, { speed: 0, mouth: 0, pose: 'carry', since: 0, holds: 'basket' });
      let [calls, triangles] = [0, 0];
      cat.object.traverseVisible((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        calls++;
        triangles += mesh.geometry.index!.count / 3;
        // Nothing may be worked out for one eye only.
        expect(mesh.onBeforeRender).toBe(THREE.Object3D.prototype.onBeforeRender);
      });
      expect(calls, id).toBeLessThanOrEqual(4);
      expect(triangles, id).toBeLessThan(20_000);
      cat.dispose();
    }
  });

  it('share what they are made of, and leave nothing when the last one goes', () => {
    const before = [paintKept(), propsKept(), paper.users];
    const [a, b] = [new PaintCat('cat-man'), new PaintCat('cat-man')];
    const gone: string[] = [];
    const watch = (name: string, x: { addEventListener(type: 'dispose', f: () => void): void }) => x.addEventListener('dispose', () => gone.push(name));
    meshes(b.object).forEach((m, i) => { watch(`shape ${i}`, m.geometry); watch(`paint ${i}`, m.material as THREE.Material); });
    b.held.broom.children.forEach((m, i) => { watch(`held ${i}`, (m as THREE.Mesh).geometry); watch(`its paint ${i}`, (m as THREE.Mesh).material as THREE.Material); });
    for (const k of ['page', 'features', 'paper'] as const) watch(k, b.face[k].value);
    expect(meshes(a.object)[0].geometry).toBe(meshes(b.object)[0].geometry);
    a.dispose();
    a.dispose();
    expect(gone).toEqual([]);
    const scene = new THREE.Scene().add(b.object);
    new CellLight().on(b.object);
    b.dispose();
    expect(gone.sort()).toEqual(['features', 'held 0', 'held 1', 'its paint 0', 'its paint 1', 'page', 'paint 0', 'paint 1', 'paper', 'shape 0', 'shape 1']);
    expect([paintKept(), propsKept(), paper.users, scene.children.length]).toEqual([...before, 0]);
  });

  it('are there for every cat by name only', () => {
    expect(() => makeCat('cat-nobody' as CatId, 'paint')).toThrow();
  });
});
