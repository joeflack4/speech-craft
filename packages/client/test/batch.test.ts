import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Batch } from '../src/batch';

describe('drawing entity parts together', () => {
  it('copies what shows, where it is, and leaves what it cannot draw', () => {
    const scene = new THREE.Scene();
    const batch = new Batch(scene);
    const camera = new THREE.PerspectiveCamera();
    const root = new THREE.Group();
    root.position.set(0, -1, -5);
    const part = (material: THREE.Material, size = 1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(size, 1, 1), material); root.add(m); return m; };
    const body = part(new THREE.MeshLambertMaterial({ color: 0xff0000 }), 3);
    const eye = part(new THREE.MeshBasicMaterial());
    const puff = part(new THREE.MeshBasicMaterial({ transparent: true }));
    scene.add(root);
    batch.add(root);
    const drawn = () => scene.children.filter((o): o is THREE.InstancedMesh => o instanceof THREE.InstancedMesh);
    batch.draw(camera);
    expect(drawn().map((m) => m.count)).toEqual([1, 1]);
    expect([body.layers.mask, eye.layers.mask, puff.layers.mask]).toEqual([2, 2, 1]);
    const at = new THREE.Matrix4();
    drawn()[0].getMatrixAt(0, at);
    expect([at.elements[0], at.elements[12], at.elements[13], at.elements[14]]).toEqual([3, 0, -1, -5]);

    eye.visible = false;
    batch.draw(camera);
    expect(drawn().map((m) => m.count)).toEqual([1, 0]);
    // Behind the camera, then gone.
    root.position.z = 20;
    batch.draw(camera);
    expect(drawn()[0].count).toBe(0);
    root.position.z = -5;
    batch.remove(root);
    batch.draw(camera);
    expect(drawn()[0].count).toBe(0);
  });
  it('makes room as more arrive', () => {
    const scene = new THREE.Scene();
    const batch = new Batch(scene);
    const root = new THREE.Group();
    root.position.z = -5;
    for (let i = 0; i < 200; i++) root.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()));
    batch.add(root);
    batch.draw(new THREE.PerspectiveCamera());
    expect(scene.children.map((m) => (m as THREE.InstancedMesh).count)).toEqual([200]);
  });
});
