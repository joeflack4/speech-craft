/**
 * How the lifelike cat people answer the light: skin, fur in thin layers, strands of hair, and cloth whose weave is drawn
 * close up. The files bring a picture for colour and folds; what is finer than that is made here.
 */
import * as THREE from 'three';

/** How each surface answers the light. `n`, `l` and `v`: the normal, the light and the eye. `grained` is how much of the fine grain is seen from here. */
const SURFACES = {
  /** Light goes a little way into skin, red furthest. Two shines: one faint and wide, one of the thin oil on nose and lids. */
  skin: `vec3 wrap = vec3(0.42, 0.17, 0.1);
    vec3 lit = clamp((nl + wrap) / ((1.0 + wrap) * (1.0 + wrap * 0.5)), 0.0, 1.0);
    shine = (pow(nh, 12.0) * 0.05 + pow(nh, 44.0) * 0.05) * (0.5 + fresnel * 2.0);`,
  hair: `float th = dot(strand, normalize(directLight.direction + geometryViewDir));
    float along = sqrt(max(1.0 - th * th, 0.0));
    float th2 = dot(normalize(strand + geometryNormal * 0.22), normalize(directLight.direction + geometryViewDir));
    vec3 lit = vec3(clamp((nl + 0.35) / 1.35, 0.0, 1.0)) * (0.82 + 0.75 * pow(along, 22.0) + 0.5 * pow(sqrt(max(1.0 - th2 * th2, 0.0)), 70.0));
    shine = pow(along, 90.0) * 0.022;`,
  fur: `float th = dot(strand, normalize(directLight.direction + geometryViewDir));
    vec3 lit = vec3(clamp((nl + 0.4) / 1.4, 0.0, 1.0)) * (0.9 + 0.45 * pow(sqrt(max(1.0 - th * th, 0.0)), 14.0));
    shine = 0.0;`,
  wool: `vec3 lit = vec3(clamp((nl + 0.08) / 1.08, 0.0, 1.0));
    shine = 0.0;`,
  cloth: `vec3 lit = vec3(clamp(nl, 0.0, 1.0));
    shine = pow(nh, 8.0) * 0.008;`,
  waxed: `vec3 lit = vec3(clamp(nl, 0.0, 1.0));
    shine = pow(nh, 14.0) * 0.035 + pow(nh, 60.0) * 0.03;`,
  leather: `vec3 lit = vec3(clamp(nl, 0.0, 1.0));
    shine = pow(nh, 16.0) * 0.05 + pow(nh, 70.0) * 0.05;`,
  metal: `vec3 lit = vec3(clamp(nl, 0.0, 1.0)) * (0.45 + 2.2 * pow(nh, 30.0));
    shine = pow(nh, 160.0) * 0.5;`,
  wet: `vec3 lit = vec3(clamp((nl + 0.25) / 1.25, 0.0, 1.0));
    shine = pow(nh, 60.0) * 0.2;`,
  eyes: `vec3 lit = vec3(clamp((nl + 0.4) / 1.4, 0.0, 1.0));
    shine = pow(nh, 700.0) * 3.0;`,
} as const;
type Surface = keyof typeof SURFACES;

/** Heights of a cloth's own threads at a place in decimetres: what the picture is too coarse for. */
const WEAVES = {
  none: '',
  /** Ribs on the slant. */
  wool: 'float weave(vec2 p) { p *= 34.0; float a = sin((p.x + p.y) * 6.2832) * 0.5 + 0.5; return a * 0.7 + 0.3 * sin(p.x * 23.0) * sin(p.y * 19.0); }',
  linen: 'float weave(vec2 p) { p *= 42.0; vec2 f = fract(p) - 0.5; float over = mod(floor(p.x) + floor(p.y), 2.0); return over > 0.5 ? 1.0 - 2.4 * f.y * f.y : 0.75 - 2.4 * f.x * f.x; }',
  knit: 'float weave(vec2 p) { p *= vec2(13.0, 17.0); float u = fract(p.x); float lean = abs(u - 0.5) * 2.0; float s = fract(p.y + lean * 0.7); return sqrt(max(1.0 - pow(2.0 * s - 1.0, 2.0), 0.0)) * sqrt(max(1.0 - pow(abs(lean - 0.5) * 2.0, 4.0), 0.0)); }',
  leather: 'float weave(vec2 p) { p *= 26.0; return 0.5 + 0.25 * sin(p.x * 3.1 + 2.0 * sin(p.y * 1.9)) * sin(p.y * 3.7 + 2.0 * sin(p.x * 2.3)) + 0.2 * sin(p.x * 7.3 + p.y * 5.1 + 3.0 * sin(p.y * 4.1)); }',
  rope: 'float weave(vec2 p) { return 0.5 + 0.5 * sin((p.x * 6.2832 + p.y * 22.0)); }',
} as const;
type Weave = keyof typeof WEAVES;

interface Look { surface: Surface; weave?: Weave; deep?: number; bright?: number; cards?: number; soft?: boolean; glow?: number }
export const LOOKS: Record<string, Look> = {
  skin: { surface: 'skin' }, ear: { surface: 'skin' }, eyes: { surface: 'eyes', bright: 1.0 },
  lashes: { surface: 'cloth', soft: true }, brows: { surface: 'cloth', soft: true }, hair: { surface: 'hair', cards: 0.36 }, plait: { surface: 'hair' }, fur: { surface: 'fur' },
  teeth: { surface: 'wet', bright: 1.5 }, tongue: { surface: 'wet', bright: 0.85 }, shoes: { surface: 'leather' },
  wool: { surface: 'wool', weave: 'wool', deep: 0.5 }, linen: { surface: 'cloth', weave: 'linen', deep: 0.35 }, knit: { surface: 'wool', weave: 'knit', deep: 1.1 }, waxed: { surface: 'waxed', weave: 'linen', deep: 0.12 },
  leather: { surface: 'leather', weave: 'leather', deep: 0.25 }, rope: { surface: 'cloth', weave: 'rope', deep: 0.8 }, cord: { surface: 'cloth' }, metal: { surface: 'metal' }, horn: { surface: 'wet', glow: 0.55 },
};

/** How many layers of fur are drawn from near by. */
export const LAYERS = 11;

/** Where hairs stand on a patch of skin, and how long each is beside the longest: one picture for everybody's fur. */
let hairs: THREE.DataTexture | undefined;
function strands(): THREE.DataTexture {
  if (hairs) return hairs;
  const size = 256;
  const rough = new Float32Array(size * size);
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 5200; i++) {
    const [cx, cy, tall] = [random() * size, random() * size, 0.35 + 0.65 * random()];
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) {
      const px = Math.floor(cx) + x, py = Math.floor(cy) + y;
      const d = Math.hypot(px + 0.5 - cx, py + 0.5 - cy);
      const at = ((py + size) % size) * size + ((px + size) % size);
      rough[at] = Math.max(rough[at], tall * Math.max(0, 1 - d / 1.9));
    }
  }
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < rough.length; i++) data.set([rough[i] * 255, random() * 255, 0, 255], i * 4);
  hairs = new THREE.DataTexture(data, size, size);
  hairs.wrapS = hairs.wrapT = THREE.RepeatWrapping;
  hairs.minFilter = THREE.LinearMipmapLinearFilter;
  hairs.magFilter = THREE.LinearFilter;
  hairs.generateMipmaps = true;
  hairs.anisotropy = 4;
  hairs.needsUpdate = true;
  return hairs;
}

/**
 * The game's simple material with a better answer to light. The light of cells (light.ts) is put on by setting
 * `onBeforeCompile`, so here that adds to what is there already. The fourth vertex colour is how open a place is to the sky.
 */
export class Life extends THREE.MeshLambertMaterial {
  look: Look = { surface: 'cloth' };
  /** For fur: how bright a hair is at its foot, beside its tip. */
  root = 0.55;
  constructor() {
    super();
    let more: THREE.Material['onBeforeCompile'] | undefined;
    let key = () => '';
    Object.defineProperty(this, 'onBeforeCompile', {
      get: () => (shader: Parameters<THREE.Material['onBeforeCompile']>[0], renderer: THREE.WebGLRenderer) => {
        this.write(shader);
        more?.call(this, shader, renderer);
      },
      set: (f) => { more = f; },
    });
    Object.defineProperty(this, 'customProgramCacheKey', { get: () => () => `life-${this.name}-${this.root}-${key()}`, set: (f) => { key = f; } });
  }

  private write(shader: Parameters<THREE.Material['onBeforeCompile']>[0]): void {
    const { surface, weave = 'none', deep = 0, cards, soft, glow = 0 } = this.look;
    const fur = surface === 'fur';
    const strand = fur || surface === 'hair';
    const woven = weave !== 'none';
    shader.vertexShader = `${strand ? 'attribute vec4 _comb;\nvarying vec3 vStrand;\n' : ''}${fur || woven ? 'attribute vec2 grain;\nvarying vec2 vGrain;\n' : ''}${fur ? 'varying vec3 vFur;\n' : strand ? 'varying float vAlong;\n' : ''}${shader.vertexShader}`
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${fur || woven ? 'vGrain = grain;' : ''}
        ${strand && !fur ? 'vAlong = _comb.w;' : ''}
        ${fur ? `float layer = float(gl_InstanceID) / ${(LAYERS - 1).toFixed(1)};
          float far = max(_comb.w, 0.0) * 0.02;
          // A hair stands up out of the skin and then lies over, the way it is combed.
          transformed += normal * far * (0.12 + 0.62 * layer) * step(0.5 / ${LAYERS}.0, layer) + _comb.xyz * far * layer * layer * 0.85;
          vFur = vec3(layer, _comb.w, uv.x);` : ''}`)
      .replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>
        ${strand ? 'vec3 combed = _comb.xyz;\n#ifdef USE_SKINNING\ncombed = (skinMatrix * vec4(combed, 0.0)).xyz;\n#endif\nvStrand = normalize(normalMatrix * combed);' : ''}`);
    if (fur) shader.uniforms.strands = { value: strands() };
    shader.fragmentShader = `${strand ? 'varying vec3 vStrand;\nvec3 strand;\n' : ''}${fur || woven ? 'varying vec2 vGrain;\n' : ''}${fur ? 'varying vec3 vFur;\nuniform sampler2D strands;\n' : strand ? 'varying float vAlong;\n' : ''}${WEAVES[weave]}\nfloat grained;\n${shader.fragmentShader}`
      .replace('#include <color_fragment>', `diffuseColor.rgb *= vColor.rgb;
        ${strand ? 'strand = normalize(vStrand);' : ''}
        ${surface === 'hair' && strand ? 'diffuseColor.rgb *= 1.9;' : ''}
        ${fur ? `vec4 hair = texture2D(strands, vGrain * 1.12);
          bool solid = vFur.z > 1.0;
          float much = clamp(vFur.y * 7.0, 0.0, 1.0);
          if (vFur.x < 0.01 ? !solid : hair.r < mix(1.0, 0.1 + 0.78 * vFur.x, solid ? 1.0 : much)) discard;
          // Dark between the hairs, and no two hairs alike.
          diffuseColor.rgb *= mix(${this.root.toFixed(3)}, 1.1, smoothstep(0.0, 0.85, vFur.x)) * (0.8 + 0.4 * hair.g);` : ''}`)
      // A card of hair brings the normals of the head it lies on, so its two sides are lit alike.
      .replace('#include <normal_fragment_begin>', cards || soft ? THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0') : '#include <normal_fragment_begin>')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        ${woven ? `{
          // Threads, as far away as they can be told apart.
          vec2 dx = dFdx(vGrain), dy = dFdy(vGrain);
          float wide = max(length(dx), length(dy));
          grained = 1.0 - smoothstep(0.0035, 0.009, wide);
          float here = weave(vGrain);
          if (grained > 0.0) {
            vec2 rise = vec2(weave(vGrain + vec2(0.004, 0.0)), weave(vGrain + vec2(0.0, 0.004))) - here;
            vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
            float turned = dx.x * dy.y - dx.y * dy.x;
            vec3 tu = normalize((px * dy.y - py * dx.y) * sign(turned) + 1e-9), tv = normalize((py * dx.x - px * dy.x) * sign(turned) + 1e-9);
            normal = normalize(normal - (tu * rise.x + tv * rise.y) * ${deep.toFixed(2)} * grained);
            diffuseColor.rgb *= 1.0 + (here - 0.6) * ${(0.28 * deep + 0.08).toFixed(3)} * grained;
          }
        }` : ''}`)
      .replace('#include <lights_lambert_pars_fragment>', THREE.ShaderChunk.lights_lambert_pars_fragment.replace(/float dotNL[\s\S]*?BRDF_Lambert\( material.diffuseColor \);/, `
        float nl = dot(geometryNormal, directLight.direction);
        float nh = max(dot(geometryNormal, normalize(directLight.direction + geometryViewDir)), 0.0);
        float fresnel = pow(1.0 - max(dot(geometryNormal, geometryViewDir), 0.0), 4.0);
        float shine;
        ${SURFACES[surface]}
        float open = smoothstep(0.1, 0.75, vColor.a);
        reflectedLight.directDiffuse += open * directLight.color * (lit * BRDF_Lambert(material.diffuseColor) + shine * clamp(nl * 4.0, 0.0, 1.0));`))
      .replace('#include <aomap_fragment>', `
        vec3 sky = normalize(viewMatrix[1].xyz);
        float shut = vColor.a;
        float rim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
        vec3 back = reflect(-normalize(vViewPosition), normal);
        ${surface === 'skin' ? `reflectedLight.indirectDiffuse *= pow(vec3(shut), vec3(0.85, 1.0, 1.06));
          reflectedLight.indirectDiffuse += shut * 0.03 * rim * (0.6 + 0.4 * dot(normal, sky));`
    : surface === 'eyes' ? `reflectedLight.indirectDiffuse *= shut;
          reflectedLight.indirectDiffuse += vec3(0.8, 0.9, 1.0) * 0.16 * shut * smoothstep(0.45, 0.7, dot(back, sky)) * (1.0 - smoothstep(0.93, 1.0, dot(back, sky)));`
      : surface === 'metal' ? 'reflectedLight.indirectDiffuse *= shut * (0.45 + 1.1 * smoothstep(-0.2, 0.9, dot(back, sky)));'
        : fur || surface === 'wool' ? `reflectedLight.indirectDiffuse *= shut * (1.0 + ${fur ? '0.5' : '0.7'} * rim);`
          : surface === 'waxed' || surface === 'leather' ? 'reflectedLight.indirectDiffuse *= shut;\nreflectedLight.indirectDiffuse += shut * 0.035 * smoothstep(0.1, 0.9, dot(back, sky));'
            : 'reflectedLight.indirectDiffuse *= shut;'}
        ${glow ? `totalEmissiveRadiance += diffuseColor.rgb * ${glow.toFixed(2)};` : ''}`);
  }

  override copy(from: THREE.MeshLambertMaterial): this {
    super.copy(from);
    if (from instanceof Life) { this.look = from.look; this.root = from.root; }
    return this;
  }
}

/** The material for one look of a file. */
export function paint(from: THREE.MeshStandardMaterial): Life {
  const look = LOOKS[from.name] ?? { surface: 'cloth' as const };
  const to = new Life();
  Object.assign(to, { look, name: from.name, map: from.map, normalMap: from.normalMap, vertexColors: true, root: (from.userData.root as number | undefined) ?? 0.55 });
  if (to.map) to.map.anisotropy = 8;
  to.color.setScalar(look.bright ?? 1.1);
  to.side = ['skin', 'eyes', 'fur'].includes(look.surface) ? THREE.FrontSide : THREE.DoubleSide;
  // Strands are cut out, with the edges left to the card's smoothing. How much of a dot they cover must not reach the canvas, or
  // the page would show through the hair: so what is already there keeps its alpha.
  if (look.cards) Object.assign(to, { alphaTest: look.cards, alphaToCoverage: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  if (look.soft) Object.assign(to, { transparent: true, depthWrite: false, alphaTest: 0.02, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  to.userData = { shared: true };
  return to;
}
