import { describe, expect, it } from 'vitest';
import {
  B, BLOCKS, BLOCK_LIST, SHAPE_FAMILIES, World, allItems, blockBoxes, blockDrops, bumpBoxes, canCraft, closedForm, craftRecipe,
  fenceJoins, generateStructure, isOpaque, isSolid, itemDef, placement, raycast, shapeId, toggled, type Edit, type Vec3,
} from '../src';

const shaped = BLOCK_LIST.filter((b) => b.shape);

describe('shaped blocks', () => {
  it('keep their ids for good', () => {
    expect([B.door, B.ladder, B.wood_stairs, B.stone_stairs, B.wood_slab, B.stone_slab, B.fence, B.gate, B.trapdoor])
      .toEqual([100, 116, 120, 128, 136, 138, 140, 141, 149]);
    expect([0, 1, 2, 3, 4].map((facing) => shapeId('torch', facing))).toEqual([21, 22, 23, 24, 25]);
    expect(B.torch).toBe(21);
    expect(shapeId('door', 3, 1, 1)).toBe(115);
    expect(shapeId('trapdoor', 3, 1, 1)).toBe(164);
    expect(shaped.map((b) => b.id)).toEqual([21, 22, 23, 24, 25, ...Array.from({ length: 65 }, (_, i) => 100 + i)]);
    for (const b of shaped) expect(shapeId(b.shape!.family, b.shape!.facing, b.shape!.half, b.shape!.open)).toBe(b.id);
  });
  it('are one item for each family, which is what they drop', () => {
    const items = allItems().filter((i) => i.block !== undefined && BLOCKS[i.block].shape);
    expect(items.map((i) => i.id)).toEqual(Object.keys(SHAPE_FAMILIES));
    for (const b of shaped) {
      expect(blockDrops(b.id, { id: 'p', name: 'p', stack: 1, tool: { kind: 'pickaxe', tier: 1, speed: 2, damage: 2, uses: 1 } }))
        .toEqual([{ item: b.shape!.family, count: 1 }]);
      expect(b.dig?.seconds).toBeGreaterThan(0);
      expect(isSolid(b.id) || isOpaque(b.id)).toBe(false);
    }
    for (const id of Object.keys(SHAPE_FAMILIES)) {
      const recipe = craftRecipe(id)!;
      expect(recipe.output.item).toBe(id);
      expect(itemDef(id)).toBeDefined();
      expect(canCraft(recipe, recipe.inputs)).toBe(true);
    }
  });
  it('have boxes inside their cell, except what stops a jump', () => {
    for (const b of shaped) for (const box of blockBoxes(b.id, 15)) for (const v of box) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
    expect(blockBoxes(B.stone)).toEqual([[0, 0, 0, 1, 1, 1]]);
    expect(bumpBoxes(B.fence)[0][4]).toBe(1.5);
    expect(bumpBoxes(B.gate)[0][4]).toBe(1.5);
    expect(bumpBoxes(toggled(B.gate))).toEqual([]);
    expect(bumpBoxes(B.ladder)).toEqual([]);
    expect(bumpBoxes(B.flower)).toEqual([]);
    // A door placed looking north is on the near (south) side of its cell; turned east, on the west side.
    expect(blockBoxes(B.door)).toEqual([[0, 0, 0.875, 1, 1, 1]]);
    expect(blockBoxes(shapeId('door', 1))).toEqual([[0, 0, 0, 0.125, 1, 1]]);
    // Stairs looking north are high on the north side.
    expect(blockBoxes(B.wood_stairs)[1]).toEqual([0, 0.5, 0, 1, 1, 0.5]);
  });
  it('opens and shuts', () => {
    for (const b of shaped.filter((s) => SHAPE_FAMILIES[s.shape!.family].opens === 2)) {
      expect(toggled(toggled(b.id))).toBe(b.id);
      expect(closedForm(toggled(b.id))).toBe(closedForm(b.id));
    }
    expect(closedForm(B.stone)).toBe(B.stone);
  });
  it('joins fences to fences, walls and gates in line', () => {
    const at = new Map([['1,0,0', B.fence], ['-1,0,0', B.stone], ['0,0,1', B.gate], ['0,0,-1', B.door]]);
    const get = (x: number, y: number, z: number) => at.get(`${x},${y},${z}`) ?? B.air;
    // East and west, but not the gate (which runs east to west) or the door.
    expect(fenceJoins(get, B.fence, 0, 0, 0)).toBe(2 | 8);
    at.set('0,0,1', shapeId('gate', 1));
    expect(fenceJoins(get, B.fence, 0, 0, 0)).toBe(2 | 4 | 8);
  });
});

function floor() {
  const world = new World(1);
  for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) world.setBlock(x, 50, z, B.stone);
  return world;
}
const get = (w: World) => (x: number, y: number, z: number) => w.getBlock(x, y, z);

describe('placing', () => {
  const onFloor = { block: [0, 50, -2] as Vec3, adjacent: [0, 51, -2] as Vec3, point: [0.5, 51, -1.5] as Vec3 };
  it('faces the way the player does', () => {
    const world = floor();
    (['n', 'e', 's', 'w'] as const).forEach((facing, i) => {
      for (const item of [B.wood_stairs, B.stone_stairs, B.gate, B.trapdoor, B.door]) {
        const placed = placement(get(world), item, facing, onFloor) as Edit[];
        expect(BLOCKS[placed[0][3]].shape).toMatchObject({ facing: i, half: 0, open: 0 });
      }
    });
    expect(placement(get(world), B.door, 'e', onFloor)).toEqual([[0, 51, -2, 101], [0, 52, -2, 105]]);
    expect(placement(get(world), B.stone, 'e', onFloor)).toEqual([[0, 51, -2, B.stone]]);
  });
  it('goes high or low by where you aim', () => {
    const world = floor();
    const side = (y: number) => ({ block: [0, 51, -3] as Vec3, adjacent: [0, 51, -2] as Vec3, point: [0.5, y, -2] as Vec3 });
    for (const item of [B.wood_slab, B.stone_stairs, B.trapdoor]) {
      expect(BLOCKS[(placement(get(world), item, 'n', side(51.2)) as Edit[])[0][3]].shape!.half).toBe(0);
      expect(BLOCKS[(placement(get(world), item, 'n', side(51.8)) as Edit[])[0][3]].shape!.half).toBe(1);
    }
  });
  it('needs a floor for a door, a wall for a ladder, and space', () => {
    const world = floor();
    expect(placement(get(world), B.ladder, 'n', onFloor)).toMatch(/wall/);
    world.setBlock(1, 51, -2, B.brick);
    // The clicked wall wins over the way the player is turned.
    const onWall = { block: [1, 51, -2] as Vec3, adjacent: [0, 51, -2] as Vec3, point: [1, 51.5, -1.5] as Vec3 };
    expect(placement(get(world), B.ladder, 'n', onWall)).toEqual([[0, 51, -2, shapeId('ladder', 1)]]);
    world.setBlock(0, 52, -2, B.brick);
    expect(placement(get(world), B.door, 'n', onFloor)).toMatch(/two blocks/);
    world.setBlock(0, 51, -2, B.fence);
    expect(placement(get(world), B.stone, 'n', onFloor)).toBe('');
    expect(placement(get(world), B.door, 'n', { block: [0, 54, 0], adjacent: [0, 55, 0], point: [0, 55, 0] })).toMatch(/floor/);
  });
});

describe('aiming', () => {
  const world = floor();
  world.setBlock(0, 51, -2, B.door);
  world.setBlock(0, 51, -4, B.brick);
  const eye: Vec3 = [0.5, 51.6, 0.5];
  it('hits a closed door, and passes an open one', () => {
    expect(raycast(world, eye, [0, 0, -1], 8)).toMatchObject({ block: [0, 51, -2], adjacent: [0, 51, -1] });
    world.setBlock(0, 51, -2, toggled(B.door));
    expect(raycast(world, eye, [0, 0, -1], 8)).toMatchObject({ block: [0, 51, -4], adjacent: [0, 51, -3], point: [0.5, 51.6, -3] });
  });
  it('passes between the rails and over a slab', () => {
    world.setBlock(0, 51, -2, B.fence);
    expect(raycast(world, [0.9, 51.6, 0.5], [0, 0, -1], 8)!.block).toEqual([0, 51, -4]);
    expect(raycast(world, eye, [0, 0, -1], 8)!.block).toEqual([0, 51, -2]);
    world.setBlock(0, 51, -2, B.wood_slab);
    expect(raycast(world, eye, [0, 0, -1], 8)!.block).toEqual([0, 51, -4]);
    // Down onto its top: what goes there sits in the cell above.
    expect(raycast(world, [0.5, 53, -1.5], [0, -1, 0], 8)).toMatchObject({ block: [0, 51, -2], adjacent: [0, 52, -2], point: [0.5, 51.5, -1.5] });
  });
  it('stops at its range', () => {
    expect(raycast(world, [0.5, 51.2, 3], [0, 0, -1], 3)).toBeNull();
  });
});

describe('Pip builds with them', () => {
  const env = { get: (_x: number, y: number, _z: number) => (y <= 30 ? B.grass : B.air), ground: () => 30 };
  const build = (kind: Parameters<typeof generateStructure>[0], facing: 'n' | 'e' | 's' | 'w', material = 'auto' as const) =>
    generateStructure(kind, env, { x: 0, z: 0, facing, size: 3, material, seed: 1 });
  const families = (cells: Edit[], family: string) => cells.filter((c) => BLOCKS[c[3]].shape?.family === family);
  it.each(['house', 'cabin', 'tower', 'lighthouse', 'igloo', 'pyramid', 'treehouse'] as const)('gives a %s a door on a floor, facing the player', (kind) => {
    (['n', 'e', 's', 'w'] as const).forEach((facing, i) => {
      const cells = build(kind, facing);
      const [low, high] = families(cells, 'door').sort((a, b) => a[1] - b[1]);
      expect(families(cells, 'door')).toHaveLength(2);
      expect(BLOCKS[low[3]].shape).toMatchObject({ facing: i, half: 0, open: 0 });
      expect(high).toEqual([low[0], low[1] + 1, low[2], shapeId('door', i, 1)]);
      expect(isSolid(cells.find((c) => c[0] === low[0] && c[1] === low[1] - 1 && c[2] === low[2])![3])).toBe(true);
    });
  });
  it('gives a pen fences and a gate, and a tower a ladder to the roof', () => {
    const pen = build('fence_pen', 'n');
    expect(families(pen, 'gate')).toHaveLength(1);
    expect(families(pen, 'fence').length).toBeGreaterThan(10);
    expect(families(generateStructure('fence_pen', env, { x: 0, z: 0, facing: 'n', size: 3, material: 'brick', seed: 1 }), 'gate')).toHaveLength(1);
    const tower = build('tower', 'n');
    const rungs = families(tower, 'ladder');
    expect(rungs).toHaveLength(14);
    for (const [x, y, z] of rungs) expect(isSolid(tower.find((c) => c[0] === x && c[1] === y && c[2] === z - 1)![3])).toBe(true);
  });
});
