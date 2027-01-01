/**
 * How an inked drawing takes the light. Each thing has one colour and one hard shadow, which falls from the upper left of
 * the picture wherever the sun is, and black where it is deepest, with the strokes of a brush at its edge. The sun, the
 * sky and the lamps only make the whole drawing lighter or darker.
 */
import * as THREE from 'three';

type Before = THREE.Material['onBeforeCompile'];
/** Counts up now and then, and the lines are drawn anew, a little differently. */
export interface Hand { redrawn: { value: number } }

const VERTEX = `
  attribute vec3 shadeN;
  attribute vec2 ink;
  varying vec3 vShade;
  varying vec2 vInk;
  uniform float redrawn;
  float rough(vec3 p) { return sin(p.x * 61.0 + redrawn * 1.7) * sin(p.y * 47.0 + redrawn * 2.9) + 0.6 * sin(p.z * 53.0 + p.y * 23.0 + redrawn); }
`;
const SHADE = `
  vInk = ink;
  vec4 shadeTurned = vec4(shadeN, 0.0);
  #ifdef USE_SKINNING
    shadeTurned = skinMatrix * shadeTurned;
  #endif
  vShade = normalMatrix * shadeTurned.xyz;
`;
/** The line is a shell a little bigger than the body, seen from inside. How much bigger depends on where the brush pressed. */
const LINE = `
  vec3 away = normalize(normalMatrix * objectNormal);
  float far = -mvPosition.z;
  float press = ink.x * (1.0 + 0.5 * smoothstep(-0.2, 0.9, dot(away.xy, vec2(0.45, -0.75)))) * (1.0 + 0.28 * rough(position));
  // The same on the screen from near and far, but never a thread nor a rope.
  float thick = clamp(far * 0.0038 / projectionMatrix[1][1] * 1.3, 0.0021, 0.0085) * press;
  mvPosition.xy += away.xy / max(length(away.xy), 0.25) * thick;
  mvPosition.z -= 0.0015;
  gl_Position = projectionMatrix * mvPosition;
`;
const FRAGMENT = `
  varying vec3 vShade;
  varying vec2 vInk;
  float chance(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  /** Strokes that lie side by side across \`at\`, each of its own length. */
  float strokes(float at) {
    float cell = floor(at);
    float in1 = abs(fract(at) - 0.5) * 2.0;
    return (1.0 - in1) * (0.35 + 0.65 * chance(cell));
  }
`;
/** All the light there is, as if it came from everywhere: what it shines on is flat paper. */
const PAPER = `
  vec3 day = ambientLightColor;
  #if NUM_HEMI_LIGHTS > 0
    day += mix(hemisphereLights[0].groundColor, hemisphereLights[0].skyColor, 0.72);
  #endif
  #if NUM_DIR_LIGHTS > 0
    day += directionalLights[0].color * 0.8;
  #endif
  day *= RECIPROCAL_PI * 1.3;
  // Half of its tint: paper by a low sun is still paper.
  day = mix(vec3(dot(day, vec3(0.3, 0.55, 0.15))), day, 0.5);
  day = min(day, vec3(1.0));
`;

export class InkMaterial extends THREE.MeshLambertMaterial {
  constructor(map: THREE.Texture, private readonly part: 'body' | 'line' | 'face' | 'veil', private readonly hand: Hand, private readonly pull = 0) {
    super({ map });
    let more: Before | undefined;
    let key = () => '';
    if (part === 'line') this.side = THREE.BackSide;
    // light.ts sets `onBeforeCompile` to put the light of cells on. Here that adds to what is there.
    Object.defineProperty(this, 'onBeforeCompile', {
      get: (): Before => (shader, renderer) => { this.ink(shader); more?.call(this, shader, renderer); },
      set: (f: Before) => { more = f; },
    });
    Object.defineProperty(this, 'customProgramCacheKey', { get: () => () => `ink-${part}-${pull}-${key()}`, set: (f: () => string) => { key = f; } });
  }

  private ink(shader: Parameters<Before>[0]): void {
    shader.uniforms.redrawn = this.hand.redrawn;
    const body = this.part === 'body';
    const line = this.part === 'line';
    shader.vertexShader = (body || line ? VERTEX : '') + shader.vertexShader
      .replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>\n${body || line ? SHADE : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${line ? LINE : ''}${this.pull ? `
        // Nearer than it is, for the depth alone: eyes show through the hair in front of them.
        vec4 nearer = projectionMatrix * (mvPosition + vec4(0.0, 0.0, ${this.pull.toFixed(3)}, 0.0));
        gl_Position.z = nearer.z / nearer.w * gl_Position.w;` : ''}`);
    const colour = body ? `
      vec3 n = normalize(vShade);
      float lit = dot(n, normalize(vec3(-0.42, 0.62, 0.66)));
      float hair = step(0.5, vInk.y) * step(vInk.y, 1.5);
      float skin = step(1.5, vInk.y) * step(vInk.y, 2.5);
      float leather = step(2.5, vInk.y);
      vec2 at = vMapUv * INK_SHEET;
      float side = mix(at.y * 120.0 + at.x * 30.0, at.x * 130.0, hair);
      float fine = fwidth(side);
      // From far away the strokes run together, so they fade into their middle.
      float stroke = mix(strokes(side), 0.33, smoothstep(0.35, 0.9, fine));
      float edge = lit + 0.10 * stroke * (1.0 - skin) - mix(0.27, 0.03, skin) + 0.07 * hair;
      float w = max(fwidth(lit), 0.004);
      float shadow = 1.0 - smoothstep(-w, w, edge);
      vec3 flatColour = diffuseColor.rgb;
      vec3 deep = flatColour * mix(mix(vec3(0.50, 0.47, 0.56), vec3(0.72, 0.52, 0.47), skin), vec3(0.48, 0.43, 0.52), hair);
      diffuseColor.rgb = mix(flatColour, deep, shadow);
      float black = lit + 0.62 * stroke + mix(0.30, 0.2, leather) + 0.15 * hair + 2.0 * skin;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.007, 0.006, 0.006), 1.0 - smoothstep(-0.03, 0.03, black));
    ` : line ? `
      diffuseColor.rgb = vec3(0.006, 0.005, 0.005);
    ` : '';
    shader.fragmentShader = (body ? FRAGMENT : '') + shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>\n${this.part === 'veil' ? 'diffuseColor.a *= 0.62;' : ''}`)
      .replace('#include <opaque_fragment>', `${colour.replace('INK_SHEET', 'vec2(2.7)')}\n${PAPER}\noutgoingLight = diffuseColor.rgb * day;\n#include <opaque_fragment>`);
  }
}
