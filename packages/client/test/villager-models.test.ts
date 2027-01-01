import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CAST, CAST_STYLES, STARTER, type CastId } from '@speech-craft/shared';
import { Person, shapesKept } from '../src/person';
import { ALL_BONES, makeShape } from '../src/person-shape';
import { chibi } from '../src/villager-chibi';
import { makeVillager } from '../src/villager-models';
import { Talker, geometryOf } from '../src/villager-rig';

const meshes = (o: THREE.Object3D): THREE.SkinnedMesh[] => { const all: THREE.SkinnedMesh[] = []; o.traverse((m) => { if ((m as THREE.Mesh).isMesh && m.visible) all.push(m as THREE.SkinnedMesh); }); return all; };
/** Where every corner is now, with the face and the bones as they are. */
function corners(mesh: THREE.SkinnedMesh): THREE.Vector3[] {
  mesh.parent!.updateMatrixWorld(true);
  return Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) => mesh.getVertexPosition(i, new THREE.Vector3()));
}
/** The top of the bare head, so that hair doesn't count as height. */
function crown(id: CastId): number {
  const g = geometryOf(chibi(id));
  const [p, b] = [g.attributes.position, g.attributes.skinIndex];
  // The skull is drawn first: 27 rows of 36.
  let top = 0;
  for (let i = 0; i < 27 * 36; i++) { expect(b.getX(i)).toBe(ALL_BONES.indexOf('head')); top = Math.max(top, p.getY(i)); }
  return top;
}

describe('the villagers of the cast', () => {
  it('stand as tall as their age: children clearly shorter, elders a little', () => {
    const tall = Object.fromEntries(CAST.map((c) => [c.id, crown(c.id)])) as Record<CastId, number>;
    const of = (age: string) => CAST.filter((c) => c.age === age).map((c) => tall[c.id]);
    expect(Math.max(...of('child'))).toBeLessThan(Math.min(...of('elder')) * 0.9);
    expect(Math.max(...of('elder'))).toBeLessThan(Math.min(...of('adult')) * 0.96);
    // A grown villager is about as tall as a player.
    for (const n of of('adult')) expect(Math.abs(n - 1.655)).toBeLessThan(0.08);
  });

  it('are whole, with their feet on the ground, and not too much to draw', () => {
    for (const { id } of CAST) {
      const g = geometryOf(chibi(id));
      for (const a of [...Object.values(g.attributes), ...g.morphAttributes.position!]) expect(Array.from(a.array).every(Number.isFinite), id).toBe(true);
      let low = 9;
      for (let i = 0; i < g.attributes.position.count; i++) if (g.attributes.skinIndex.getX(i) !== ALL_BONES.indexOf('prop')) low = Math.min(low, g.attributes.position.getY(i));
      expect(low, id).toBeGreaterThan(-0.01);
      expect(low, id).toBeLessThan(0.02);
      expect(g.index!.count / 3, id).toBeLessThan(30_000);
    }
  });

  it('are one mesh each, in every style, and tell how tall they are', async () => {
    for (const style of CAST_STYLES) for (const { id } of CAST) {
      const v = await makeVillager(id, style);
      expect(meshes(v.object).length).toBe(1);
      expect(v.height).toBeGreaterThan(1.1);
      expect(v.height).toBeLessThan(2);
      v.dispose();
    }
  });

  it('open their mouths as they speak, and shut them again', () => {
    for (const { id } of CAST) {
      const t = new Talker(`test-${id}`, chibi(id));
      const face = () => [...t.mesh.morphTargetInfluences!];
      // The morphs alone, with no bone in the way.
      const gap = () => { const delta = t.mesh.geometry.morphAttributes.position!; return Math.max(...Array.from({ length: delta[0].count }, (_, i) => Math.abs([0, 1].reduce((n, k) => n + face()[k] * delta[k].getY(i), 0)))); };
      t.live(0.02, { speed: 0, mouth: 0 });
      expect(gap(), id).toBe(0);
      const before = corners(t.mesh);
      for (let n = 0; n < 20; n++) t.live(0.02, { speed: 0, mouth: 0.5 });
      const half = gap();
      for (let n = 0; n < 20; n++) t.live(0.02, { speed: 0, mouth: 1 });
      expect(half, id).toBeGreaterThan(0.01);
      expect(gap(), id).toBeGreaterThan(half);
      expect(corners(t.mesh).some((p, i) => p.distanceTo(before[i]) > 0.02), id).toBe(true);
      for (let n = 0; n < 60; n++) t.live(0.02, { speed: 0, mouth: 0 });
      expect(gap(), id).toBe(0);
      t.dispose();
    }
  });

  it('blink now and then, and keep their eyes open in between', () => {
    const t = new Talker('test-blink', chibi('girl'));
    let [shut, open] = [0, 0];
    for (let n = 0; n < 1000; n++) { t.live(0.02, { speed: 0, mouth: 0 }); if (t.mesh.morphTargetInfluences![3] > 0.95) shut++; else if (!t.mesh.morphTargetInfluences![3]) open++; }
    expect(shut).toBeGreaterThan(3);
    expect(open).toBeGreaterThan(900);
    t.dispose();
  });

  it('share a shape, and leave nothing when the last one goes', async () => {
    const before = shapesKept();
    const [a, b] = [await makeVillager('man', 'chibi'), await makeVillager('man', 'chibi')];
    expect(shapesKept()).toBe(before + 1);
    const { geometry } = meshes(a.object)[0];
    expect(meshes(b.object)[0].geometry).toBe(geometry);
    let gone = 0;
    geometry.addEventListener('dispose', () => gone++);
    a.dispose();
    a.dispose();
    expect([shapesKept(), gone]).toEqual([before + 1, 0]);
    const scene = new THREE.Scene().add(b.object);
    b.dispose();
    expect([shapesKept(), gone, scene.children.length]).toEqual([before, 1, 0]);
  });
});

describe('a player', () => {
  it('is drawn as before there were villagers of every age', () => {
    const sum = (list: number[]) => list.reduce((n, v, i) => n + v * ((i % 7) + 1), 0);
    const measure = (look: typeof STARTER, worn: string[] = []) => { const { shape: s } = makeShape(look, worn); return [s.count, s.index.length, ...[s.pos, s.normal, s.colour].map((l) => Math.round(sum(l) * 100) / 100)]; };
    expect([measure(STARTER), measure({ ...STARTER, eyes: 2, hair: 9, outfit: 3, glasses: 1, body: 1 }), measure({ ...STARTER, eyes: 4, hair: 12, hat: 3, outfit: 8, body: 2 }, ['iron_chest'])]).toEqual([[7863, 39972, 28728.27, 895.62, 27787.91], [9001, 46350, 37454.99, -2833.82, 28881.92], [13545, 69276, 58443.87, -1888.28, 40651.1]]);
    const p = new Person(STARTER);
    expect([p.head.position.y, p.hands[1].position.x, p.hands[1].position.y]).toEqual([1.27, 0.262, 0.522]);
    expect(p.root.getObjectByName('prop')).toBeUndefined();
    p.dispose();
  });
});
