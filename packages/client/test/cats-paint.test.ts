import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CATS, type CatId } from '@speech-craft/shared';
import { makeCat } from '../src/cats';
import { PaintCat, POSES, paintKept } from '../src/cats/paint';
import { JOINTS } from '../src/cats/paint-body';
import { paper } from '../src/cats/paint-material';
import { CellLight } from '../src/light';

const meshes = (o: THREE.Object3D): THREE.SkinnedMesh[] => { const all: THREE.SkinnedMesh[] = []; o.traverse((m) => { if ((m as THREE.SkinnedMesh).isSkinnedMesh) all.push(m as THREE.SkinnedMesh); }); return all; };
/** Where every corner is as they stand now, with the joint it follows most. */
function corners(cat: PaintCat): { at: THREE.Vector3; joint: string }[] {
  cat.object.updateMatrixWorld(true);
  const [mesh] = meshes(cat.object);
  mesh.skeleton.update();
  return Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) => ({ at: mesh.getVertexPosition(i, new THREE.Vector3()), joint: JOINTS[mesh.geometry.attributes.skinIndex.getX(i)] }));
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

  it('can sit, hold, lean and lie in their clothes', () => {
    for (const { id } of CATS) {
      const cat = new PaintCat(id);
      for (const [name, pose] of Object.entries(POSES)) {
        cat.pose = pose;
        cat.live(0.1, { speed: 0, mouth: 0 });
        for (const { at } of corners(cat)) expect(at.length(), `${id}, ${name}`).toBeLessThan(2.2);
      }
      cat.dispose();
    }
  });

  it('share what they are made of, and leave nothing when the last one goes', () => {
    const before = [paintKept(), paper.users];
    const [a, b] = [new PaintCat('cat-man'), new PaintCat('cat-man')];
    const gone: string[] = [];
    const watch = (name: string, x: { addEventListener(type: 'dispose', f: () => void): void }) => x.addEventListener('dispose', () => gone.push(name));
    meshes(b.object).forEach((m, i) => { watch(`shape ${i}`, m.geometry); watch(`paint ${i}`, m.material as THREE.Material); });
    for (const k of ['page', 'features', 'paper'] as const) watch(k, b.face[k].value);
    expect(meshes(a.object)[0].geometry).toBe(meshes(b.object)[0].geometry);
    a.dispose();
    a.dispose();
    expect(gone).toEqual([]);
    const scene = new THREE.Scene().add(b.object);
    new CellLight().on(b.object);
    b.dispose();
    expect(gone.sort()).toEqual(['features', 'page', 'paint 0', 'paint 1', 'paper', 'shape 0', 'shape 1']);
    expect([paintKept(), paper.users, scene.children.length]).toEqual([...before, 0]);
  });

  it('are there for every cat by name only', () => {
    expect(() => makeCat('cat-nobody' as CatId, 'paint')).toThrow();
  });
});
