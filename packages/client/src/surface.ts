/**
 * What the chunk shaders add to the atlas picture, on top of tiled.ts: pictures that stay in their own tile, and above
 * Low, turned and mirrored variants by place, on High rustling leaves, swaying plants and moving water. All of it is worked out
 * from the time and the place, so no chunk is made again.
 */
import type * as THREE from 'three';
import { B } from '@speech-craft/shared';
import { drift, sway, type Level } from './look';
import { ATLAS_COLS, INSET, TILE_GRASS_TOP } from './mesher';

export type Surface = 'solid' | 'water' | 'cutout' | 'other';

/** Speckled all over, so any way up will do. */
const TURN = [TILE_GRASS_TOP, B.dirt, B.stone, B.sand, B.leaves];
/** These have a top and a bottom, but no left and right. */
const MIRROR = [B.grass, B.willow_leaves, B.jungle_leaves, B.amber_leaves, B.gold_leaves];
const LEAVES = [B.leaves, B.willow_leaves, B.jungle_leaves, B.amber_leaves, B.gold_leaves, B.pine_needles];

const among = (tiles: number[]) => tiles.map((t) => `tile == ${t}`).join(' || ');
/** Which tile a face shows is the same all over it, so what may be done with it is settled once, at its corners. */
const SORT = `
#ifdef FANCY
{
  int tile = uv.x < 0.0 ? int(0.5 - uv.x) - 1 : int(floor(uv.x * ${ATLAS_COLS}.0)) + (${ATLAS_COLS - 1} - int(floor(uv.y * ${ATLAS_COLS}.0))) * ${ATLAS_COLS};
  bool turn = ${among(TURN)};
  vWay = vec3(turn ? 1.0 : 0.0, turn || ${among(MIRROR)} ? 1.0 : 0.0, turn ? 1.0 : 0.0);
  vMore = vec2(${among(LEAVES)} ? 1.0 : 0.0, tile == ${B.planks} ? 1.0 : 0.0);
}
#endif
`;

/** A wave from -1 to 1 that costs next to nothing, once round as `p` goes up by 1. */
const WAVE = 'float wave(float p) { float t = abs(fract(p) * 2.0 - 1.0); return t * t * (6.0 - 4.0 * t) - 1.0; }\n';

/** A pixel on the rim of a face can be worked out for a point outside it, in the neighbouring picture. */
const KEEP = `if (vTile.x >= 0.0) pictureAt = clamp(pictureAt, (vTile + ${INSET}) / ${ATLAS_COLS}.0, (vTile + ${1 - INSET}) / ${ATLAS_COLS}.0);\n`;

/** Takes `pictureAt` apart into its tile and the place within it, and puts it together again. */
const APART = `vec2 spot = pictureAt * ${ATLAS_COLS}.0;
  vec2 of = floor(spot);
  vec2 within = spot - of;
`;
const TOGETHER = `pictureAt = (of + clamp(within, ${INSET}, ${1 - INSET})) / ${ATLAS_COLS}.0;\n`;

// Cheap on purpose: a weak computer pays for every line here at every pixel.
const SOLID = `
#ifdef FANCY
{
  ${APART}
  // Leaves can't move without gaps between joined faces, so their picture stirs instead. Only on High: every pixel pays.
#ifdef RUSTLE
  within.x = fract(within.x + vMore.x * sway * 0.055 * wave(drift * 0.24 + vPlace.x * 0.21 + vPlace.z * 0.14 + floor(vPlace.y * 3.0) * 0.27));
#endif
  ivec3 cell = ivec3(floor(vPlace - vFacing * 0.5));
  int h = cell.x * 73856093 ^ cell.y * 19349663 ^ cell.z * 83492791;
  vec3 pick = vec3((ivec3(h >> 13) >> ivec3(0, 1, 2)) & 1);
  // Boards keep their seams, and differ a little in tone.
  diffuseColor.rgb *= 1.0 + vMore.y * (pick.x * 0.1 - 0.05);
  within = mix(within, within.yx, pick.x * vWay.x);
  within = mix(within, 1.0 - within, pick.yz * vWay.yz);
  ${TOGETHER}
}
#endif
`;

const WATER = `
#ifdef FANCY
{
  ${APART}
  float top = abs(vFacing.y);
  // Standing water stirs. Running water goes its way: its ripples lie across it, so that is up or down the picture.
  float runs = abs(vRun.x);
  within = fract(within + top * (1.0 - runs) * vec2(drift * 0.045 + 0.07 * wave(vPlace.z * 0.3 + drift * 0.17), 0.08 * wave(vPlace.x * 0.22 + drift * 0.13)));
  within.y = fract(within.y - top * vRun.x * drift * 0.5 + (1.0 - top) * vRun.y * drift * 0.9);
  // Broad soft crests that wander over the water.
  float crest = wave(vPlace.x * 0.13 + vPlace.z * 0.07 + drift * 0.14) * wave(vPlace.z * 0.17 - vPlace.x * 0.05 - drift * 0.1);
  diffuseColor.rgb += vec3(0.05, 0.08, 0.09) * (top * max(0.0, crest * 1.5 - 0.5));
  // The mesher shades water by how deep it is: shallows are clear and green, deeps dark and thick.
  float deep = clamp((1.0 - vColor.r) * 2.0, 0.0, 1.0);
  diffuseColor.rgb *= mix(vec3(1.0, 1.35, 1.12), vec3(0.85, 0.85, 1.0), deep);
  diffuseColor.a *= mix(1.0, mix(0.72, 1.28, deep), top);
  ${TOGETHER}
}
#endif
`;

/**
 * Which way the water runs, from the mesher's `flow`: along the ground in x and z, and down (y below 0) where it falls.
 * Where there is none, the attribute reads as 0, which is standing water. One way for each face, or the picture would
 * stretch further and further as time went on.
 */
const RUN = `
#ifdef FANCY
{
  float along = abs(flow.x) > abs(flow.z) ? flow.x : flow.z;
  vRun = vec2(sign(along), flow.y < -0.25 ? 1.0 : 0.0);
}
#endif
`;

/** The mesher marks the top corners of a plant with a long normal. */
const BEND = `
#ifdef FANCY
if (normal.y > 1.5) {
  float phase = drift * 1.7 + position.x * 0.8 + position.z * 1.1;
  transformed.x += sway * 0.07 * sin(phase);
  transformed.z += sway * 0.05 * sin(phase * 0.8 + 1.3);
}
#endif
`;

export function surface<M extends THREE.Material>(material: M, kind: Surface = 'other'): M {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, { drift, sway });
    const head = 'flat varying vec2 vTile;\nflat varying vec3 vWay;\nflat varying vec2 vMore;\nuniform float drift;\nuniform float sway;\n';
    let vertex = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvTile = floor(uv * ${ATLAS_COLS}.0);${kind === 'solid' ? SORT : ''}`);
    if (kind === 'cutout') vertex = vertex.replace('#include <begin_vertex>', `#include <begin_vertex>${BEND}`);
    if (kind === 'water') vertex = `attribute vec3 flow;\nflat varying vec2 vRun;\n${vertex.replace('#include <begin_vertex>', `#include <begin_vertex>${RUN}`)}`;
    shader.vertexShader = head + vertex;
    // Materials that tiled.ts hasn't been at have no pictureAt yet.
    const fragment = shader.fragmentShader.replace('#include <map_fragment>', 'vec2 pictureAt = vMapUv;\n  diffuseColor *= texture2D(map, pictureAt);');
    const added = KEEP + (kind === 'solid' ? SOLID : kind === 'water' ? WATER : '');
    shader.fragmentShader = head + (kind === 'water' ? 'flat varying vec2 vRun;\n' : '') + WAVE + fragment.replace('diffuseColor *= texture2D(map, pictureAt);', `${added}diffuseColor *= texture2D(map, pictureAt);`);
  };
  material.customProgramCacheKey = () => `surface ${kind} ${key}`;
  return material;
}

/** Puts the extras in or takes them out. On Low there are none, so it draws as quickly as without them. */
export function dress(materials: THREE.Material[], level: Level): void {
  const wanted = level === 'low' ? {} : level === 'high' ? { FANCY: 1, RUSTLE: 1 } : { FANCY: 1 };
  for (const material of materials) {
    const { FANCY, RUSTLE, ...others } = material.defines ?? {};
    if (!!FANCY === 'FANCY' in wanted && !!RUSTLE === 'RUSTLE' in wanted) continue;
    material.defines = { ...others, ...wanted };
    material.needsUpdate = true;
  }
}
