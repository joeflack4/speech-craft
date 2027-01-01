/**
 * The cat people in the `semi` style: real proportions and real cloth, with the face, the hair and the light of a drawn
 * one. Each is a file made by tools/villagers/semi_make.py. They load, stand and speak as the realistic villagers do
 * (villager-real.ts); what only they have, ears, a tail and skirts that swing, is moved here.
 */
import * as THREE from 'three';
import { catMember, type CatId } from '@speech-craft/shared';
import { look as scenery } from '../look';
import { fromFile, RealVillager, type Load, type Looks, type OwnSurface } from '../villager-real';

/** The fur has this many layers, one over the other (tools/villagers/semi_hair.py). Which one a place is in stands in its texture place. */
const LAYERS = 6;
export const TAIL = 8;
const PANELS = 8;
export const SEMI_BONES = ['earL', 'earR', 'gripL', 'gripR', ...Array.from({ length: TAIL }, (_, i) => `tail${i}`)];

/** The sky's share, with a thin bright edge where it comes from behind: what sets a figure off from the land. */
const rim = (much: number, own = 0.5) => `reflectedLight.indirectDiffuse *= shut;
  reflectedLight.indirectDiffuse += shut * ${much.toFixed(3)} * smoothstep(0.55, 0.95, 1.0 - max(dot(normal, normalize(vViewPosition)), 0.0)) * (0.55 + 0.45 * dot(normal, sky)) * mix(vec3(1.0), diffuseColor.rgb, ${own.toFixed(2)});`;

/** Light falls on skin and hair in two tones with a soft, warm step between them, as a painter would put it. */
const SKIN: OwnSurface = {
  name: 'semi-skin',
  front: true,
  light: `vec3 lit = smoothstep(vec3(-0.3, -0.22, -0.2), vec3(0.36, 0.4, 0.41), vec3(nl)) * 0.7 + 0.14;
    shine = pow(nh, 30.0) * 0.035;`,
  sky: rim(0.09),
};
const HAIR: OwnSurface = {
  name: 'semi-hair',
  // A band of light round the head, broken up by the strands.
  light: `float strand = dot(material.diffuseColor, vec3(0.4, 0.4, 0.2));
    vec3 lit = vec3(smoothstep(-0.25, 0.5, nl) * 0.86);
    shine = 0.0;
    float ring = dot(geometryNormal, normalize(viewMatrix[1].xyz + geometryViewDir * 0.75)) + strand * 0.1;
    lit += (smoothstep(0.86, 0.93, ring) * (1.0 - smoothstep(0.95, 1.01, ring)) * 0.85 + pow(nh, 9.0) * 0.25) * smoothstep(-0.2, 0.3, nl);`,
  sky: rim(0.2, 0.95),
};
const FUR: OwnSurface = {
  name: 'semi-fur',
  colour: `float layer = floor(vMapUv.x / 16.0 + 0.5) / ${(LAYERS - 1).toFixed(1)};
    if (layer > 0.01 && diffuseColor.a < 0.12 + layer * 0.74) discard;
    diffuseColor.a = 1.0;`,
  light: `vec3 lit = vec3(smoothstep(-0.45, 0.75, nl) * 0.95);
    shine = pow(nh, 8.0) * 0.02;`,
  sky: rim(0.2, 0.9),
};
/** How much cloth shines is in the picture's alpha. */
const CLOTH: OwnSurface = {
  name: 'semi-cloth',
  colour: 'diffuseColor.a = 1.0;',
  light: `float gloss = clamp((texture2D(map, vMapUv).a * 255.0 - 40.0) / 200.0, 0.0, 1.0);
    vec3 lit = vec3(smoothstep(-0.06, 0.9, nl));
    shine = (pow(nh, 22.0) * 0.16 + pow(nh, 90.0) * 0.12) * gloss;`,
  sky: rim(0.05),
};
const EYES: OwnSurface = {
  name: 'semi-eyes',
  front: true,
  light: 'vec3 lit = vec3(0.8 + 0.1 * nl); shine = 0.0;',
  sky: 'reflectedLight.indirectDiffuse *= 0.5 + 0.5 * shut;',
};
const LOOKS: Looks = {
  // Skin would throw spots of shadow on itself; the hair and the clothes round it throw enough.
  skin: { surface: SKIN, casts: false }, eyes: { surface: EYES, bright: 1.05, casts: false }, lashes: { surface: 'cloth', soft: true }, locks: { surface: HAIR, cards: 0.4, bright: 1.15 }, tufts: { surface: FUR_TUFT(), cards: 0.35 },
  fur: { surface: FUR, bright: 1.1 }, cloth: { surface: CLOTH }, leather: { surface: 'leather' }, shoes: { surface: 'leather' }, teeth: { surface: EYES, bright: 0.85, casts: false }, tongue: { surface: 'wet', bright: 0.85, casts: false },
};
function FUR_TUFT(): OwnSurface { return { ...HAIR, name: 'semi-tuft', light: 'vec3 lit = vec3(smoothstep(-0.45, 0.75, nl) * 0.95); shine = 0.0;' }; }

/** What each of them wears that swings. */
const SKIRTED: ReadonlySet<CatId> = new Set(['cat-woman', 'cat-girl', 'cat-man']);

/** `load` is for tests, which have no server to ask. `light`: the version with half the triangles and two pictures, for a headset. */
export const makeSemi = (id: CatId, load?: Load, light = false): Promise<SemiCat> => {
  const file = `semi-${id}${light ? '-light' : ''}`;
  return fromFile(file, (scene) => new SemiCat(id, scene, file), LOOKS, load);
};

const drift = (t: number, from: number) => Math.sin(t * 0.83 + from) * 0.55 + Math.sin(t * 1.31 + from * 2.7) * 0.3 + Math.sin(t * 0.29 + from * 3.3) * 0.15;

export class SemiCat extends RealVillager {
  private twitchAt = 0;
  private twitching = 1;
  private twitchSide: 'L' | 'R' = 'L';
  private readonly swing = { x: 0, v: 0 };

  constructor(id: CatId, scene: THREE.Object3D, file = `semi-${id}`) { super(file, scene, catMember(id)!, SKIRTED.has(id)); }

  override live(dt: number, now: { speed: number; mouth: number }): void {
    super.live(dt, now);
    // The first call comes from the constructor of the class above, before there is anything here to move.
    if (!this.swing) return;
    this.tail(now.speed);
    this.ears(Math.min(dt, 0.1));
    this.skirt(Math.min(dt, 0.1), now.speed);
  }

  /** After something else has put the legs somewhere: the skirt goes there too. */
  follow(): void { this.skirt(0, 0); }

  /** It is carried, never still: a slow wave that runs down it, wider at the end, and the tip has a mind of its own. */
  private tail(speed: number): void {
    const calm = scenery.calm ? 0.35 : 1;
    const t = this.clock * this.way.quick;
    const wide = (0.05 + 0.05 * this.talking + 0.03 * Math.min(1, speed)) * this.way.much * calm;
    for (let i = 0; i < TAIL; i++) {
      const k = i / (TAIL - 1);
      const late = i * 0.62;
      const tip = Math.max(0, k - 0.6) * 2.5;
      this.bones[`tail${i}`].rotation.set(
        Math.sin(t * 0.9 - late + 1) * wide * 0.5 * (0.3 + k) + tip * Math.max(0, drift(t * 1.1, 3)) * 0.22 * calm + this.going * (i < 3 ? -0.09 : 0.03),
        0,
        Math.sin(t * 1.25 - late) * wide * (0.35 + k) + drift(t * 0.4, 9) * 0.03 * calm + tip * drift(t * 1.7, 5) * 0.14 * calm - Math.sin(this.step) * 0.03 * this.going,
      );
    }
  }

  private ears(dt: number): void {
    if (this.clock > this.twitchAt) {
      this.twitchAt = this.clock + 1.6 + Math.random() * 5;
      this.twitching = 0;
      this.twitchSide = Math.random() < 0.5 ? 'L' : 'R';
    }
    this.twitching = Math.min(1, this.twitching + dt / 0.34);
    const flick = Math.sin(this.twitching * Math.PI * 2) * (1 - this.twitching) * 0.55;
    for (const [side, sign] of [['L', -1], ['R', 1]] as const) {
      const t = this.clock;
      // They turn towards what there is to hear, each a little on its own, and prick up while speaking.
      const ear = this.bones[`ear${side}`];
      ear.rotation.set(-0.03 + drift(t * 0.6, sign * 4) * 0.05 + this.talking * 0.04, drift(t * 0.7, 2 + sign) * 0.16, (drift(t * 0.5, 7 + sign) * 0.05 + (side === this.twitchSide ? flick * 0.5 : 0)) * sign);
      if (side === this.twitchSide) ear.rotation.y += flick * sign;
    }
  }

  /** The panels of a skirt go with the leg that is nearest: in front with the one further forward, behind with the one further back. */
  private skirt(dt: number, speed: number): void {
    if (!this.bones.skirt0) return;
    const { thighL, thighR, shinL, shinR } = this.bones;
    // Cloth is late: it swings after the step.
    const push = Math.cos(this.step) * 0.05 * this.going;
    this.swing.v += ((push - this.swing.x) * 60 - this.swing.v * 7) * dt;
    this.swing.x += this.swing.v * dt;
    for (let i = 0; i < PANELS; i++) {
      const a = (i / PANELS) * Math.PI * 2;
      const left = 0.5 + 0.5 * Math.sin(a);
      const ahead = Math.cos(a);
      const both = (l: number, r: number) => {
        const near = l * left + r * (1 - left);
        return near + ((ahead > 0 ? Math.max(l, r) : Math.min(l, r)) - near) * Math.abs(ahead) * 0.9;
      };
      const thigh = both(thighL.rotation.x, thighR.rotation.x);
      const shin = (shinL.rotation.x * left + shinR.rotation.x * (1 - left));
      this.bones[`skirt${i}`].rotation.set(thigh * 0.94, 0, this.swing.x * 0.6);
      this.bones[`hem${i}`].rotation.set(ahead > 0 ? shin * 0.75 : shin * 0.9 - Math.min(0, thigh) * 0.1, 0, this.swing.x + Math.sin(this.clock * 1.1 + a) * 0.006 * (1 + speed));
    }
  }
}
