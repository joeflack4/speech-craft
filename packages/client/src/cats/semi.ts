/**
 * The cat people in the `semi` style: real proportions and real cloth, with the face, the hair and the light of a drawn
 * one. Each is a file made by tools/villagers/semi_make.py. They load, stand and speak as the realistic villagers do
 * (villager-real.ts). What they do besides is in semi-moves.ts, and what only they have, ears, a tail, hair and skirts that
 * swing, is moved here.
 */
import * as THREE from 'three';
import { CAT_POSES, catMember, type CatHold, type CatId, type CatPose } from '@speech-craft/shared';
import { look as scenery } from '../look';
import type { VillagerNow } from '../villager-models';
import { fromFile, RealVillager, type Load, type Looks, type OwnSurface } from '../villager-real';
import { BRING, MOVES, nothing, SMALL, whoOf, type Moment, type Shown } from './semi-moves';
import { add, clamp, ease, mix, SemiRig, SIDES, turned, type V } from './semi-rig';
import { giveBackThings, takeThings, THINGS, type Thing } from './semi-things';

/** The fur has this many layers, one over the other (tools/villagers/semi_hair.py). Which one a place is in stands in its texture place. */
const LAYERS = 6;
export const TAIL = 8;
const PANELS = 8;
export const SEMI_BONES = ['earL', 'earR', 'gripL', 'gripR', 'curlL', 'curlR', ...Array.from({ length: TAIL }, (_, i) => `tail${i}`)];

/** The sky's share, with a thin bright edge where it comes from behind: what sets a figure off from the land. */
const rim = (much: number, own = 0.5) => `reflectedLight.indirectDiffuse *= shut;
  reflectedLight.indirectDiffuse += shut * ${much.toFixed(3)} * smoothstep(0.55, 0.95, 1.0 - max(dot(normal, normalize(vViewPosition)), 0.0)) * (0.55 + 0.45 * dot(normal, sky)) * mix(vec3(1.0), diffuseColor.rgb, ${own.toFixed(2)});`;

/** Light falls on skin in two clear tones, as in a drawing: lit, and a warm shade with a narrow edge. */
const SKIN: OwnSurface = {
  name: 'semi-skin',
  front: true,
  light: `vec3 lit = vec3(smoothstep(0.02, 0.14, nl) * 0.5 + smoothstep(0.35, 0.8, nl) * 0.08) + vec3(0.16, 0.09, 0.08);
    shine = 0.0;`,
  sky: `reflectedLight.indirectDiffuse *= vec3(1.34, 1.18, 1.16);
    ${rim(0.09)}`,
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
/** What the light version is drawn with, but for the fur: where a place is on its one picture tells what it is made of (tools/villagers/semi_light.py). */
const WHAT = `vec2 spot = vMapUv * 2048.0;
    bool strands = (spot.y >= 1408.0 && spot.x < 1024.0) || (spot.x >= 1664.0 && spot.y >= 1096.0 && spot.y < 1352.0);
    bool lash = spot.x >= 1408.0 && spot.x < 1664.0 && spot.y >= 1096.0 && spot.y < 1352.0;
    bool skin = spot.x >= 1408.0 && spot.y < 840.0;
    bool mouth = spot.x >= 1408.0 && spot.x < 1600.0 && spot.y >= 1760.0 && spot.y < 1888.0;
    bool eye = mouth || (spot.x >= 1408.0 && spot.y >= 840.0 && spot.y < 1096.0);`;
const either = (of: 'light' | 'sky') => `if (skin) { ${SKIN[of]} } else if (eye) { ${EYES[of]} } else if (strands) { ${HAIR[of]} } else { ${CLOTH[of]} }`.replaceAll('vec3 lit =', 'lit =');
const SHEET: OwnSurface = {
  name: 'semi-sheet',
  colour: `${WHAT}
    if ((skin || eye) && !gl_FrontFacing) discard;
    // Far over 1, or the smoothing of cut edges takes what lies next to it on the sheet for a hole.
    if (!strands && !lash) diffuseColor.a = 20.0;`,
  light: `${WHAT}
    vec3 lit = vec3(0.0);
    shine = 0.0;
    ${either('light')}`,
  sky: either('sky'),
};
const LOOKS: Looks = {
  face: { surface: SHEET, cards: 0.4, casts: false }, sheet: { surface: SHEET, cards: 0.4 },
  // Skin would throw spots of shadow on itself; the hair and the clothes round it throw enough.
  skin: { surface: SKIN, casts: false }, eyes: { surface: EYES, bright: 1.05, casts: false }, lashes: { surface: 'cloth', soft: true }, locks: { surface: HAIR, cards: 0.4, bright: 1.15 }, tufts: { surface: FUR_TUFT(), cards: 0.35 },
  fur: { surface: FUR, bright: 1.1 }, cloth: { surface: CLOTH }, leather: { surface: 'leather' }, shoes: { surface: 'leather' }, teeth: { surface: EYES, bright: 1.05, casts: false }, tongue: { surface: EYES, bright: 1.05, casts: false },
};
function FUR_TUFT(): OwnSurface { return { ...HAIR, name: 'semi-tuft', light: 'vec3 lit = vec3(smoothstep(-0.45, 0.75, nl) * 0.95); shine = 0.0;' }; }

/** What each of them wears that swings. */
const SKIRTED: ReadonlySet<CatId> = new Set(['cat-woman', 'cat-girl', 'cat-man']);

/** `load` is for tests, which have no server to ask. `light`: the version with half the triangles and two pictures, for a headset and for Low detail. */
export const makeSemi = (id: CatId, load?: Load, light = scenery.level === 'low'): Promise<SemiCat> => {
  const file = `semi-${id}${light ? '-light' : ''}`;
  return fromFile(file, (scene) => new SemiCat(id, scene, file), LOOKS, load);
};

const drift = (t: number, from: number) => Math.sin(t * 0.83 + from) * 0.55 + Math.sin(t * 1.31 + from * 2.7) * 0.3 + Math.sin(t * 0.29 + from * 3.3) * 0.15;

/** Something loose: it stays behind when what holds it moves, and swings past when that stops. */
class Loose {
  x = 0;
  private v = 0;
  constructor(private readonly stiff: number, private readonly slow: number, private readonly most = 0.7) {}
  pull(by: number, dt: number): number {
    for (let i = 0; i < 3; i++) { this.v += (by * this.stiff - this.x * this.stiff - this.v * this.slow) * (dt / 3); this.x += this.v * (dt / 3); }
    if (Math.abs(this.x) > this.most) { this.x = Math.sign(this.x) * this.most; this.v = 0; }
    return this.x;
  }
}
/** How long the change from one pose to the next takes, if not a third of a second. */
const CHANGE: Partial<Record<CatPose, number>> = { pounce: 0.1, reach: 0.16, nap: 0.9, ground: 0.5, fish: 0.5, sit: 0.45 };
/** How far the front of a skirt sinks onto the legs of somebody who sits. */
const SINKS: Record<CatId, number> = { 'cat-girl': 0.02, 'cat-woman': 0.01, 'cat-boy': 0.01, 'cat-man': -0.01 };
/** Which way loose hair can swing from where it was combed: forwards, and to a side. */
const SWINGS: Record<CatId, Partial<Record<'hairL' | 'hairR' | 'hairB', readonly [number, number, number]>>> = {
  'cat-girl': { hairL: [-0.9, 0.9, 0.9], hairR: [-0.9, 0.9, 0.9] },
  'cat-woman': { hairB: [-0.8, 0.02, 0.3], hairL: [-0.03, 0.9, 0.35] },
  'cat-boy': { hairB: [-0.35, 0.3, 0.2] },
  'cat-man': { hairB: [-0.35, 0.3, 0.2] },
};
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class SemiCat extends RealVillager {
  private twitchAt = 0;
  private twitching = 1;
  private twitchSide: 'L' | 'R' = 'L';
  /** What may be in their hands. */
  readonly held = {} as Record<Thing, THREE.Mesh>;
  private readonly rig: SemiRig;
  private pose: CatPose = 'stand';
  private holds?: CatHold;
  private since = 0;
  private creep = 0;
  /** How they were when this pose began. */
  private before?: { over: number; turns: Map<THREE.Bone, THREE.Quaternion>; hips: THREE.Vector3; held: Map<Thing, [THREE.Vector3, THREE.Quaternion]> };
  private changing = 0;
  private readonly loose = { nod: new Loose(120, 9), shake: new Loose(90, 7), roll: new Loose(90, 7), rise: new Loose(110, 8, 1), drift: new Loose(60, 6), flare: new Loose(40, 7), tail: new Loose(45, 5, 0.9), lift: new Loose(50, 5, 0.9) };
  private last?: { yaw: number; face: number; pitch: number; roll: number; at: V };
  private put = false;

  constructor(private readonly who: CatId, scene: THREE.Object3D, file = `semi-${who}`) {
    super(file, scene, catMember(who)!, SKIRTED.has(who));
    this.rig = new SemiRig(this.bones, this.rest, this.height);
    const shapes = takeThings();
    const look = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    for (const thing of THINGS) {
      const mesh = (this.held[thing] = Object.assign(new THREE.Mesh(shapes[thing], look), { name: `held-${thing}`, visible: false }));
      mesh.castShadow = thing !== 'line';
      mesh.receiveShadow = true;
      this.object.add(mesh);
    }
    this.live(0, { speed: 0, mouth: 0 });
  }

  override live(dt: number, now: VillagerNow): void {
    // The first call comes from the constructor of the class above, before there is anything here to move.
    if (!this.rig) return super.live(dt, now);
    dt = Math.min(dt, 0.1);
    const pose = now.pose && Object.hasOwn(CAT_POSES, now.pose) ? now.pose : 'stand';
    const holds = now.holds ?? (pose === 'carry' ? 'basket' : undefined);
    const upright = (p: CatPose) => (p === 'walk' || p === 'carry' ? 'stand' : p);
    if (upright(pose) !== upright(this.pose)) this.change(pose === 'pounce' ? 0.1 : Math.max(CHANGE[pose] ?? 0.34, (CHANGE[this.pose] ?? 0) * 0.8));
    else if (holds !== this.holds) this.change(0.22);
    this.since = now.since ?? (pose === this.pose ? this.since + dt : 0);
    this.pose = pose;
    this.holds = holds;

    const { rig, bones } = this;
    const move = MOVES[pose];
    super.live(dt, { speed: move ? 0 : now.speed, mouth: pose === 'nap' ? 0 : now.mouth });
    for (const [side] of SIDES) rig.fist(side, 0.08);
    const calm = scenery.calm ? 0.35 : 1;
    const shown = nothing();
    const creeping = pose === 'stalk' ? Math.min(1, now.speed / 0.35) : 0;
    this.creep += (creeping - this.creep) * (1 - Math.exp(-8 * dt));
    if (pose === 'stalk') this.step += (dt * now.speed) / (0.14 * rig.size);
    const moment: Moment = { who: whoOf(this.who), pose, since: this.since, t: this.clock * (this.way.quick * 0.4 + 0.6), say: this.talking, step: this.step, go: move ? this.creep : this.going, calm, holds };
    if (move) {
      // What they look at and how they nod is worked out already, and goes on top of the pose.
      const about = bones.neck.quaternion.clone().multiply(bones.head.quaternion);
      move(rig, moment, shown);
      bones.head.quaternion.multiply(new THREE.Quaternion().slerp(about, Math.max(shown.about, this.talking * 0.6) * (pose === 'nap' ? 0 : 1)));
      const { jaw, ...face } = shown.face;
      this.show(jaw === undefined || (now.mouth > 0.04 && pose !== 'nap') ? face : { ...face, jaw });
    } else if (holds) BRING[holds](rig, moment, shown);

    this.tail(move ? 0 : now.speed, shown, moment);
    this.settle(dt, shown);
    this.follows(dt);
    this.ears(dt, shown);
    this.hair();
    this.skirt(now.speed);
  }

  /** After something else has put the legs somewhere: the skirt goes there too. */
  follow(): void { this.skirt(0); }

  private change(over: number): void {
    const held = new Map<Thing, [THREE.Vector3, THREE.Quaternion]>();
    for (const t of THINGS) if (this.held[t].visible) held.set(t, [this.held[t].position.clone(), this.held[t].quaternion.clone()]);
    this.before = { over, turns: new Map(Object.values(this.bones).map((b) => [b, b.quaternion.clone()])), hips: this.bones.hips.position.clone(), held };
    this.changing = 0;
  }
  /** From how they were to how they are to be, and the things into their hands. */
  private settle(dt: number, shown: Shown): void {
    this.changing += dt;
    const { before } = this;
    // The very first time there is nothing to come from.
    const k = before && this.put ? ease(0, before.over, this.changing) : 1;
    this.put = true;
    for (const t of THINGS) {
      const [mesh, to] = [this.held[t], shown.held[t]];
      mesh.visible = !!to;
      if (!to) continue;
      mesh.position.set(...to.at);
      mesh.quaternion.copy(to.q);
      const small = this.rig.size < 0.85;
      if (t === 'line') mesh.scale.set(1, Math.max(0.05, to.long ?? 1), 1);
      else mesh.scale.setScalar(t === 'fish' || !small ? 1 : SMALL);
      const was = before?.held.get(t);
      if (was && k < 1) { mesh.position.lerp(was[0], 1 - k); mesh.quaternion.slerp(was[1], 1 - k); }
    }
    if (!before || k >= 1) { this.before = undefined; return; }
    for (const [bone, was] of before.turns) bone.quaternion.slerp(was, 1 - k);
    this.bones.hips.position.lerp(before.hips, 1 - k);
  }

  /** It is carried, never still: a slow wave that runs down it, wider at the end, and the tip has a mind of its own. */
  private tail(speed: number, shown: Shown, { calm }: Moment): void {
    const t = this.clock * this.way.quick;
    const { tail: swing, lift } = this.loose;
    const wide = (0.05 + 0.05 * this.talking + 0.03 * Math.min(1, speed)) * this.way.much * calm * shown.wag;
    if (shown.tail) {
      this.rig.tail(shown.tail, TAIL, shown.floor, (i) => {
        const k = i / (TAIL - 1);
        const tip = Math.max(0, k - 0.6) * 2.5;
        return [Math.sin(t * 1.1 - i * 0.6) * wide * (0.3 + k) * 1.6 + tip * drift(t * 1.5, 5) * 0.3 * calm * shown.wag + swing.x * k * 0.7, Math.sin(t * 0.8 - i * 0.6 + 1) * wide * k + tip * Math.max(0, drift(t, 3)) * 0.45 * calm * shown.wag + lift.x * k * 0.7, 0];
      });
      return;
    }
    for (let i = 0; i < TAIL; i++) {
      const k = i / (TAIL - 1);
      const late = i * 0.62;
      const tip = Math.max(0, k - 0.6) * 2.5;
      this.bones[`tail${i}`].rotation.set(
        Math.sin(t * 0.9 - late + 1) * wide * 0.5 * (0.3 + k) + tip * Math.max(0, drift(t * 1.1, 3)) * 0.22 * calm + this.going * (i < 3 ? -0.09 : 0.03) - lift.x * 0.16,
        0,
        Math.sin(t * 1.25 - late) * wide * (0.35 + k) + drift(t * 0.4, 9) * 0.03 * calm + tip * drift(t * 1.7, 5) * 0.14 * calm - Math.sin(this.step) * 0.03 * this.going + swing.x * 0.16,
      );
    }
  }

  /** How fast the body moved since the last time, and so how far all that is loose is left behind. */
  private follows(dt: number): void {
    const { rig, loose, object } = this;
    object.updateWorldMatrix(true, false);
    const e = object.matrixWorld.elements;
    const hips = rig.place('hips');
    const [chest, head] = [turned(rig.place('chest').q, [0, 0, -1]), rig.place('head').q];
    const [face, top] = [turned(head, [0, 0, -1]), turned(head, [0, 1, 0])];
    const world = Math.atan2(e[8], e[10]);
    const now = { yaw: world + Math.atan2(-chest[0], -chest[2]), face: world + Math.atan2(-face[0], -face[2]), pitch: Math.asin(clamp(face[1], -1, 1)), roll: Math.asin(clamp(top[0], -1, 1)), at: hips.p };
    const was = this.last;
    this.last = now;
    if (!was || dt <= 0) return;
    const rate = (by: number, most: number) => clamp(by / dt, -most, most);
    const spin = rate(wrap(now.yaw - was.yaw), 5);
    const flat = Math.abs(face[1]) > 0.9 ? 0 : rate(wrap(now.face - was.face), 6);
    const rise = rate(now.at[1] - was.at[1], 2.5);
    loose.nod.pull(-rate(now.pitch - was.pitch, 5) * 0.12, dt);
    loose.shake.pull(flat * 0.11, dt);
    loose.roll.pull(rate(now.roll - was.roll, 5) * 0.1, dt);
    loose.rise.pull(-rise * 0.35, dt);
    loose.drift.pull(-rate(now.at[0] - was.at[0], 2) * 0.35 + spin * 0.05 + Math.cos(this.step) * 0.05 * this.going, dt);
    loose.flare.pull(Math.min(0.5, spin * spin * 0.05) - rise * 0.12, dt);
    loose.tail.pull(spin * 0.2, dt);
    loose.lift.pull(-rise * 0.5, dt);
  }

  private ears(dt: number, shown: Shown): void {
    if (this.clock > this.twitchAt) {
      this.twitchAt = this.clock + 1.6 + Math.random() * 5;
      this.twitching = 0;
      this.twitchSide = Math.random() < 0.5 ? 'L' : 'R';
    }
    this.twitching = Math.min(1, this.twitching + dt / 0.34);
    const flick = Math.sin(this.twitching * Math.PI * 2) * (1 - this.twitching) * 0.55;
    const { nod, rise, roll } = this.loose;
    const [back, up] = [Math.max(0, -shown.ears), Math.max(0, shown.ears)];
    for (const [side, sign] of [['L', -1], ['R', 1]] as const) {
      const t = this.clock;
      // They turn towards what there is to hear, each a little on its own, and prick up while speaking.
      const ear = this.bones[`ear${side}`];
      ear.rotation.set(
        -0.03 + drift(t * 0.6, sign * 4) * 0.05 + this.talking * 0.04 + back * 0.65 - up * 0.12 - nod.x * 0.25 - rise.x * 0.3,
        drift(t * 0.7, 2 + sign) * 0.16 * (1 - up) - sign * back * 0.5,
        (drift(t * 0.5, 7 + sign) * 0.05 + (side === this.twitchSide ? flick * 0.5 : 0)) * sign - sign * (back * 0.35 - rise.x * 0.06) + roll.x * 0.25,
      );
      if (side === this.twitchSide) ear.rotation.y += flick * sign;
    }
  }

  /** Loose hair hangs down whichever way the head is held, and comes after it. */
  private hair(): void {
    const { nod, shake, roll, rise } = this.loose;
    for (const [name, [low, high, side]] of Object.entries(SWINGS[this.who])) {
      const bone = this.bones[name];
      const down = turned(this.rig.place(bone.parent!.name).q.invert(), [0, -1, 0]);
      const ahead = Math.atan2(-down[2], Math.max(0.25, -down[1])) * 0.85 + nod.x + 0.02 * Math.sin(this.clock * 1.3) * (scenery.calm ? 0 : 1);
      const over = Math.atan2(down[0], Math.max(0.25, -down[1])) * 0.85 + shake.x + roll.x;
      // What falls slower than they do stands off.
      const off = name === 'hairL' ? -1 : name === 'hairR' ? 1 : 0;
      bone.rotation.set(clamp(ahead - (off ? 0 : Math.max(0, rise.x) * 0.5), low, high), 0, clamp(over + off * Math.max(0, rise.x) * 0.5, -side, side));
    }
  }

  /** The panels of a skirt go with the leg that is nearest: in front with the one further forward, behind with the one further back. */
  private skirt(speed: number): void {
    if (!this.bones.skirt0) return;
    const { rig, bones } = this;
    const { drift: late, flare } = this.loose;
    // Which way each leg goes, as the hips see it: forward, out, and how far the knee is bent.
    const [l, r] = SIDES.map(([side]) => {
      const thigh = bones[`thigh${side}`].quaternion;
      const a = turned(thigh, [0, -1, 0]);
      const b = turned(thigh.clone().multiply(bones[`shin${side}`].quaternion), [0, -1, 0]);
      const flat = Math.hypot(a[1], a[2]);
      const pitch = Math.atan2(-a[2], -a[1]) * ease(0, 0.35, flat);
      // A shin that goes across, as with crossed legs, takes less of the cloth with it.
      const knee = -Math.acos(clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1)) * (1 - 0.25 * Math.abs(b[0]));
      return { pitch, out: Math.atan2(a[0], flat), knee };
    });
    const puff = clamp(flare.x, -0.08, 0.45);
    for (let i = 0; i < PANELS; i++) {
      const a = (i / PANELS) * Math.PI * 2;
      const left = 0.5 + 0.5 * Math.sin(a);
      const ahead = Math.cos(a);
      const both = (x: number, y: number) => {
        const near = mix(y, x, left);
        return near + ((ahead > 0 ? Math.max(x, y) : Math.min(x, y)) - near) * Math.abs(ahead) * 0.9;
      };
      const thigh = both(l.pitch, r.pitch);
      const shin = mix(r.knee, l.knee, left);
      const bone = bones[`skirt${i}`];
      const up = Math.sin(clamp(thigh, 0, 1.5));
      const at = add(rig.restOf(`skirt${i}`), [-Math.sin(a) * up * 0.03, -SINKS[this.who] * Math.max(0, ahead) * up, 0]);
      bone.position.set(...at);
      bone.rotation.set(thigh * 0.94 + ahead * puff, 0, mix(r.out, l.out, left) * 0.9 + late.x * 0.6 - Math.sin(a) * puff);
      bones[`hem${i}`].rotation.set(ahead > 0 ? shin * 0.8 : shin * 0.9 - Math.min(0, thigh) * 0.1, 0, late.x + Math.sin(this.clock * 1.1 + a) * 0.006 * (1 + speed));
    }
  }

  override dispose(): void {
    if (this.held.basket?.parent) {
      for (const t of THINGS) { (this.held[t].material as THREE.Material).dispose(); this.held[t].removeFromParent(); }
      giveBackThings();
    }
    super.dispose();
  }
}
