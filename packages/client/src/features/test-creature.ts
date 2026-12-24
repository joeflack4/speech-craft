/** Throwaway: a round ball of fluff with two feet, and the Developer buttons that make one. */
import * as THREE from 'three';
import { TEST_CREATURE } from '@speech-craft/shared';
import { registerDeveloperSection, registerEntityModel } from '../hooks';
import { buttonControl, rowOf, settingControls } from '../menu';

registerEntityModel(TEST_CREATURE, () => {
  const object = new THREE.Group();
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.38, 1), new THREE.MeshLambertMaterial({ color: 0x7ad0c4, flatShading: true }));
  body.position.y = 0.5;
  const ink = () => new THREE.MeshBasicMaterial({ color: 0x1f2544 });
  const brows: THREE.Mesh[] = [];
  const feet: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), ink());
    eye.position.set(side * 0.13, 0.55, -0.34);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.03), ink());
    brow.position.set(side * 0.14, 0.66, -0.34);
    brow.rotation.z = side * 0.5;
    brows.push(brow);
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), new THREE.MeshLambertMaterial({ color: 0xf2a65a }));
    foot.position.set(side * 0.16, 0.09, 0);
    feet.push(foot);
    object.add(eye, brow, foot);
  }
  object.add(body);
  return {
    object,
    update(entity, _dt, { speed, time }) {
      const swing = Math.sin(time * 12) * Math.min(1, speed / 2);
      feet[0].position.z = swing * 0.16;
      feet[1].position.z = -swing * 0.16;
      body.scale.y = 1 + Math.sin(time * 3) * 0.03;
      for (const brow of brows) brow.visible = entity.state.angry === true;
    },
  };
});

registerDeveloperSection({
  id: 'test-creature', title: 'Test creature', order: 90,
  render(root, game) {
    root.append(
      rowOf(buttonControl('Spawn test creature', () => game.tell('test-creature:spawn')), buttonControl('Remove them all', () => game.tell('test-creature:clear'))),
      ...settingControls(game, 'test-creature'),
    );
  },
});
