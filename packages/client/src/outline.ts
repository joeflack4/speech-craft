/** The yellow lines round the block being looked at, following its real shape. */
import * as THREE from 'three';
import { blockBoxes, fenceJoins, type Vec3, type World } from '@speech-craft/shared';

export class Outline {
  private lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffe28a }));
  private shape = '';

  constructor(scene: THREE.Scene) {
    this.lines.visible = false;
    this.lines.frustumCulled = false;
    scene.add(this.lines);
  }

  show(world: World, block: Vec3 | undefined): void {
    this.lines.visible = !!block;
    if (!block) return;
    const id = world.getBlock(...block);
    const joins = fenceJoins((x, y, z) => world.getBlock(x, y, z), id, ...block);
    this.lines.position.set(...block);
    if (this.shape === `${id},${joins}`) return;
    this.shape = `${id},${joins}`;
    const points: number[] = [];
    for (const [x0, y0, z0, x1, y1, z1] of blockBoxes(id, joins)) {
      const box = new THREE.BoxGeometry(x1 - x0 + 0.005, y1 - y0 + 0.005, z1 - z0 + 0.005).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      const edges = new THREE.EdgesGeometry(box);
      points.push(...edges.getAttribute('position').array);
      box.dispose();
      edges.dispose();
    }
    this.lines.geometry.dispose();
    this.lines.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  }
}
