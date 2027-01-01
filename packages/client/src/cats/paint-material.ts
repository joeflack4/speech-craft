/**
 * Paint on paper, and the pencil line round it. The colour is thought of as pigment: more of it makes a deeper, fuller
 * colour and less lets the paper through, so washes, pooled edges and grain are all one number. Shadow is a violet glaze
 * in two flat steps, with warm light bleeding along its edge. The land's own light (sky.ts, light.ts) then falls on all.
 */
import * as THREE from 'three';

/** Grain (red) and slow clouds (green, blue) that join up at the edges. */
function makePaper(): THREE.DataTexture {
  const n = 256;
  const data = new Uint8Array(n * n * 4);
  let s = 11;
  const any = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const cells = (size: number) => {
    const grid = Array.from({ length: size * size }, any);
    return (x: number, y: number) => {
      const [fx, fy] = [(x / n) * size, (y / n) * size];
      const [i, j] = [Math.floor(fx), Math.floor(fy)];
      const ease = (k: number) => k * k * (3 - 2 * k);
      const [u, v] = [ease(fx - i), ease(fy - j)];
      const at = (a: number, b: number) => grid[(b % size) * size + (a % size)];
      return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
    };
  };
  const layers = [[[128, 0.5], [64, 0.35], [200, 0.15]], [[4, 0.5], [9, 0.3], [21, 0.2]], [[5, 0.45], [11, 0.3], [32, 0.25]]].map((l) => l.map(([size, much]) => [cells(size), much] as const));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    layers.forEach((l, k) => { data[(y * n + x) * 4 + k] = 255 * l.reduce((m, [f, much]) => m + f(x, y) * much, 0); });
    data[(y * n + x) * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** What one figure's face shows now, and its pictures. */
export interface FaceNow {
  page: { value: THREE.Texture };
  features: { value: THREE.Texture };
  paper: { value: THREE.Texture };
  /** Which drawing of the eyes (0 open, 1 half, 2 shut) and of the mouth, and how far the brows are up. */
  drawn: { value: THREE.Vector3 };
  /** Where the eyes look, and how big an eye is beside its iris. */
  gaze: { value: THREE.Vector4 };
  /** Cloth that would go under the ground lies flat on it, when this is above 0: how high it then is; below it,
   * how high the ground is, and how far ahead it ends: a seat does. */
  ground: { value: THREE.Vector3 };
  /** Where the chin is, and how tall the head is. */
  head: { value: THREE.Vector4 };
  /** Where the features are, in heads: eye out and up, brow up, mouth up. */
  places: { value: THREE.Vector4 };
  /** Half the size of an eye and of a mouth, in heads. */
  sizes: { value: THREE.Vector4 };
}

const VARYINGS = `
varying vec2 vPage; varying vec3 vSoft; varying vec4 vPaint; varying vec3 vRest; varying vec3 vOnPaper;`;

const FACE = `
uniform sampler2D features; uniform vec3 drawn; uniform vec4 gaze; uniform vec4 head, places, sizes;
vec4 cell(vec2 p, float i) {
  if (max(abs(p.x), abs(p.y)) > 0.97) return vec4(0.0);
  return texture2D(features, (vec2(mod(i, 4.0), floor(i / 4.0)) + 0.5 + p * 0.5) / 4.0);
}
vec3 over(vec3 c, vec4 on) { return c * (1.0 - on.a) + on.rgb; }
vec3 featured(vec3 c) {
  vec3 h = (vRest - head.xyz) / head.w;
  if (h.z > 0.02) return c;
  // Round the head a little, so that an eye seen from the side isn't drawn out.
  vec2 at = vec2(-asin(clamp(h.x / 0.62, -1.0, 1.0)) * 0.62, h.y);
  float side = at.x < 0.0 ? -1.0 : 1.0;
  vec2 eye = vec2((at.x * side - places.x) / sizes.x, -(at.y - places.y) / sizes.y);
  float shape = drawn.x;
  vec4 white = cell(eye, shape);
  vec4 iris = cell(vec2(eye.x * side, eye.y) * gaze.zw - gaze.xy, 3.0);
  c = over(c, white);
  c = over(c, iris * white.a * step(shape, 1.5));
  c = over(c, cell(eye, 4.0 + shape));
  c = over(c, cell(vec2(eye.x, -(at.y - places.z - drawn.z * 0.03) / sizes.y), 7.0));
  c = over(c, cell(vec2(at.x / sizes.z, -(at.y - places.w) / sizes.w), 8.0 + drawn.y));
  return over(c, cell(vec2(at.x / sizes.z, -(at.y - places.w - 0.105) / sizes.w), 14.0));
}`;

const PIGMENT = `
  vec3 grain = texture2D(paper, vOnPaper.xy * 2.6).rgb;
  vec3 cloudy = texture2D(paper, vRest.xy * 1.1 + vRest.z * 0.63).rgb;
  float tooth = grain.r - 0.5;
  vec3 pigment = texture2D(page, vPage).rgb;
  if (vPaint.w > 0.5) pigment = featured(pigment);
  float across = abs(dot(normalize(vNormal), normalize(vViewPosition)));
  float rim = smoothstep(0.52, 0.12, across + (cloudy.g - 0.5) * 0.3);
  float skinny = step(0.25, vPaint.z) * step(vPaint.z, 0.75);
  float much = 1.0 + (cloudy.g - 0.5) * mix(1.25, 0.4, skinny) + tooth * mix(0.42 - 0.2 * step(0.75, vPaint.z), 0.2, skinny) + rim * mix(0.22, 0.2, skinny);
  // Where there is little paint the paper shows.
  pigment = pow(max(pigment, vec3(0.004)), vec3(max(much, 0.35)));
  diffuseColor.rgb = pigment;`;

const LIGHT = `
  vec3 here = normalize(vSoft) * (gl_FrontFacing ? 1.0 : -1.0);
  float sunMuch = dot(sunAll, vec3(0.33));
  vec3 sunny = sunMuch > 0.001 ? normalize(sunAt) : normalize(viewMatrix[1].xyz * 0.8 + vec3(-0.3, 0.1, 0.5));
  float facing = dot(here, sunny) + vPaint.x + (cloudy.b - 0.5) * 0.22 + tooth * 0.06;
  if (!gl_FrontFacing) facing = -0.3;
  float dark = 1.0 - smoothstep(0.02, 0.1, facing);
  float deep = 1.0 - smoothstep(-0.62, -0.5, facing);
  float bleed = smoothstep(-0.16, 0.03, facing) * (1.0 - smoothstep(0.05, 0.2, facing));
  float strong = mix(0.55, 1.0, smoothstep(0.0, 1.2, sunMuch));
  vec3 glaze = mix(vec3(1.0), mix(vec3(0.66, 0.56, 0.79), vec3(0.79, 0.57, 0.68), skinny), dark * strong);
  glaze *= mix(vec3(1.0), vec3(0.78, 0.76, 0.9), deep * strong);
  glaze *= mix(vec3(1.0), vec3(1.04, 0.91, 0.86), bleed * strong * (0.8 - 0.3 * skinny));
  // A wash dries darkest along its own edge.
  glaze *= 1.0 - 0.13 * strong * smoothstep(0.045, 0.0, abs(facing - 0.045));
  // Hair catches the light in one pale band round the head.
  float hairy = step(0.95, vPaint.z);
  float up = dot(here, normalize(viewMatrix[1].xyz)) + (cloudy.b - 0.5) * 0.2;
  // Each stroke of it as long as its own brush had paint for.
  vec3 stroke = texture2D(paper, vec2(vPage.x * 2.3, vPage.y * 0.1)).rgb;
  float reach = max(0.0, stroke.g - 0.36) * 0.75;
  float band = hairy * smoothstep(0.6 - reach, 0.63 - reach, up) * (1.0 - smoothstep(0.6 + reach * 0.5, 0.63 + reach * 0.5, up)) * step(0.02, reach) * (1.0 - dark);
  vec3 wash = reflectedLight.indirectDiffuse + pigment * RECIPROCAL_PI * sunAll * 0.95;
  // The same colour with more water in it.
  vec3 thin = pow(pigment, vec3(0.5));
  vec3 pale = (reflectedLight.indirectDiffuse / max(pigment, 0.01) + RECIPROCAL_PI * sunAll) * mix(thin, vec3(1.0, 0.95, 0.88), 0.3);
  wash = mix(wash, pale, band * 0.42);
  // The side towards the sun is painted thinnest, and not quite up to the line; on the other side the paint gathers there.
  float edge = smoothstep(0.42, 0.18, across);
  wash = mix(wash, pale, smoothstep(0.55, 0.95, facing) * 0.13 + edge * (1.0 - dark) * 0.3);
  glaze *= 1.0 - 0.18 * edge * dark;
  reflectedLight.indirectDiffuse = wash * glaze * 1.1;
  reflectedLight.directDiffuse = vec3(0.0);`;

const LINE = `
  vec4 colour = texture2D(page, vPage, 3.0);
  vec3 pigment = pow(colour.rgb, vec3(1.35)) * 0.3 + vec3(0.03, 0.012, 0.02);
  // The pencil is fainter where the paper is low.
  float tooth = texture2D(paper, vOnPaper.xy * 2.0).r;
  pigment = mix(pigment, colour.rgb, smoothstep(0.6, 0.25, tooth) * 0.55 * vOnPaper.z);
  diffuseColor.rgb = pigment;`;

type Compile = THREE.Material['onBeforeCompile'];
/**
 * Three's simple material, answering light as paint does. The light of cells (light.ts) is put on by setting
 * `onBeforeCompile`, so here that adds to what is there already.
 */
export class Paint extends THREE.MeshLambertMaterial {
  private now?: FaceNow;
  private line = false;
  /** `steady`: the paper's grain lies on the figure itself, for two eyes at once. Else it holds still as they turn. */
  constructor(now?: FaceNow, line = false, private steady = false) {
    super();
    this.now = now;
    this.line = line;
    this.side = line ? THREE.BackSide : THREE.DoubleSide;
    let more: Compile | undefined;
    let key = () => '';
    Object.defineProperty(this, 'onBeforeCompile', {
      get: (): Compile => (shader, renderer) => {
        this.fill(shader);
        more?.call(this, shader, renderer);
      },
      set: (f: Compile) => { more = f; },
    });
    Object.defineProperty(this, 'customProgramCacheKey', { get: () => () => `paint-${this.line}-${this.steady}-${key()}`, set: (f) => { key = f; } });
  }

  private fill(shader: Parameters<Compile>[0]): void {
    Object.assign(shader.uniforms, this.now);
    shader.vertexShader = `attribute vec3 soft; attribute vec4 paint; uniform vec3 ground; ${VARYINGS}\n${shader.vertexShader
      .replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>
        #ifdef USE_SKINNING
          vSoft = normalMatrix * mat3(skinMatrix) * soft;
        #else
          vSoft = normalMatrix * soft;
        #endif
        vPage = uv; vPaint = paint; vRest = position;`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
        float over = transformed.y - ground.y;
        if (ground.x > 0.0 && over < ground.x && transformed.z > ground.z) transformed.y = ground.y + ground.x * exp(over / ground.x - 1.0);`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        ${this.line ? `
        // As thick on the screen from near as from a few steps away, then thinner, so that nobody far off is all line.
        float wide = min(0.0034 * -mvPosition.z / projectionMatrix[1][1], 0.0062) * paint.y * (1.0 + 0.55 * sin(position.x * 41.0 + position.y * 57.0 + position.z * 33.0) * sin(position.y * 23.0 + 2.0));
        // (Three turns the normals of a shape that is seen from behind.)
        mvPosition.xyz -= normalize(transformedNormal) * wide;
        // Not quite where the paint is, as when a page is drawn and coloured by hand.
        mvPosition.xy += wide * 0.45 * vec2(sin(position.y * 13.0 + 1.0), cos(position.y * 11.0 + position.x * 9.0));
        gl_Position = projectionMatrix * mvPosition;` : ''}
        vec4 middle = modelViewMatrix * vec4(0.0, 0.9, 0.0, 1.0);
        // The sheet goes with the figure and doesn't turn, so its grain holds still.
        vOnPaper = vec3(${this.steady ? 'position.xy + position.z * vec2(0.7, 0.4)' : 'mvPosition.xy / mvPosition.z * middle.z - middle.xy'}, 1.0 - smoothstep(1.5, 4.0, -middle.z / projectionMatrix[1][1]));`)
      // The sun's shadows of the land fall on them, but not their own: those are painted. So it looks a step towards the sun.
      .replace('#include <shadowmap_vertex>', `
        #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
          worldPosition.xyz -= 1.2 * normalize(vec3(directionalShadowMatrix[0][0][2], directionalShadowMatrix[0][1][2], directionalShadowMatrix[0][2][2]));
        #endif
        #include <shadowmap_vertex>`)}`;
    shader.fragmentShader = `uniform sampler2D page, paper;${VARYINGS}\n${this.line ? '' : FACE}\nvec3 sunAll = vec3(0.0), sunAt = vec3(0.0);\n${shader.fragmentShader
      .replace('#include <map_fragment>', this.line ? LINE : PIGMENT)
      // Light from all round is the same all over.
      .replace('#include <normal_fragment_maps>', 'normal = normalize(viewMatrix[1].xyz * 0.55 + vec3(0.0, 0.0, 0.8));')
      .replace('#include <lights_lambert_pars_fragment>', THREE.ShaderChunk.lights_lambert_pars_fragment.replace(/float dotNL[\s\S]*?BRDF_Lambert\( material.diffuseColor \);/, 'sunAll += directLight.color; sunAt += directLight.direction * dot(directLight.color, vec3(1.0));'))
      .replace('#include <aomap_fragment>', this.line ? 'reflectedLight.directDiffuse = pigment * RECIPROCAL_PI * sunAll;' : LIGHT)}`;
  }

  override copy(from: THREE.MeshLambertMaterial): this {
    super.copy(from);
    if (from instanceof Paint) { this.now = from.now; this.line = from.line; this.steady = from.steady; }
    return this;
  }
}

/** One sheet of paper for everybody, kept while anybody is there. */
let sheet: THREE.DataTexture | undefined;
let users = 0;
export const paper = {
  take(): THREE.Texture { users++; return (sheet ??= makePaper()); },
  giveBack(): void { if (--users) return; sheet?.dispose(); sheet = undefined; },
  get users(): number { return users; },
};
