import { existsSync, readFileSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import { CATS } from '@speech-craft/shared';
import { LIFE_BONES, LIFE_MORPHS, makeLife } from '../src/cats/life';
import { LOOKS } from '../src/cats/life-look';

const folder = new URL('../villagers-dev/', import.meta.url);
/** Reads a file from the disk, without its pictures: there is nothing here to read those with. */
function load(url: string): Promise<GLTF> {
  const loader = new GLTFLoader().register(() => ({ name: 'EXT_texture_webp', loadTexture: async () => new THREE.Texture() }));
  const file = readFileSync(new URL(url.replace('/villagers-dev/', ''), folder));
  return loader.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer, '');
}
const meshes = (root: THREE.Object3D) => { const all: THREE.SkinnedMesh[] = []; root.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) all.push(o as THREE.SkinnedMesh); }); return all; };
/** The box round a mesh as it is posed now. */
function box(mesh: THREE.SkinnedMesh): THREE.Box3 {
  const out = new THREE.Box3();
  const at = new THREE.Vector3();
  for (let i = 0; i < mesh.geometry.attributes.position.count; i++) out.expandByPoint(mesh.getVertexPosition(i, at).applyMatrix4(mesh.matrixWorld));
  return out;
}
/** The bone that moves each point of a mesh most. */
function owners(mesh: THREE.SkinnedMesh): string[] {
  const { skinIndex, skinWeight } = mesh.geometry.attributes;
  return Array.from({ length: skinIndex.count }, (_, i) => {
    let most = 0;
    for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, most)) most = k;
    return mesh.skeleton.bones[skinIndex.getComponent(i, most)].name;
  });
}

describe('the lifelike cat people', () => {
  it.each(CATS.map((c) => [c.id, c] as const))('%s loads, has what the code moves, and is as tall and as light as agreed', async (id, member) => {
    const cat = await makeLife(id, load);
    expect(cat.height).toBe(member.height);
    for (const bone of LIFE_BONES) expect((cat.object.getObjectByName(bone) as THREE.Bone | undefined)?.isBone, bone).toBe(true);
    const all = meshes(cat.object);
    for (const m of all) expect(Object.keys(LOOKS), m.name).toContain((m.material as THREE.Material).name);
    const skin = all.find((m) => m.name === 'skin')!;
    expect(Object.keys(skin.morphTargetDictionary!)).toEqual([...LIFE_MORPHS]);

    cat.object.updateMatrixWorld(true);
    const whole = new THREE.Box3();
    for (const m of all) whole.union(box(m));
    // From the soles to the crown of the head; hair and ears stand over that.
    expect(Math.abs(box(skin).max.y - member.height)).toBeLessThan(0.03);
    expect(Math.abs(whole.min.y)).toBeLessThan(0.03);

    expect(statSync(new URL(`life-${id}.glb`, folder)).size).toBeLessThan(4e6);
    expect(all.reduce((n, m) => n + m.geometry.index!.count / 3, 0)).toBeLessThan(50_000);

    // Speaking opens the mouth, walking moves the legs, and the tail is never quite still.
    const tail = cat.object.getObjectByName('tail6')!;
    const was = tail.rotation.y;
    for (let i = 0; i < 40; i++) cat.live(0.016, { speed: 0, mouth: 1 });
    expect(skin.morphTargetInfluences![LIFE_MORPHS.indexOf('jaw')]).toBeGreaterThan(0.2);
    expect(tail.rotation.y).not.toBe(was);
    let most = 0;
    for (let i = 0; i < 90; i++) { cat.live(0.016, { speed: 1.2, mouth: 0 }); most = Math.max(most, Math.abs(cat.object.getObjectByName('thighL')!.rotation.x)); }
    expect(most).toBeGreaterThan(0.1);
    cat.dispose();
  });

  it('are dressed: skin is only at the head, the hands, the forearms and a neckline, and cloth covers the rest', async () => {
    for (const { id } of CATS) {
      const cat = await makeLife(id, load);
      const all = meshes(cat.object);
      for (const name of owners(all.find((m) => m.name === 'skin')!)) expect(name, id).not.toMatch(/hips|waist|belly|groin|thigh|knee|shin|foot|toes/);
      const cloth = new Set(all.filter((m) => ['wool', 'linen', 'knit', 'waxed', 'leather'].includes((m.material as THREE.Material).name)).flatMap(owners));
      for (const bone of ['hips', 'waist', 'belly', 'chest', 'thighL', 'thighR', 'shinL', 'shinR']) expect([...cloth], id).toContain(bone);
      cat.dispose();
    }
  });

  it('turn their ears to one of them who speaks', async () => {
    const [a, b] = [await makeLife('cat-man', load), await makeLife('cat-woman', load)];
    // To her left, as she faces -z.
    a.object.position.set(-3, 0, 0);
    for (let i = 0; i < 12; i++) { a.live(0.016, { speed: 0, mouth: 1 }); b.live(0.016, { speed: 0, mouth: 0 }); }
    expect(b.object.getObjectByName('earL')!.rotation.y).toBeGreaterThan(0.3);
    a.dispose();
    b.dispose();
  });

  it('share their shapes, and the last to leave takes them along', async () => {
    const [a, b] = await Promise.all([makeLife('cat-boy', load), makeLife('cat-boy', load)]);
    const all = meshes(a.object);
    expect(all[0].geometry).toBe(meshes(b.object)[0].geometry);
    expect(all[0].skeleton).not.toBe(meshes(b.object)[0].skeleton);
    const left = new Set<unknown>();
    for (const m of all) for (const thing of [m.geometry, m.material as THREE.Material]) { left.add(thing); (thing as THREE.EventDispatcher<{ dispose: object }>).addEventListener('dispose', () => left.delete(thing)); }
    const every = left.size;
    a.dispose();
    await new Promise((r) => setTimeout(r));
    expect(left.size).toBe(every);
    b.dispose();
    await new Promise((r) => setTimeout(r));
    expect(left.size).toBe(0);
    expect(existsSync(new URL('../public/villagers-dev', import.meta.url))).toBe(false);
  });
});
