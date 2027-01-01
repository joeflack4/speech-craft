/**
 * The realistic people of the villager test room. Each is one file made by tools/villagers from MakeHuman's free data,
 * and lives in packages/client/villagers-dev: outside `public`, so only the development server has them and no build,
 * image or installer does.
 */
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { castMember, type CastId } from '@speech-craft/shared';
import { look as scenery } from './look';
import type { VillagerModel } from './villager-models';

const FROM = '/villagers-dev/';
/** What the code moves. A file without one of these is broken (see villager-real.test.ts). */
export const REAL_BONES = ['hips', 'waist', 'chest', 'neck', 'head', ...['L', 'R'].flatMap((s) => ['eye', 'clav', 'arm', 'fore', 'hand', 'thigh', 'shin', 'foot'].map((b) => b + s))] as const;
export const REAL_MORPHS = ['blink', 'jaw', 'wide', 'round', 'smile', 'brows'] as const;
type Morph = (typeof REAL_MORPHS)[number];

/** How each kind of surface answers the light. `n`, `l` and `v` are the normal, the light and the eye. */
const SURFACES = {
  /** Light goes a little way into skin, red furthest, so the edge of a shadow is soft and warm. The shine is faint and wide. */
  skin: `vec3 wrap = vec3(0.38, 0.16, 0.1);
    vec3 lit = clamp((nl + wrap) / ((1.0 + wrap) * (1.0 + wrap * 0.5)), 0.0, 1.0);
    shine = (pow(nh, 14.0) * 0.06 + pow(nh, 48.0) * 0.05) * (0.5 + fresnel * 2.0);`,
  /** Strands shine in their own colour. */
  hair: `vec3 lit = vec3(clamp((nl + 0.3) / 1.3, 0.0, 1.0) + pow(nh, 14.0) * 0.55);
    shine = 0.004;`,
  cloth: `vec3 lit = vec3(clamp(nl, 0.0, 1.0));
    shine = 0.0;`,
  leather: `vec3 lit = vec3(clamp(nl, 0.0, 1.0));
    shine = pow(nh, 20.0) * 0.07;`,
  wet: `vec3 lit = vec3(clamp((nl + 0.25) / 1.25, 0.0, 1.0));
    shine = pow(nh, 60.0) * 0.2;`,
  eyes: `vec3 lit = vec3(clamp((nl + 0.35) / 1.35, 0.0, 1.0));
    shine = pow(nh, 500.0) * 2.5;`,
} as const;
type Surface = keyof typeof SURFACES;
/** A surface that another style brings: its `light` sets `lit` and `shine` as those above do, `sky` is what it does with the light from all round, and `colour` changes its colour first. `front`: only its outside is drawn. */
export interface OwnSurface { name: string; light: string; sky?: string; colour?: string; front?: boolean }
export type Looks = Record<string, { surface: Surface | OwnSurface; bright?: number; cards?: number; soft?: boolean; casts?: boolean }>;

/** Which surface each look in the files has, and how bright it is drawn: a little over the land, as the game's own people are. */
const LOOKS: Looks = {
  skin: { surface: 'skin' }, eyes: { surface: 'eyes', bright: 0.95 }, lashes: { surface: 'hair', soft: true }, brows: { surface: 'hair', soft: true }, hair: { surface: 'hair', cards: 0.42 }, curls: { surface: 'hair', cards: 0.4 }, locks: { surface: 'hair', cards: 0.36 }, bun: { surface: 'hair' }, locs: { surface: 'hair' }, fringe: { surface: 'cloth', cards: 0.4 },
  teeth: { surface: 'wet', bright: 0.85 }, tongue: { surface: 'wet', bright: 0.8 }, shoes: { surface: 'leather' }, leather: { surface: 'leather' }, metal: { surface: 'wet' },
};

/**
 * The game's simple material with a better answer to light. The light of cells (light.ts) is put on by setting
 * `onBeforeCompile`, so here that adds to what is there already. The fourth vertex colour is how open a place is to the sky.
 */
class Real extends THREE.MeshLambertMaterial {
  surface: Surface | OwnSurface = 'cloth';
  cards = false;
  constructor() {
    super();
    let more: THREE.Material['onBeforeCompile'] | undefined;
    let key = () => '';
    Object.defineProperty(this, 'onBeforeCompile', {
      get: () => (shader: Parameters<THREE.Material['onBeforeCompile']>[0], renderer: THREE.WebGLRenderer) => {
        const own = typeof this.surface === 'object' ? this.surface : undefined;
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <color_fragment>', `diffuseColor.rgb *= vColor.rgb;${own?.colour ?? ''}`)
          // A card of hair brings the normals of the head it lies on, so its two sides are lit alike.
          .replace('#include <normal_fragment_begin>', this.cards ? THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0') : '#include <normal_fragment_begin>')
          .replace('#include <lights_lambert_pars_fragment>', THREE.ShaderChunk.lights_lambert_pars_fragment.replace(/float dotNL[\s\S]*?BRDF_Lambert\( material.diffuseColor \);/, `
            float nl = dot(geometryNormal, directLight.direction);
            float nh = max(dot(geometryNormal, normalize(directLight.direction + geometryViewDir)), 0.0);
            float fresnel = pow(1.0 - max(dot(geometryNormal, geometryViewDir), 0.0), 4.0);
            float shine;
            ${own?.light ?? SURFACES[this.surface as Surface]}
            float open = smoothstep(0.1, 0.75, vColor.a);
            reflectedLight.directDiffuse += open * directLight.color * (lit * BRDF_Lambert(material.diffuseColor) + shine * clamp(nl * 4.0, 0.0, 1.0));`))
          .replace('#include <aomap_fragment>', `
            vec3 sky = normalize(viewMatrix[1].xyz);
            float shut = vColor.a;
            ${own?.sky ? own.sky : this.surface === 'skin' ? `reflectedLight.indirectDiffuse *= pow(vec3(shut), vec3(0.88, 1.0, 1.05));
              reflectedLight.indirectDiffuse += shut * 0.035 * pow(1.0 - max(dot(normal, normalize(vViewPosition)), 0.0), 3.0) * (0.6 + 0.4 * dot(normal, sky));`
    : this.surface === 'eyes' ? `reflectedLight.indirectDiffuse *= shut;
              vec3 back = reflect(-normalize(vViewPosition), normal);
              reflectedLight.indirectDiffuse += 0.16 * shut * smoothstep(0.35, 0.75, dot(back, sky));`
      : 'reflectedLight.indirectDiffuse *= shut;'}`);
        more?.call(this, shader, renderer);
      },
      set: (f) => { more = f; },
    });
    Object.defineProperty(this, 'customProgramCacheKey', { get: () => () => `real-${typeof this.surface === 'object' ? this.surface.name : this.surface}-${this.cards}-${key()}`, set: (f) => { key = f; } });
  }
  override copy(from: THREE.MeshLambertMaterial): this {
    super.copy(from);
    if (from instanceof Real) { this.surface = from.surface; this.cards = from.cards; }
    return this;
  }
}

function dress(gltf: GLTF, looks: Looks): void {
  const made = new Map<string, Real>();
  gltf.scene.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isMesh) return;
    const from = mesh.material as THREE.MeshStandardMaterial;
    const { surface, bright = 1.1, cards, soft, casts = true } = looks[from.name] ?? ({ surface: 'cloth' } as Looks[string]);
    let to = made.get(from.name);
    if (!to) {
      made.set(from.name, (to = new Real()));
      to.surface = surface;
      to.cards = !!(cards || soft);
      to.name = from.name;
      to.map = from.map;
      to.normalMap = from.normalMap;
      if (to.map) to.map.anisotropy = 4;
      to.color.setScalar(bright);
      to.vertexColors = true;
      to.side = surface === 'skin' || surface === 'eyes' || (typeof surface === 'object' && surface.front) ? THREE.FrontSide : THREE.DoubleSide;
      // Strands are cut out, with the edges left to the card's smoothing. How much of a dot they cover must not reach
      // the canvas, or the page would show through the hair: so what is already there keeps its alpha.
      if (cards) Object.assign(to, { alphaTest: cards, alphaToCoverage: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
      if (soft) Object.assign(to, { transparent: true, depthWrite: false, alphaTest: 0.02, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
      to.userData = { shared: true };
    }
    from.dispose();
    mesh.material = to;
    mesh.castShadow = mesh.receiveShadow = true;
    if (from.name === 'lashes' || from.name === 'brows' || !casts) mesh.castShadow = false;
    // Nobody is further from their middle than this, however they move.
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.4);
  });
}

/** Everybody of one kind shares one file's shapes and pictures, and the last to leave lets go of them. */
const kept = new Map<string, { file: Promise<GLTF>; users: number }>();
const loader = new GLTFLoader();
// Pictures as the page's own rules let them in: as images. The loader would fetch them, which its server doesn't allow.
loader.register((parser) => { parser.textureLoader = new THREE.TextureLoader(loader.manager); return { name: 'pictures-as-images' }; });

function release(id: string): void {
  const one = kept.get(id);
  if (!one || --one.users) return;
  kept.delete(id);
  void one.file.then(({ scene }) => scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    const m = mesh.material as Real;
    m.map?.dispose();
    m.normalMap?.dispose();
    m.dispose();
  }), () => {});
}

/** `load` is for tests, which have no server to ask. */
export const makeReal = (id: CastId, load?: Load): Promise<VillagerModel> => fromFile(id, (scene) => new RealVillager(id, scene, castMember(id)!, SKIRTS.has(id)), LOOKS, load);

export type Load = (url: string) => Promise<GLTF>;
/** Somebody made from a file of this folder, by its name. */
export async function fromFile<V extends RealVillager>(id: string, make: (scene: THREE.Object3D) => V, looks: Looks, load: Load = (url) => loader.loadAsync(url)): Promise<V> {
  let one = kept.get(id);
  if (!one) {
    one = { file: load(`${FROM}${id}.glb`).then((gltf) => { dress(gltf, looks); return gltf; }), users: 0 };
    kept.set(id, one);
  }
  one.users++;
  try {
    return make((await one.file).scene);
  } catch (err) {
    release(id);
    throw err;
  }
}

/** How each age carries itself. `quick` is how fast they are about it, `much` how far they move. */
export const WAYS = {
  child: { quick: 1.35, much: 1.35, blink: 3.2, glance: 1.7, step: 1.25 },
  adult: { quick: 1, much: 1, blink: 3.8, glance: 3.2, step: 1 },
  elder: { quick: 0.68, much: 0.8, blink: 4.6, glance: 4.4, step: 0.62 },
} as const;
/** Those with long skirts take shorter steps, or their knees would come through. */
const SKIRTS: ReadonlySet<CastId> = new Set(['girl', 'woman', 'old-woman']);

/** Something that comes and goes without a pattern, from -1 to 1. */
const drift = (t: number, from: number) => Math.sin(t * 0.71 + from) * 0.5 + Math.sin(t * 1.13 + from * 2.3) * 0.3 + Math.sin(t * 0.37 + from * 4.1) * 0.2;

export class RealVillager implements VillagerModel {
  readonly object: THREE.Object3D;
  readonly height: number;
  protected readonly bones: Record<string, THREE.Bone> = {};
  protected readonly rest: Record<string, THREE.Vector3> = {};
  private skeleton?: THREE.Skeleton;
  private readonly faces: { mesh: THREE.SkinnedMesh; at: Partial<Record<Morph, number>> }[] = [];
  protected readonly way: (typeof WAYS)[keyof typeof WAYS];
  private readonly leg: number;
  protected clock = Math.random() * 100;
  protected step = 0;
  protected going = 0;
  private blinkAt: number;
  private blinking = 1;
  private glanceAt = 0;
  private readonly glance = { yaw: 0, pitch: 0 };
  private readonly gaze = { yaw: 0, pitch: 0 };
  private readonly turned = { yaw: 0, pitch: 0 };
  private jaw = 0;
  protected talking = 0;
  private shapeAt = 0;
  private readonly shape = { wide: 0, round: 0, open: 1 };
  private readonly lips = { wide: 0, round: 0, open: 1 };
  private gone = false;

  constructor(private readonly id: string, scene: THREE.Object3D, member: { height: number; age: keyof typeof WAYS }, private readonly skirted = false) {
    this.height = member.height;
    this.way = WAYS[member.age];
    this.object = clone(scene);
    this.object.name = `real-${id}`;
    this.object.traverse((o) => {
      if ((o as THREE.Bone).isBone) {
        this.bones[o.name] = o as THREE.Bone;
        this.rest[o.name] = o.position.clone();
      }
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh) return;
      // The copy gives every mesh a skeleton of its own, and each would be worked out and sent to the card.
      this.skeleton ??= mesh.skeleton;
      if (mesh.skeleton !== this.skeleton) { mesh.skeleton.dispose(); mesh.skeleton = this.skeleton; }
      if (mesh.morphTargetDictionary) this.faces.push({ mesh, at: mesh.morphTargetDictionary });
    });
    this.leg = this.rest.hips.y + this.rest.thighL.y;
    this.blinkAt = this.clock + 1 + Math.random() * 3;
    this.live(0, { speed: 0, mouth: 0 });
  }

  live(dt: number, { speed, mouth }: { speed: number; mouth: number }): void {
    dt = Math.min(dt, 0.1);
    const { way, bones, rest } = this;
    const calm = scenery.calm ? 0.35 : 1;
    this.clock += dt;
    const t = this.clock * way.quick;
    const ease = (now: number, to: number, rate: number) => now + (to - now) * (1 - Math.exp(-rate * dt));
    const lively = way.much * calm;

    // Walking: the legs swing as far as the ground goes by, so that the feet don't slide much.
    this.going = ease(this.going, Math.min(1, speed / 0.9), 7);
    const go = this.going;
    const { skirted } = this;
    const pace = (5.2 + Math.min(speed, 5) * 1.5) * (1.3 / (0.5 + this.leg)) ;
    this.step += dt * pace * Math.min(1, go * 4);
    const wide = go * Math.min(skirted ? 0.34 : 0.52, 0.16 + (speed / pace) * 0.95 / this.leg) * (calm < 1 ? 0.8 : 1);
    const s = Math.sin(this.step);
    const c = Math.cos(this.step);
    const still = 1 - go;

    // Standing: the weight goes from one leg to the other now and then, and the chest breathes.
    const lean = Math.tanh(drift(t * 0.45, 1.7) * 2.2) * still * calm;
    const breath = Math.sin(this.clock * (1.35 + way.quick * 0.35) + this.talking) * calm;
    const shift = lean * 0.022;
    const tilt = lean * 0.03;
    const { hips, waist, chest, neck, head } = bones;
    const bob = (Math.abs(c) - 0.6) * wide * 0.07;
    hips.position.set(rest.hips.x + shift + c * 0.012 * go, rest.hips.y + bob - Math.abs(lean) * 0.004, rest.hips.z);
    hips.rotation.set(0, s * wide * 0.16 + drift(t * 0.3, 5) * 0.03 * still * calm, tilt - c * 0.025 * go);
    for (const [side, sign] of [['L', 1], ['R', -1]] as const) {
      const swing = s * sign;
      const coming = c * sign;
      // The leg that comes forward bends at the knee; the other pushes straight.
      const thigh = swing * wide + Math.max(0, coming) * wide * 0.45;
      const knee = Math.max(0, coming) * wide * (skirted ? 1.1 : 1.75) + wide * 0.12;
      // The leg that carries less weight rests with its knee a little bent.
      const loose = Math.max(0, lean * sign * (rest.thighL.x < 0 ? 1 : -1)) * 0.13;
      bones[`thigh${side}`].rotation.set(thigh + loose, 0, -tilt - shift / this.leg + c * 0.025 * go);
      bones[`shin${side}`].rotation.set(-knee - loose * 1.9, 0, 0);
      bones[`foot${side}`].rotation.set(-thigh * 0.6 + knee * 0.55 + loose * 0.9, 0, shift / this.leg);

      const arm = bones[`arm${side}`];
      arm.rotation.set(-swing * wide * 0.62 + drift(t * 0.5, sign * 3) * 0.03 * lively * still, 0, -tilt * 0.5 + breath * 0.004 * sign);
      bones[`fore${side}`].rotation.set(Math.max(0, -swing) * wide * 0.35 + go * 0.05 + Math.max(0, drift(t * 0.6, sign * 7)) * 0.1 * lively * (0.4 + this.talking), 0, 0);
      bones[`hand${side}`].rotation.set(drift(t * 0.7, sign * 9) * 0.05 * lively, 0, 0);
      // Whoever leans on a stick keeps it upright.
      if (this.id === 'old-man' && side === 'R') bones.handR.rotation.x = -arm.rotation.x - bones.foreR.rotation.x;
      bones[`clav${side}`].position.y = rest[`clav${side}`].y + breath * 0.0022;
    }
    waist.rotation.set(-0.03 * go - breath * 0.004, -s * wide * 0.14, -tilt * 1.15 + c * 0.02 * go);
    chest.rotation.set(breath * 0.009, -s * wide * 0.12 + drift(t * 0.35, 8) * 0.025 * lively * still, -tilt * 0.35);
    chest.scale.set(1 + breath * 0.003, 1, 1 + breath * 0.008);

    // Looking about: the eyes go first, and the head follows part of the way.
    if (this.clock > this.glanceAt) {
      this.glanceAt = this.clock + way.glance * (0.5 + Math.random() * 1.2);
      const away = Math.random() < 0.45;
      this.glance.yaw = away ? (Math.random() - 0.5) * 0.75 * lively : (Math.random() - 0.5) * 0.06;
      this.glance.pitch = away ? (Math.random() - 0.6) * 0.22 * lively : 0;
    }
    for (const way_ of ['yaw', 'pitch'] as const) {
      this.gaze[way_] = ease(this.gaze[way_], this.glance[way_], 22);
      this.turned[way_] = ease(this.turned[way_], this.glance[way_] * 0.65, 3.2 * way.quick);
    }
    const eyeYaw = THREE.MathUtils.clamp(this.gaze.yaw - this.turned.yaw, -0.4, 0.4);
    const eyePitch = THREE.MathUtils.clamp(this.gaze.pitch - this.turned.pitch, -0.2, 0.2);
    for (const e of ['eyeL', 'eyeR']) bones[e].rotation.set(eyePitch, eyeYaw, 0);

    // Speaking: the mouth is as open as the voice is loud, in a new shape a few times a second, and the head goes along.
    const loud = THREE.MathUtils.clamp(mouth, 0, 1);
    this.jaw = ease(this.jaw, loud, loud > this.jaw ? 32 : 18);
    this.talking = ease(this.talking, loud > 0.04 ? 1 : 0, loud > 0.04 ? 6 : 1.6);
    if (this.clock > this.shapeAt && loud > 0.03) {
      this.shapeAt = this.clock + 0.09 + Math.random() * 0.13;
      const pick = Math.random();
      Object.assign(this.shape, pick < 0.3 ? { wide: 0.3 + Math.random() * 0.5, round: 0, open: 0.7 } : pick < 0.58 ? { wide: 0, round: 0.35 + Math.random() * 0.6, open: 0.75 } : { wide: Math.random() * 0.2, round: 0, open: 0.9 + Math.random() * 0.25 });
    }
    for (const k of ['wide', 'round', 'open'] as const) this.lips[k] = ease(this.lips[k], k === 'open' ? this.shape.open : this.shape[k] * Math.min(1, loud * 3), 15);
    const say = this.talking * lively;
    const nod = Math.sin(t * 5.1) * 0.5 + Math.sin(t * 3.3 + 1) * 0.5;
    neck.rotation.set(-0.3 * nod * 0.05 * say + this.turned.pitch * 0.4, this.turned.yaw * 0.45 + drift(t * 1.3, 2) * 0.05 * say, tilt * 0.3);
    head.rotation.set(this.turned.pitch * 0.6 - nod * 0.028 * say - this.jaw * 0.02 + breath * 0.004, this.turned.yaw * 0.55 + drift(t * 0.8, 4) * 0.02 * lively, drift(t * 0.55, 6) * 0.035 * lively + drift(t * 1.9, 3) * 0.045 * say);

    // Blinking: shut fast, open slower, and sometimes twice.
    if (this.clock > this.blinkAt) {
      this.blinking = 0;
      this.blinkAt = this.clock + (Math.random() < 0.14 ? 0.32 : way.blink * (0.45 + Math.random() * 1.1) * (scenery.calm ? 1.5 : 1));
    }
    this.blinking = Math.min(1, this.blinking + dt / (way === WAYS.elder ? 0.3 : 0.22));
    const b = this.blinking;
    const shut = b < 0.3 ? b / 0.3 : b < 0.42 ? 1 : 1 - THREE.MathUtils.smoothstep(b, 0.42, 1);

    const face: Record<Morph, number> = {
      // Lids follow eyes that look down.
      blink: Math.max(shut, THREE.MathUtils.clamp(-eyePitch * 1.2, 0, 0.3)),
      jaw: this.jaw * this.lips.open * 0.62,
      wide: this.lips.wide * 0.8,
      round: this.lips.round * 0.9,
      smile: THREE.MathUtils.clamp(0.2 + drift(t * 0.3, 11) * 0.14 - this.lips.round * 0.2, 0, 1),
      brows: THREE.MathUtils.clamp(drift(t * 1.6, 12) * 0.35 * say + drift(t * 0.5, 13) * 0.08, 0, 1),
    };
    this.show(face);
  }

  /** Sets the face as it is. Pictures and tests use it too. */
  show(face: Partial<Record<Morph, number>>): void {
    for (const { mesh, at } of this.faces) for (const m of REAL_MORPHS) if (at[m] !== undefined && face[m] !== undefined) mesh.morphTargetInfluences![at[m]] = face[m];
  }

  dispose(): void {
    if (this.gone) return;
    this.gone = true;
    this.object.removeFromParent();
    this.skeleton?.dispose();
    this.object.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh) return;
      // The copies made to light them (light.ts), not the ones everybody shares.
      if (!(mesh.material as Real).userData.shared) (mesh.material as Real).dispose();
    });
    release(this.id);
  }
}
