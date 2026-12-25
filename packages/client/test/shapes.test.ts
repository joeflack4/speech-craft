import { describe, expect, it } from 'vitest';
import { B, World, shapeId, toggled } from '@speech-craft/shared';
import { meshChunk } from '../src/mesher';
import { Player } from '../src/player';

/** A flat stone floor at y=50. The player starts at z=0.5 looking north (-z). */
function arena() {
  const world = new World(1);
  for (let x = -8; x <= 8; x++) for (let z = -8; z <= 8; z++) world.setBlock(x, 50, z, B.stone);
  const player = new Player(world);
  player.pos = [0.5, 51, 0.5];
  return { world, player };
}
const run = (player: Player, seconds: number, ...keys: string[]) => {
  for (let i = 0; i < seconds * 60; i++) player.update(1 / 60, new Set(keys));
};
const row = (world: World, y: number, z: number, block: number) => { for (let x = -8; x <= 8; x++) world.setBlock(x, y, z, block); };

describe('walking among shapes', () => {
  it('walks up stairs and slabs without leaving the ground', () => {
    const { world, player } = arena();
    row(world, 51, -2, B.wood_slab);
    row(world, 51, -3, B.stone);
    row(world, 52, -4, B.stone_stairs);
    row(world, 51, -4, B.stone);
    for (let z = -8; z <= -5; z++) row(world, 52, z, B.stone);
    let fastest = 0;
    for (let i = 0; i < 90; i++) {
      player.update(1 / 60, new Set(['KeyW']));
      fastest = Math.max(fastest, player.vel[1]);
    }
    expect(fastest).toBeLessThanOrEqual(0);
    expect(player.pos[2]).toBeLessThan(-4.5);
    expect(player.pos[1]).toBeCloseTo(53, 2);
  });
  it.each([['a closed door', B.door], ['a fence', B.fence], ['a shut gate', B.gate]])('is stopped by %s, even jumping', (_what, block) => {
    const { world, player } = arena();
    row(world, 51, -2, block);
    if (block === B.door) row(world, 52, -2, shapeId('door', 0, 1));
    run(player, 2, 'KeyW');
    run(player, 2, 'KeyW', 'Space');
    expect(player.pos[2]).toBeGreaterThan(-1.6);
  });
  it('passes an open door and an open gate', () => {
    for (const block of [toggled(B.door), toggled(B.gate)]) {
      const { world, player } = arena();
      for (const y of [51, 52]) { row(world, y, -2, B.brick); world.setBlock(0, y, -2, B.air); }
      world.setBlock(0, 51, -2, block);
      player.pos[0] = 0.56;
      run(player, 1.5, 'KeyW');
      expect(player.pos[2]).toBeLessThan(-3);
    }
  });
  it('climbs a ladder, holds with Shift and slides down', () => {
    const { world, player } = arena();
    for (let y = 51; y <= 55; y++) { world.setBlock(0, y, -3, B.stone); world.setBlock(0, y, -2, B.ladder); }
    run(player, 1.4, 'KeyW');
    expect(player.pos[1]).toBeGreaterThan(53);
    const at = player.pos[1];
    run(player, 1, 'ShiftLeft');
    expect(player.pos[1]).toBeCloseTo(at, 1);
    run(player, 0.5);
    expect(player.pos[1]).toBeLessThan(at - 0.5);
    expect(player.pos[1]).toBeGreaterThan(at - 1.2);
    // Up and over the top of the wall.
    run(player, 2.2, 'KeyW');
    expect(player.pos[2]).toBeLessThan(-2);
    expect(player.pos[1]).toBeGreaterThanOrEqual(51);
  });
  it('climbs with Space too', () => {
    const { world, player } = arena();
    for (let y = 51; y <= 55; y++) world.setBlock(0, y, 0, shapeId('ladder', 2));
    run(player, 1, 'Space');
    expect(player.pos[1]).toBeGreaterThan(53);
  });
  it('steps aside from a door that swung into it', () => {
    const { world, player } = arena();
    player.pos = [0.4, 51, 0.5];
    world.setBlock(0, 51, 0, toggled(B.door));
    run(player, 0.2);
    expect(player.pos[1]).toBeCloseTo(51, 2);
    expect(player.pos[0]).toBeGreaterThan(0.42);
  });
});

describe('drawing shapes', () => {
  const faces = (world: World, layer: 'solid' | 'cutout') => (meshChunk(world, 0, 0, undefined, undefined, false)[layer]?.indices.length ?? 0) / 6;
  it('draws each box, leaving out what a whole block hides', () => {
    const world = new World(5);
    const solid = faces(world, 'solid');
    world.setBlock(8, 60, 8, B.wood_slab);
    expect(faces(world, 'solid') - solid).toBe(6);
    world.setBlock(8, 59, 8, B.stone);
    // The stone's top still shows beside a shape; the slab's bottom is hidden.
    expect(faces(world, 'solid') - solid).toBe(11);
    const cutout = faces(world, 'cutout');
    world.setBlock(8, 62, 8, B.ladder);
    expect(faces(world, 'cutout') - cutout).toBe(1);
    world.setBlock(3, 62, 3, B.door);
    expect(faces(world, 'cutout') - cutout).toBe(7);
  });
});
