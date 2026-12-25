import { isLeaves, isLog } from './blocks';
import type { Vec3 } from './types';

type Get = (x: number, y: number, z: number) => number;

const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
const FACES: Vec3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

export interface DetectedTree {
  cells: [number, number, number, number][]; // x, y, z, block
  /** Lowest trunk block. */
  root: Vec3;
}

function findLog(get: Get, start: Vec3): Vec3 | null {
  const queue: [Vec3, number][] = [[start, 0]];
  const seen = new Set([key(...start)]);
  for (let i = 0; i < queue.length && i < 600; i++) {
    const [p, d] = queue[i];
    if (isLog(get(...p))) return p;
    if (d >= 6) continue;
    for (const f of FACES) {
      const n: Vec3 = [p[0] + f[0], p[1] + f[1], p[2] + f[2]];
      if (seen.has(key(...n))) continue;
      seen.add(key(...n));
      const b = get(...n);
      if (isLog(b) || isLeaves(b)) queue.push([n, d + 1]);
    }
  }
  return null;
}

/** Flood-fill the tree containing the block at `start` (a log or leaf). Returns null if it is not a tree. */
export function detectTree(get: Get, start: Vec3): DetectedTree | null {
  const first = get(...start);
  if (!isLog(first) && !isLeaves(first)) return null;
  const log = findLog(get, start);
  if (!log) return null;

  // Trunk: logs touching logs (including diagonals).
  const wood = get(...log);
  const logs: Vec3[] = [log];
  const seen = new Set([key(...log)]);
  for (let i = 0; i < logs.length && logs.length < 200; i++) {
    const [x, y, z] = logs[i];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const n: Vec3 = [x + dx, y + dy, z + dz];
      if (seen.has(key(...n)) || get(...n) !== wood) continue;
      seen.add(key(...n));
      logs.push(n);
    }
  }
  const root = logs.reduce((a, b) => (b[1] < a[1] ? b : a));

  // Canopy: leaves reachable from the trunk, not too far sideways (so neighbours stay put).
  const reach = Math.min(7, 3 + Math.floor(logs.length / 8));
  const leaves: Vec3[] = [];
  const queue: Vec3[] = [...logs];
  for (let i = 0; i < queue.length && leaves.length < 1500; i++) {
    const p = queue[i];
    for (const f of FACES) {
      const n: Vec3 = [p[0] + f[0], p[1] + f[1], p[2] + f[2]];
      if (seen.has(key(...n)) || !isLeaves(get(...n))) continue;
      if (!logs.some((l) => Math.abs(l[0] - n[0]) <= reach && Math.abs(l[2] - n[2]) <= reach)) continue;
      seen.add(key(...n));
      leaves.push(n);
      queue.push(n);
    }
  }
  if (leaves.length === 0) return null; // a bare pile of logs is probably something a player built

  return {
    root,
    cells: [
      ...logs.map((p): [number, number, number, number] => [...p, wood]),
      ...leaves.map((p): [number, number, number, number] => [...p, get(...p)]),
    ],
  };
}
