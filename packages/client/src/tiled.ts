/**
 * The shader's half of greedy.ts. A joined face has `-(tile + 1)` in its u. Its v is 1 if its blocks are each shaded a
 * little differently, plus twice which corner of a cube this is (x + 2y + 4z). The picture and that shade are worked out
 * from where on the face a pixel is.
 */
import type * as THREE from 'three';
import { ATLAS_COLS, INSET } from './mesher';

/** Where a long face meets the corner of a short one, a pixel could slip between. Joined faces overlap by this much. */
const GROW = `
if (uv.x < 0.0) {
  float corner = floor(uv.y / 2.0);
  vec3 out3 = mod(floor(corner / vec3(1.0, 2.0, 4.0)), 2.0) * 2.0 - 1.0;
  // More of a block further off, where it is less of a pixel.
  float depth = max(0.0, -(modelViewMatrix * vec4(position, 1.0)).z);
  transformed += out3 * (1.0 - abs(normal)) * (0.001 + depth * 0.0001);
  // The corner is done with: left in, it would be blended across the face.
  vMapUv.y = mod(uv.y, 2.0);
}
`;

/** `hash(5, x, y, z)` from shared/noise.ts. */
const HASH = `
float blockHash(vec3 cell) {
  uvec3 c = uvec3(ivec3(cell));
  uint h = 5u ^ 0x9e3779b9u;
  h = (h ^ c.x) * 0x85ebca6bu;
  h = (h ^ (h >> 13) ^ c.y) * 0xc2b2ae35u;
  h = (h ^ (h >> 16) ^ c.z) * 0x27d4eb2fu;
  h ^= h >> 15;
  return float(h) / 4294967296.0;
}
`;

const MAP = `
  vec2 pictureAt = vMapUv;
  if (vMapUv.x < 0.0) {
    float tile = floor(0.5 - vMapUv.x) - 1.0;
    vec2 within = abs(vFacing.y) > 0.5 ? vPlace.xz : abs(vFacing.x) > 0.5 ? vPlace.zy : vPlace.xy;
    within = ${INSET} + fract(within) * ${1 - 2 * INSET};
    pictureAt = vec2((mod(tile, ${ATLAS_COLS}.0) + within.x) / ${ATLAS_COLS}.0, 1.0 - (floor(tile / ${ATLAS_COLS}.0) + 1.0 - within.y) / ${ATLAS_COLS}.0);
    if (vMapUv.y > 0.5) diffuseColor.rgb *= 0.94 + blockHash(floor(vPlace - vFacing * 0.5)) * 0.1;
  }
  diffuseColor *= texture2D(map, pictureAt);
`;

/** Adds joined faces to a chunk material, after whatever else it does. */
export function tiled<M extends THREE.Material>(material: M): M {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    const varyings = 'varying vec3 vPlace;\nvarying vec3 vFacing;\n';
    shader.vertexShader = varyings + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>${GROW}vPlace = transformed;\nvFacing = normal;`);
    shader.fragmentShader = varyings + HASH + shader.fragmentShader.replace('#include <map_fragment>', MAP);
  };
  material.customProgramCacheKey = () => `tiled ${key}`;
  return material;
}
