/**
 * The sky above Low: a colour that pales toward the ground, a glow where the sun rises and sets, and drifting clouds. It
 * is drawn after the land, so only the sky that shows is worked out.
 */
import * as THREE from 'three';
import { HEIGHT } from '@speech-craft/shared';
import { cloudPicture } from './clouds';
import { drift } from './look';

/** How high the clouds are, and how much of the world one copy of their picture covers. */
const CLOUD_HEIGHT = HEIGHT + 30;
const CLOUD_SPAN = 420;

/** How thick the cloud is that is seen looking along `v`, a point of the sky 360 away, and how much of it can show. */
const CLOUDS = `
uniform float wet, drift;
uniform sampler2D puffs;
vec2 clouds(vec3 v) {
  // None below the horizon.
  float room = clamp(v.y * 0.012 - 0.15, 0.0, 1.0);
  if (room <= 0.0 || cameraPosition.y >= ${CLOUD_HEIGHT}.0) return vec2(0.0);
  vec2 at = (cameraPosition.xz + v.xz * ((${CLOUD_HEIGHT}.0 - cameraPosition.y) / v.y) + vec2(drift * 1.4, 0.0)) / ${CLOUD_SPAN}.0;
  vec2 both = texture2D(puffs, at).rg;
  float thick = mix(both.r, max(both.r, 0.35 + both.g), wet);
  return vec2(thick, clamp(thick * 2.9 - 0.6, 0.0, 1.0) * room * 0.93);
}
`;

// The colours are handed over as the screen has them, so that no pixel has to convert any.
const VERTEX = `
uniform vec3 horizon, zenith, glow, sunDir;
varying vec3 vDir;
varying vec3 vSky;
void main() {
  vDir = position;
  vec3 d = normalize(position);
  float up = max(d.y, 0.0);
  float near = max(dot(d, sunDir), 0.0);
  // Paler toward the ground, and warm round the sun while it is low.
  vSky = mix(horizon, zenith, sqrt(up)) + glow * near * near * near * (1.0 - smoothstep(0.0, 0.55, up)) * smoothstep(-0.02, 0.07, d.y);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT = `
uniform vec3 cloudLight, cloudDark;
varying vec3 vDir;
varying vec3 vSky;
${CLOUDS}
void main() {
  vec2 here = clouds(vDir);
  // Soft shade round the edges, bright in the middle.
  gl_FragColor = vec4(mix(vSky, mix(cloudDark, cloudLight, clamp(here.x * 1.7 - 0.6, 0.0, 1.0)), here.y), 1.0);
}
`;

/** A round sun or moon in a soft halo, drawn once. */
export function disc(face: string, shine: string, halo: string, craters: boolean): THREE.MeshBasicMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const soft = ctx.createRadialGradient(64, 64, 24, 64, 64, 63);
  soft.addColorStop(0, `rgba(${halo},0.45)`);
  soft.addColorStop(1, `rgba(${halo},0)`);
  ctx.fillStyle = soft;
  ctx.fillRect(0, 0, 128, 128);
  const round = (x: number, y: number, r: number, colour: string) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  round(64, 64, 30, face);
  if (craters) for (const [x, y, r] of [[75, 54, 9], [52, 71, 7], [68, 80, 5]]) round(x, y, r, shine);
  else round(59, 59, 22, shine);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false });
}

export class Dome {
  readonly uniforms = {
    horizon: { value: new THREE.Color() }, zenith: { value: new THREE.Color() }, glow: { value: new THREE.Color() },
    cloudLight: { value: new THREE.Color() }, cloudDark: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3(0, 1, 0) }, wet: { value: 0 }, drift,
    puffs: { value: null as THREE.Texture | null },
  };
  // Only the half above the horizon: below it the background has the horizon's colour, and costs nothing.
  readonly mesh = new THREE.Mesh(new THREE.SphereGeometry(360, 40, 12, 0, Math.PI * 2, 0, Math.PI * 0.51), new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.BackSide, depthWrite: false }));

  /** 0 where there are no clouds of the dome's to hide behind, as on Low. */
  readonly veiled = { value: 0 };

  constructor() {
    this.mesh.renderOrder = 1;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** Lets the clouds pass in front of the sun, the moon or the stars, which are drawn after the dome. */
  veil<M extends THREE.Material>(material: M): M {
    const { puffs, wet } = this.uniforms;
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { puffs, wet, drift, veiled: this.veiled });
      shader.vertexShader = `varying vec3 vFrom;\n${shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvFrom = (modelMatrix * vec4(transformed, 1.0)).xyz - cameraPosition;')}`;
      shader.fragmentShader = `varying vec3 vFrom;\nuniform float veiled;\n${CLOUDS}${shader.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\nif (veiled > 0.5) gl_FragColor.a *= 1.0 - clouds(normalize(vFrom) * 360.0).y;')}`;
    };
    material.customProgramCacheKey = () => 'veiled';
    return material;
  }

  /** `dir` is toward the sun. */
  aim(dir: THREE.Vector3): void {
    this.uniforms.puffs.value ??= cloudPicture();
    this.uniforms.sunDir.value.copy(dir);
  }
}
