/** Our own puffy clouds, drawn once: fair weather ones in red, and the thick cover of rain in green. */
import * as THREE from 'three';
import { hash } from '@speech-craft/shared';

export function cloudPicture(): THREE.CanvasTexture {
  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, S, S);
  ctx.globalCompositeOperation = 'lighter';
  /** A round, soft-edged puff that wraps round the edges, so that the picture joins itself. */
  const puff = (colour: string, x: number, y: number, r: number, strength: number) => {
    for (const dx of [-S, 0, S]) {
      for (const dy of [-S, 0, S]) {
        const soft = ctx.createRadialGradient(x + dx, y + dy, r * 0.7, x + dx, y + dy, r);
        soft.addColorStop(0, `rgba(${colour},${strength})`);
        soft.addColorStop(1, `rgba(${colour},0)`);
        ctx.fillStyle = soft;
        ctx.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
      }
    }
  };
  // Heaps: round puffs crowded about a middle, big ones inside and small ones round the edge, so the outline is bumpy.
  for (let i = 0; i < 12; i++) {
    const x = ((i % 4) + 0.1 + hash(81, i) * 0.8) * (S / 4);
    const y = (Math.floor(i / 4) + 0.1 + hash(82, i) * 0.8) * (S / 3);
    const size = 7 + hash(83, i) * 8;
    puff('255,0,0', x, y, size * 1.5, 0.9);
    for (let k = 0; k < 8; k++) {
      const turn = (k / 8 + hash(84, i, k) * 0.1) * Math.PI * 2;
      puff('255,0,0', x + Math.cos(turn) * size * 1.45, y + Math.sin(turn) * size * 0.95, size * (0.45 + hash(85, i, k) * 0.5), 0.7);
    }
  }
  for (let i = 0; i < 110; i++) puff('0,255,0', hash(86, i) * S, hash(87, i) * S, 16 + hash(88, i) * 26, 0.2 + hash(89, i) * 0.3);
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  // Smaller copies to pick from would cost a weak computer more than all the rest of the sky.
  map.minFilter = THREE.LinearFilter;
  map.generateMipmaps = false;
  return map;
}
