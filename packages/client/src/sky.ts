import * as THREE from 'three';
import { hash } from '@speech-craft/shared';

const NIGHT = new THREE.Color(0x0b1030);
const DAY = new THREE.Color(0x8cc4ff);
const DUSK = new THREE.Color(0xf0946a);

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
  private stars = makeStars();
  private colour = new THREE.Color();
  private fog = new THREE.Fog(0x8cc4ff, 40, 100);

  constructor(scene: THREE.Scene) {
    scene.add(this.sun, this.sun.target, this.hemi, this.sunDisc, this.moonDisc, this.stars);
    scene.fog = this.fog;
    scene.background = this.colour;
    this.colour.copy(DAY);
    this.sunDisc.position.y = this.moonDisc.position.y = -9999; // until the first update
  }

  setDistance(chunks: number): void {
    this.fog.near = chunks * 16 * 0.55;
    this.fog.far = chunks * 16 * 0.98;
  }

  /** t: 0 midnight, 0.25 sunrise, 0.5 noon, 0.75 sunset. */
  update(t: number, around: THREE.Vector3): void {
    const angle = (t - 0.25) * Math.PI * 2;
    const height = Math.sin(angle);
    const day = THREE.MathUtils.clamp(height * 3 + 0.4, 0, 1);
    this.colour.copy(NIGHT).lerp(DAY, day).lerp(DUSK, Math.max(0, 1 - Math.abs(height) * 4) * 0.75);
    this.fog.color.copy(this.colour);
    this.sun.intensity = 1.5 * day;
    this.hemi.intensity = 0.8 + 0.9 * day; // nights stay readable for young players
    const dir = new THREE.Vector3(Math.cos(angle), height, 0.35).normalize();
    this.sun.position.copy(around).addScaledVector(dir, 80);
    this.sun.target.position.copy(around);
    this.sunDisc.position.copy(around).addScaledVector(dir, 300);
    this.moonDisc.position.copy(around).addScaledVector(dir, -300);
    this.stars.position.copy(around);
    (this.stars.material as THREE.PointsMaterial).opacity = 1 - day;
    this.stars.visible = day < 0.95;
    this.sunDisc.lookAt(around);
    this.moonDisc.lookAt(around);
  }
}
