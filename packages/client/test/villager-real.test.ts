import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import { CAST } from '@speech-craft/shared';
import { makeReal, REAL_BONES, REAL_MORPHS } from '../src/villager-real';

const folder = new URL('../villagers-dev/', import.meta.url);
/** Reads a file from the disk. There is nothing here to read pictures with, so those stay empty: this stands in for the loader's own. */
function load(url: string): Promise<GLTF> {
  const loader = new GLTFLoader().register(() => ({ name: 'EXT_texture_webp', loadTexture: async () => new THREE.Texture() }));
  const file = readFileSync(new URL(url.replace('/villagers-dev/', ''), folder));
  return loader.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer, '');
}
const meshes = (root: THREE.Object3D) => { const all: THREE.SkinnedMesh[] = []; root.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) all.push(o as THREE.SkinnedMesh); }); return all; };
/** The box round a mesh as it is posed now. */
function box(mesh: THREE.SkinnedMesh): THREE.Box3 {
  mesh.updateWorldMatrix(true, false);
  const out = new THREE.Box3();
  const at = new THREE.Vector3();
  for (let i = 0; i < mesh.geometry.attributes.position.count; i++) out.expandByPoint(mesh.getVertexPosition(i, at).applyMatrix4(mesh.matrixWorld));
  return out;
}

describe('the realistic villagers', () => {
  it.each(CAST.map((c) => [c.id, c] as const))('%s loads, has what the code moves, and stands as tall as the cast says', async (id, member) => {
    const person = await makeReal(id, load);
    expect(person.height).toBe(member.height);
    for (const bone of REAL_BONES) expect((person.object.getObjectByName(bone) as THREE.Bone | undefined)?.isBone, bone).toBe(true);
    const all = meshes(person.object);
    const skin = all.find((m) => m.name === 'skin')!;
    expect(Object.keys(skin.morphTargetDictionary!)).toEqual([...REAL_MORPHS]);

    person.object.updateMatrixWorld(true);
    const whole = new THREE.Box3();
    for (const m of all) whole.union(box(m));
    // From the soles to the crown of the head; hair may stand over that.
    expect(Math.abs(box(skin).max.y - member.height)).toBeLessThan(0.03);
    expect(Math.abs(whole.min.y)).toBeLessThan(0.03);
    expect(whole.max.y - member.height).toBeLessThan(0.1);

    // Speaking opens the mouth, and walking moves the legs.
    for (let i = 0; i < 40; i++) person.live(0.016, { speed: 0, mouth: 1 });
    expect(skin.morphTargetInfluences![REAL_MORPHS.indexOf('jaw')]).toBeGreaterThan(0.2);
    let most = 0;
    for (let i = 0; i < 90; i++) { person.live(0.016, { speed: 1.2, mouth: 0 }); most = Math.max(most, Math.abs(person.object.getObjectByName('thighL')!.rotation.x)); }
    expect(most).toBeGreaterThan(0.1);
    expect(skin.morphTargetInfluences![REAL_MORPHS.indexOf('jaw')]).toBeLessThan(0.05);
    person.dispose();
  });

  it('has nobody under the clothes: skin is only at the head, the hands and a neckline', async () => {
    for (const { id } of CAST) {
      const person = await makeReal(id, load);
      const skin = meshes(person.object).find((m) => m.name === 'skin')!;
      const names = skin.skeleton.bones.map((b) => b.name);
      const { skinIndex, skinWeight } = skin.geometry.attributes;
      for (let i = 0; i < skinIndex.count; i++) {
        let most = 0;
        for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, most)) most = k;
        const bone = names[skinIndex.getComponent(i, most)];
        expect(bone, `${id}, point ${i}`).not.toMatch(/hips|waist|thigh|shin|foot/);
      }
      person.dispose();
    }
  });

  it('two of one person share their shapes, and the files stay out of what is built', async () => {
    const [a, b] = await Promise.all([makeReal('boy', load), makeReal('boy', load)]);
    expect(meshes(a.object)[0].geometry).toBe(meshes(b.object)[0].geometry);
    expect(meshes(a.object)[0].skeleton).not.toBe(meshes(b.object)[0].skeleton);
    a.dispose();
    b.dispose();
    expect(existsSync(new URL('../public/villagers-dev', import.meta.url))).toBe(false);
  });
});
