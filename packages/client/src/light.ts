/**
 * Light on screen. The levels (shared/src/light.ts) are baked into each mesh, or looked up for a thing that moves, and
 * the shader puts them together: sky light dims what the sun and sky show, and block light adds a warm glow of its own.
 * The time of day is all in the scene's lights, so night and day need no new meshes.
 */
import * as THREE from 'three';

/** How much of a block's colour shows where there is no light at all. */
const darkest = { value: 0.03 };
/** The player's brightness setting, 0 to 1. */
export function setBrightness(brightness: number): void { darkest.value = 0.012 + 0.2 * brightness * brightness; }

const SHADER = `
  float skyLevel = CELL.x * 15.0;
  float lampLevel = CELL.y * 15.0;
  float skyShare = pow(0.82, 15.0 - skyLevel) * min(skyLevel, 1.0);
  float lampShare = pow(0.84, max(14.0 - lampLevel, 0.0)) * min(lampLevel, 1.0);
  vec3 base = max((outgoingLight - totalEmissiveRadiance) * skyShare, diffuseColor.rgb * darkest);
  // Lamps fill in what the sky leaves dark, so by day they change next to nothing.
  outgoingLight = base + max(diffuseColor.rgb - base, 0.0) * vec3(0.85, 0.7, 0.5) * lampShare * FACE + totalEmissiveRadiance;
`;

/** A mesh has its faces shaded already. Things that move are shaded here, so that lamp light doesn't flatten them. */
const UPRIGHT = '(0.8 + 0.2 * dot(normal, normalize(viewMatrix[1].xyz)))';

/** Makes a lit material take the light of cells: from the mesh's `cellLight`, or the one level given. `moves` shades it here. */
export function litByCells<M extends THREE.Material>(material: M, level?: { value: THREE.Vector2 }, moves = !!level): M {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.darkest = darkest;
    let head = 'uniform float darkest;\n';
    if (level) {
      shader.uniforms.cellLevel = level;
      head += 'uniform vec2 cellLevel;\n';
    } else {
      head += 'varying vec2 vCellLight;\n';
      shader.vertexShader = `attribute vec2 cellLight;\nvarying vec2 vCellLight;\n${shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvCellLight = cellLight;')}`;
    }
    shader.fragmentShader = head + shader.fragmentShader.replace('#include <opaque_fragment>', `${SHADER.replace('FACE', moves ? UPRIGHT : '1.0').replaceAll('CELL', level ? 'cellLevel' : 'vCellLight')}\n#include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => (level ? 'cell-level' : 'cell-mesh');
  return material;
}

/** Sky and block light at a place, 0 to 15, as the meshes show it. Chunks sets this once it is there. */
let sample: (x: number, y: number, z: number) => readonly [number, number] = () => [15, 0];
export function setLightSampler(from: typeof sample): void { sample = from; }
export const lightLevel = (x: number, y: number, z: number): readonly [number, number] => sample(x, y, z);

/** The light on one thing that moves. */
export class CellLight {
  readonly level = { value: new THREE.Vector2(-1, -1) };

  /** Follows the light where it is now, over a moment so that it doesn't jump. */
  at(x: number, y: number, z: number, dt: number): void {
    const [sky, lamp] = sample(Math.floor(x), Math.floor(y), Math.floor(z));
    const now = this.level.value;
    const k = now.x < 0 ? 1 : 1 - Math.exp(-10 * dt);
    now.x += (sky / 15 - now.x) * k;
    now.y += (lamp / 15 - now.y) * k;
  }

  /** Puts this light on everything under `root` that is shaded. Materials that others share are copied first. */
  on(root: THREE.Object3D): void {
    const own = (material: THREE.Material) => {
      if (!(material instanceof THREE.MeshLambertMaterial) || material.userData.cell === this.level) return material;
      const mine = material.userData.shared || material.userData.cell ? material.clone() : material;
      mine.userData = { cell: this.level };
      return litByCells(mine, this.level);
    };
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.material) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(own) : own(mesh.material);
    });
  }
}
