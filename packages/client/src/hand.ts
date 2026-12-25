/** Your own hand, in the colours others see you in, and a block held as a little cube with its own pictures. */
import * as THREE from 'three';
import { atlasCanvas } from './item-icons';
import { ATLAS_COLS, tileFor } from './mesher';
import type { Look } from '@speech-craft/shared';
import { coloursOf, sleeveOf } from './person-shape';

let atlas: THREE.Texture | undefined;
let material: THREE.MeshLambertMaterial | undefined;
const cubes = new Map<number, THREE.BufferGeometry>();

/** A cube of one block, showing the same pictures as in the world. */
export function blockCube(block: number): THREE.Mesh {
  if (!material) {
    atlas = new THREE.CanvasTexture(atlasCanvas());
    atlas.magFilter = atlas.minFilter = THREE.NearestFilter;
    atlas.generateMipmaps = false;
    atlas.colorSpace = THREE.SRGBColorSpace;
    material = new THREE.MeshLambertMaterial({ map: atlas, alphaTest: 0.15, userData: { shared: true } });
  }
  let geometry = cubes.get(block);
  if (!geometry) {
    geometry = new THREE.BoxGeometry(0.6, 0.6, 0.6);
    const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
    // A box's sides in order: east, west, top, bottom, south, north.
    [0, 0, 1, -1, 0, 0].forEach((ny, face) => {
      const tile = tileFor(block, ny);
      for (let i = face * 4; i < face * 4 + 4; i++) {
        uv.setXY(i, ((tile % ATLAS_COLS) + 0.02 + uv.getX(i) * 0.96) / ATLAS_COLS, 1 - (Math.floor(tile / ATLAS_COLS) + 0.98 - uv.getY(i) * 0.96) / ATLAS_COLS);
      }
    });
    geometry.userData.shared = true;
    cubes.set(block, geometry);
  }
  return new THREE.Mesh(geometry, material);
}

/** A round sleeve coming up from the corner of the screen, and a small hand at its end. The palm is at the origin. */
export function makeHand(look: Look): THREE.Group {
  const { skin } = coloursOf(look);
  const { sleeve: cloth, cuff: edge } = sleeveOf(look);
  const own = new THREE.Group();
  const part = (geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color }));
    mesh.position.set(x, y, z);
    own.add(mesh);
    return mesh;
  };
  const sleeve = part(new THREE.CapsuleGeometry(0.019, 0.17, 4, 12), cloth, 0.062, -0.067, 0.047);
  sleeve.rotation.set(-0.6, 0, 0.7);
  const cuff = part(new THREE.CylinderGeometry(0.022, 0.022, 0.014, 12), edge, 0.018, -0.02, 0.014);
  cuff.rotation.copy(sleeve.rotation);
  part(new THREE.SphereGeometry(0.022, 14, 10), skin, 0, 0, 0);
  part(new THREE.SphereGeometry(0.01, 10, 8), skin, -0.019, 0.009, -0.006);
  return own;
}
