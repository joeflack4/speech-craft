import * as THREE from 'three';
import { hash } from '@speech-craft/shared';
import { Dome, disc } from './dome';
import { look } from './look';

const NIGHT = new THREE.Color(0x0b1030);
const DAY = new THREE.Color(0x8cc4ff);
const DUSK = new THREE.Color(0xf0946a);
const OVERCAST = new THREE.Color(0x8b96ac);
const FLASH = new THREE.Color(0xd9dcff);
// The dome's colours: straight up, and along the ground.
const DAY_UP = new THREE.Color(0x5c9cf2);
const DAY_LOW = new THREE.Color(0xbfe0ff);
const NIGHT_UP = new THREE.Color(0x060a22);
const NIGHT_LOW = new THREE.Color(0x1c2650);
const DAWN_UP = new THREE.Color(0x7a78c4);
const DAWN_LOW = new THREE.Color(0xffb58c);
const EVENING_UP = new THREE.Color(0x6a58a6);
const EVENING_LOW = new THREE.Color(0xff9e6e);
const CLOUD = new THREE.Color(0xffffff);
const CLOUD_SHADE = new THREE.Color(0xd3ddf2);
const RAIN_CLOUD = new THREE.Color(0xc3cbdc);
const STORM_CLOUD = new THREE.Color(0x767d96);
const SUNLIGHT = new THREE.Color(0xfff2d6);
const LOW_SUNLIGHT = new THREE.Color(0xffb46a);
/** Set by the weather: how grey the sky is, a soft brightening, how much it is raining and storming, each 0 to 1. */
export const skyWeather = { gloom: 0, flash: 0, wet: 0, storm: 0 };

/** How far real shadows reach round the player, and how many dots their picture has each way. */
const SHADE_REACH = 44;
const SHADE_DOTS = 2048;

function makeStars(): THREE.Points {
  const positions: number[] = [];
  for (let i = 0; i < 500; i++) {
    const angle = hash(71, i) * Math.PI * 2;
    const up = 0.08 + hash(72, i) * 0.92;
    const flat = Math.sqrt(1 - up * up);
    positions.push(Math.cos(angle) * flat * 320, up * 320, Math.sin(angle) * flat * 320);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const stars = new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0xfff6d5, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  stars.visible = false;
  stars.frustumCulled = false;
  return stars;
}

export class Sky {
  private sun = new THREE.DirectionalLight(0xfff2d6, 1.5);
  private hemi = new THREE.HemisphereLight(0xcfe6ff, 0x8a7a66, 1.6);
  private sunDisc = new THREE.Mesh(new THREE.PlaneGeometry(22, 22), new THREE.MeshBasicMaterial({ color: 0xfff1a8, fog: false }));
  private moonDisc = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshBasicMaterial({ color: 0xdfe6ff, fog: false }));
  private dome = new Dome();
  /** The square sun and moon of Low, and the round ones. */
  private faces?: { sun: [THREE.MeshBasicMaterial, THREE.MeshBasicMaterial]; moon: [THREE.MeshBasicMaterial, THREE.MeshBasicMaterial] };
  private stars = makeStars();
  private colour = new THREE.Color();
  private fog = new THREE.Fog(0x8cc4ff, 40, 100);
  private clear = { near: 40, far: 100 };
  /** So far underground that no sky can show, and none need be drawn. */
  under = false;
  private mix = new THREE.Color();
  private dir = new THREE.Vector3();
  private right = new THREE.Vector3();
  private up = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    scene.add(this.sun, this.sun.target, this.hemi, this.sunDisc, this.moonDisc, this.stars, this.dome.mesh);
    this.dome.veil(this.stars.material as THREE.Material);
    scene.fog = this.fog;
    scene.background = this.colour;
    this.colour.copy(DAY);
    this.sunDisc.position.y = this.moonDisc.position.y = -9999; // until the first update
    const shadow = this.sun.shadow;
    shadow.mapSize.set(SHADE_DOTS, SHADE_DOTS);
    Object.assign(shadow.camera, { left: -SHADE_REACH, right: SHADE_REACH, top: SHADE_REACH, bottom: -SHADE_REACH, near: 1, far: 220 });
    shadow.bias = -0.0004;
    shadow.normalBias = 0.05;
    shadow.radius = 2;
  }

  setDistance(chunks: number): void {
    this.clear = { near: chunks * 16 * 0.55, far: chunks * 16 * 0.98 };
  }

  /** Real sun shadows, for High. Every material has to be made again when they come or go. */
  shadows(renderer: THREE.WebGLRenderer, scene: THREE.Scene, on: boolean): void {
    if (renderer.shadowMap.enabled === on) return;
    renderer.shadowMap.enabled = this.sun.castShadow = on;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    scene.traverse((o) => {
      const material = (o as THREE.Mesh).material;
      for (const m of Array.isArray(material) ? material : material ? [material] : []) m.needsUpdate = true;
    });
  }

  /** t: 0 midnight, 0.25 sunrise, 0.5 noon, 0.75 sunset. */
  update(t: number, around: THREE.Vector3): void {
    const angle = (t - 0.25) * Math.PI * 2;
    const height = Math.sin(angle);
    const day = THREE.MathUtils.clamp(height * 3 + 0.4, 0, 1);
    const twilight = Math.max(0, 1 - Math.abs(height) * 3.5);
    const morning = Math.cos(angle) > 0;
    const { gloom, flash, wet, storm } = skyWeather;
    const dim = 0.12 + 0.88 * day;
    const fancy = look.level !== 'low';
    /** A colour of this time of day, greyed by the weather. */
    const paint = (out: THREE.Color, night: THREE.Color, noon: THREE.Color, edge: THREE.Color, strength: number) =>
      out.copy(night).lerp(noon, day).lerp(edge, twilight * strength).lerp(this.mix.copy(OVERCAST).multiplyScalar(dim), gloom * 0.8).lerp(FLASH, flash * 0.3);

    const { uniforms } = this.dome;
    if (fancy) {
      paint(uniforms.horizon.value, NIGHT_LOW, DAY_LOW, morning ? DAWN_LOW : EVENING_LOW, 0.95);
      paint(uniforms.zenith.value, NIGHT_UP, DAY_UP, morning ? DAWN_UP : EVENING_UP, 0.7);
      this.colour.copy(uniforms.horizon.value);
    } else paint(this.colour, NIGHT, DAY, DUSK, 0.75);
    this.fog.color.copy(this.colour);
    this.fog.near = this.clear.near * (1 - 0.45 * gloom);
    this.fog.far = this.clear.far * (1 - 0.1 * gloom);
    this.sun.intensity = 1.5 * day * (1 - 0.6 * gloom);
    this.sun.color.copy(SUNLIGHT).lerp(LOW_SUNLIGHT, twilight);
    this.hemi.intensity = (0.8 + 0.9 * day) * (1 - 0.1 * gloom) + 0.4 * flash; // nights stay readable for young players

    // With real shadows, more of the light comes from the sun, so that they can be seen.
    if (this.sun.castShadow) {
      this.sun.intensity *= 1.35;
      this.hemi.intensity *= 1 - 0.18 * day;
    }

    // Shadows move in small steps, or their edges would crawl.
    const step = this.sun.castShadow ? Math.round(angle * 300) / 300 : angle;
    const dir = this.dir.set(Math.cos(step), Math.sin(step), 0.35).normalize();
    this.sun.target.position.copy(around);
    if (this.sun.castShadow) {
      // In whole dots of the shadow picture as the light sees them, so that they don't shimmer as you walk.
      const dot = (SHADE_REACH * 2) / SHADE_DOTS;
      const right = this.right.set(0, 1, 0).cross(dir).normalize();
      const up = this.up.copy(dir).cross(right);
      const [x, y] = [around.dot(right), around.dot(up)];
      this.sun.target.position.addScaledVector(right, Math.round(x / dot) * dot - x).addScaledVector(up, Math.round(y / dot) * dot - y);
      this.sun.shadow.intensity = THREE.MathUtils.smoothstep(height, 0.04, 0.25) * (1 - gloom);
    }
    this.sun.position.copy(this.sun.target.position).addScaledVector(dir, 90);

    this.dome.mesh.visible = fancy && !this.under;
    this.dome.veiled.value = fancy ? 1 : 0;
    this.faces ??= {
      sun: [this.sunDisc.material, this.dome.veil(disc('#ffe873', '#fff6b8', '255,214,120', false))],
      moon: [this.moonDisc.material, this.dome.veil(disc('#e6ecff', '#c3cbe8', '150,170,240', true))],
    };
    this.sunDisc.material = this.faces.sun[fancy ? 1 : 0];
    this.moonDisc.material = this.faces.moon[fancy ? 1 : 0];
    this.sunDisc.visible = this.moonDisc.visible = gloom < 0.35;
    // The pictures have room round the face for the halo. A low sun is bigger and more orange.
    this.sunDisc.scale.setScalar(fancy ? 2.6 + 0.6 * twilight : 1);
    this.moonDisc.scale.setScalar(fancy ? 3 : 1);
    if (fancy) {
      (this.faces.sun[1] as THREE.MeshBasicMaterial).color.copy(CLOUD).lerp(LOW_SUNLIGHT, twilight);
      for (const [, m] of [this.faces.sun, this.faces.moon]) m.opacity = 1 - THREE.MathUtils.smoothstep(gloom, 0.1, 0.35);
      this.dome.mesh.position.copy(around);
      this.dome.aim(dir);
      uniforms.glow.value.setHex(morning ? 0xff9a6a : 0xff7440).multiplyScalar(twilight * (1 - gloom) * 0.3).convertLinearToSRGB();
      uniforms.wet.value = wet;
      const cloud = (out: THREE.Color, fair: THREE.Color, rain: THREE.Color) =>
        out.copy(fair).lerp(uniforms.horizon.value, twilight * 0.55).lerp(rain, wet).lerp(STORM_CLOUD, storm)
          .multiplyScalar(day).add(this.mix.copy(uniforms.horizon.value).multiplyScalar((1 - day) * 1.35));
      cloud(uniforms.cloudLight.value, CLOUD, RAIN_CLOUD).convertLinearToSRGB();
      cloud(uniforms.cloudDark.value, CLOUD_SHADE, OVERCAST).convertLinearToSRGB();
      uniforms.horizon.value.convertLinearToSRGB();
      uniforms.zenith.value.convertLinearToSRGB();
    }
    this.sunDisc.position.copy(around).addScaledVector(dir, 300);
    this.moonDisc.position.copy(around).addScaledVector(dir, -300);
    this.sunDisc.lookAt(around);
    this.moonDisc.lookAt(around);
    this.stars.position.copy(around);
    (this.stars.material as THREE.PointsMaterial).opacity = (1 - day) * (1 - gloom);
    this.stars.visible = day < 0.95 && gloom < 0.9;
  }
}
