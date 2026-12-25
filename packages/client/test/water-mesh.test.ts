import { describe, expect, it } from 'vitest';
import { B, FALLING, waterHeight } from '@speech-craft/shared';
import { FACES } from '../src/mesher';
import { waterShape } from '../src/water-mesh';

const floor = (cells: Record<string, number>) => (x: number, y: number, z: number) => cells[`${x},${y},${z}`] ?? (y < 1 ? B.stone : B.air);
const top = FACES[3];
const heights = (face: { at: number[][] }) => face.at.map((p) => p[1]);
// A source at x 0 and water running east from it.
const run = floor({ '0,1,0': B.water, '1,1,0': 231, '2,1,0': 232, '3,1,0': 233 });
const shape = (get: typeof run, x: number, y = 1, z = 0) => waterShape(get, get(x, y, z), x, y, z);

describe('the shape of water', () => {
  it('leaves a source flat, as still water has always been', () => {
    const face = shape(run, 0).face(top.n, top.corners)!;
    expect(heights(face)).toEqual([0.86, 0.86, 0.86, 0.86]);
    expect(face.flow.every((f) => f[1] === 0)).toBe(true);
  });

  it('slopes down from the source, meets its neighbours, and says which way it runs', () => {
    const [a, b] = [shape(run, 1).face(top.n, top.corners)!, shape(run, 2).face(top.n, top.corners)!];
    const at = (face: typeof a, x: number) => face.at.filter((p) => p[0] === x).map((p) => p[1]);
    expect(at(a, 0)).toEqual([0.86, 0.86]);
    expect(at(a, 1)).toEqual(at(b, 0));
    expect(at(b, 1)[0]).toBeLessThan(at(b, 0)[0]);
    expect(b.flow[1][0]).toBeGreaterThan(0.9);
    // Nothing is drawn between two cells of water.
    expect(shape(run, 1).face(FACES[1].n, FACES[1].corners)).toBeUndefined();
  });

  it('is full height where it falls, and runs down', () => {
    const fall = floor({ '0,3,0': B.water, '0,2,0': FALLING, '0,1,0': FALLING });
    const face = shape(fall, 0, 1).face(FACES[0].n, FACES[0].corners)!;
    expect(Math.max(...heights(face))).toBe(1);
    expect(face.flow[0][1]).toBeLessThan(0);
    expect(waterHeight(235)).toBeLessThan(waterHeight(231));
  });
});
