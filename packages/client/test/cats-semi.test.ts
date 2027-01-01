import { readFileSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, it, vi } from 'vitest';
import { CATS } from '@speech-craft/shared';
import { makeSemi, SEMI_BONES } from '../src/cats/semi';
import { REAL_BONES, REAL_MORPHS } from '../src/villager-real';

const folder = new URL('../villagers-dev/', import.meta.url);
/** Reads a file from the disk, with empty pictures: there is nothing here to read those with. */
function load(url: string): Promise<GLTF> {
  const loader = new GLTFLoader().register(() => ({ name: 'EXT_texture_webp', loadTexture: async () => new THREE.Texture() }));
  const file = readFileSync(new URL(url.replace('/villagers-dev/', ''), folder));
  return loader.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer, '');
}
const meshes = (root: THREE.Object3D) => { const all: THREE.SkinnedMesh[] = []; root.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) all.push(o as THREE.SkinnedMesh); }); return all; };
function box(mesh: THREE.SkinnedMesh): THREE.Box3 {
  mesh.updateWorldMatrix(true, false);
  const out = new THREE.Box3();
  const at = new THREE.Vector3();
  for (let i = 0; i < mesh.geometry.attributes.position.count; i++) out.expandByPoint(mesh.getVertexPosition(i, at).applyMatrix4(mesh.matrixWorld));
  return out;
}
const SKIRTED = new Set(['cat-woman', 'cat-girl', 'cat-man']);

describe('the cat people, semi', () => {
  it.each(CATS.map((c) => [c.id, c] as const))('%s loads, has what the code moves, is small enough, and stands as tall as the list says', async (id, member) => {
    const cat = await makeSemi(id, load);
    expect(cat.height).toBe(member.height);
    const skirt = SKIRTED.has(id) ? Array.from({ length: 8 }, (_, i) => [`skirt${i}`, `hem${i}`]).flat() : [];
    for (const bone of [...REAL_BONES, ...SEMI_BONES, ...skirt]) expect((cat.object.getObjectByName(bone) as THREE.Bone | undefined)?.isBone, bone).toBe(true);
    const all = meshes(cat.object);
    const skin = all.find((m) => m.name === 'skin')!;
    expect(Object.keys(skin.morphTargetDictionary!)).toEqual([...REAL_MORPHS]);
    expect(all.reduce((n, m) => n + m.geometry.index!.count / 3, 0)).toBeLessThan(45500);
    expect(statSync(new URL(`semi-${id}.glb`, folder)).size).toBeLessThan(4.1e6);

    cat.object.updateMatrixWorld(true);
    const whole = new THREE.Box3();
    for (const m of all) whole.union(box(m));
    // To the crown of the head: hair and ears stand over that.
    expect(Math.abs(box(skin).max.y - member.height)).toBeLessThan(0.03);
    expect(Math.abs(whole.min.y)).toBeLessThan(0.03);
    expect(whole.max.y - member.height).toBeLessThan(0.3);

    for (let i = 0; i < 40; i++) cat.live(0.016, { speed: 0, mouth: 1 });
    expect(skin.morphTargetInfluences![REAL_MORPHS.indexOf('jaw')]).toBeGreaterThan(0.2);
    const tip = cat.object.getObjectByName('tail5')!;
    const from = tip.rotation.clone();
    let most = 0;
    for (let i = 0; i < 90; i++) { cat.live(0.016, { speed: 1.2, mouth: 0 }); most = Math.max(most, Math.abs(cat.object.getObjectByName('thighL')!.rotation.x)); }
    expect(most).toBeGreaterThan(0.1);
    expect(tip.rotation.equals(from)).toBe(false);
    cat.dispose();
  });

  it.each(CATS.map((c) => c.id))('%s has a light version with the same bones, for a headset', async (id) => {
    const [cat, light] = [await makeSemi(id, load), await makeSemi(id, load, true)];
    const names = (o: THREE.Object3D) => { const all: string[] = []; o.traverse((b) => { if ((b as THREE.Bone).isBone) all.push(b.name); }); return all; };
    expect(names(light.object)).toEqual(names(cat.object));
    const all = meshes(light.object);
    expect(all.length).toBeLessThanOrEqual(6);
    expect(all.reduce((n, m) => n + m.geometry.index!.count / 3, 0)).toBeLessThan(30000);
    expect(Math.abs(box(all.find((m) => m.name === 'skin')!).max.y - cat.height)).toBeLessThan(0.03);
    light.live(0.016, { speed: 1, mouth: 1 });
    cat.dispose();
    light.dispose();
  });

  it('is dressed: there is skin only at the head, the hands, a neckline and a lower arm', async () => {
    for (const { id } of CATS) {
      const cat = await makeSemi(id, load);
      const skin = meshes(cat.object).find((m) => m.name === 'skin')!;
      const names = skin.skeleton.bones.map((b) => b.name);
      const { skinIndex, skinWeight } = skin.geometry.attributes;
      for (let i = 0; i < skinIndex.count; i++) {
        let most = 0;
        for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, most)) most = k;
        expect(names[skinIndex.getComponent(i, most)], `${id}, point ${i}`).not.toMatch(/hips|waist|thigh|shin|foot|skirt|hem/);
      }
      cat.dispose();
    }
  });

  it('a skirt goes with the legs when its wearer sits', async () => {
    const cat = await makeSemi('cat-woman', load);
    const bone = (n: string) => cat.object.getObjectByName(n)!;
    for (const s of ['L', 'R']) { bone(`thigh${s}`).rotation.x = 1.5; bone(`shin${s}`).rotation.x = -1.5; }
    cat.follow();
    expect(bone('skirt0').rotation.x).toBeGreaterThan(1.3);
    expect(bone('hem0').rotation.x).toBeLessThan(-1);
    cat.dispose();
  });

  it('the last to leave lets go of everything they shared', async () => {
    const [a, b] = await Promise.all([makeSemi('cat-boy', load), makeSemi('cat-boy', load)]);
    const mesh = meshes(a.object)[0];
    expect(mesh.geometry).toBe(meshes(b.object)[0].geometry);
    const gone = vi.fn();
    mesh.geometry.addEventListener('dispose', gone);
    (mesh.material as THREE.MeshLambertMaterial).addEventListener('dispose', gone);
    (mesh.material as THREE.MeshLambertMaterial).map!.addEventListener('dispose', gone);
    a.dispose();
    a.dispose();
    await Promise.resolve();
    expect(gone).not.toHaveBeenCalled();
    b.dispose();
    await new Promise((done) => setTimeout(done));
    expect(gone).toHaveBeenCalledTimes(3);
  });
});
