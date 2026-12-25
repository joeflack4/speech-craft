/** What the chunk shaders add to the atlas picture, on top of tiled.ts. */
import type * as THREE from 'three';
import { ATLAS_COLS, INSET } from './mesher';

/**
 * A pixel on the rim of a face can be worked out for a point outside it, in the neighbouring picture. All corners of a
 * single face are in one tile, so the vertex shader says which, and the pixel is kept inside it. Joined faces can't stray.
 */
const KEEP = `
  if (vTile.x >= 0.0) pictureAt = clamp(pictureAt, (vTile + ${INSET}) / ${ATLAS_COLS}.0, (vTile + ${1 - INSET}) / ${ATLAS_COLS}.0);
  diffuseColor *= texture2D(map, pictureAt);
`;

export function surface<M extends THREE.Material>(material: M): M {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    const head = 'flat varying vec2 vTile;\n';
    shader.vertexShader = head + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvTile = floor(uv * ${ATLAS_COLS}.0);`);
    // Materials that tiled.ts hasn't been at have no pictureAt yet.
    if (shader.fragmentShader.includes('#include <map_fragment>')) shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `  vec2 pictureAt = vMapUv;\n  diffuseColor *= texture2D(map, pictureAt);\n`);
    shader.fragmentShader = head + shader.fragmentShader.replace('  diffuseColor *= texture2D(map, pictureAt);\n', KEEP);
  };
  material.customProgramCacheKey = () => `surface ${key}`;
  return material;
}
