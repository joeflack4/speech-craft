import { describe, expect, it } from 'vitest';
import { B, World } from '@speech-craft/shared';
import { Player } from '../src/player';

/** A flat stone floor at y=50, well above any terrain. */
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

describe('player movement', () => {
  it('stands, walks and jumps', () => {
    const { player } = arena();
    run(player, 0.5);
    expect(player.pos[1]).toBeCloseTo(51, 2);
    run(player, 1, 'KeyW');
    expect(player.pos[2]).toBeLessThan(-3);
    run(player, 0.2, 'Space');
    expect(player.pos[1]).toBeGreaterThan(52);
    run(player, 1);
    expect(player.pos[1]).toBeCloseTo(51, 2);
  });
  it('is stopped by walls but steps up single blocks', () => {
    const { world, player } = arena();
    for (let x = -2; x <= 2; x++) for (const y of [51, 52]) world.setBlock(x, y, -4, B.brick);
    run(player, 2, 'KeyW');
    expect(player.pos[2]).toBeGreaterThan(-3);
    for (let x = -2; x <= 2; x++) world.setBlock(x, 52, -4, B.air);
    run(player, 2, 'KeyW');
    expect(player.pos[2]).toBeLessThan(-3.5);
  });
  it('stops flying when it comes down onto something, and then falls with it', () => {
    const { world, player } = arena();
    player.flying = true;
    run(player, 0.3, 'Space');
    run(player, 2, 'ShiftLeft');
    expect(player.flying).toBe(false);
    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) world.setBlock(x, 50, z, B.air);
    run(player, 0.3);
    expect(player.pos[1]).toBeLessThan(50);
  });
  it('settles at once where no frames are drawn, unless flying', () => {
    const { world, player } = arena();
    for (let x = -8; x <= 8; x++) for (let z = -8; z <= 8; z++) world.setBlock(x, 45, z, B.stone);
    player.settle();
    expect(player.pos[1]).toBeCloseTo(51, 2);
    world.setBlock(0, 50, 0, B.air);
    player.settle();
    expect(player.pos[1]).toBeCloseTo(46, 2);
    player.flying = true;
    player.pos = [0.5, 49, 0.5];
    player.settle();
    expect(player.pos[1]).toBe(49);
  });
  it('flies and is lifted out of blocks built around it', () => {
    const { world, player } = arena();
    player.flying = true;
    run(player, 0.5, 'Space');
    expect(player.pos[1]).toBeGreaterThan(54);
    player.flying = false;
    player.pos = [0.5, 51, 0.5];
    world.setBlock(0, 51, 0, B.brick);
    run(player, 0.1);
    expect(player.pos[1]).toBeGreaterThanOrEqual(52);
  });
});
