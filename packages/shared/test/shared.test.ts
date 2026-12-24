import { describe, expect, it } from 'vitest';
import {
  B, shapeId, CATALOGUE, GROUPS, FEATURES, MATERIALS, STRUCTURES, World, detectTree, findSpawn, generateArea, generateChunk, generateFeature,
  generateStructure, parseClientMessage, raycast, treeShape, validateCall, type BuildArgs, type Candidate, type Edit,
} from '../src';

const flat = { get: (_x: number, y: number) => (y <= 30 ? (y === 30 ? B.grass : B.dirt) : B.air), ground: () => 30 };
const args = (over: Partial<BuildArgs> = {}): BuildArgs => ({ x: 0, z: 0, facing: 'n', size: 3, material: 'auto', seed: 1, ...over });
const count = (edits: Edit[], block: number) => edits.filter((e) => e[3] === block).length;

function sane(edits: Edit[], onlyDigs = false): void {
  expect(edits.length).toBeGreaterThan(0);
  expect(edits.length).toBeLessThan(20_000);
  expect(new Set(edits.map((e) => e.slice(0, 3).join())).size).toBe(edits.length);
  for (const [x, y, z, b] of edits) {
    expect([x, y, z, b].every(Number.isInteger)).toBe(true);
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThan(64);
  }
  expect(edits.some((e) => e[3] !== B.air)).toBe(!onlyDigs);
}

describe('terrain', () => {
  it('is deterministic per seed', () => {
    expect(generateChunk(42, 3, -2)).toEqual(generateChunk(42, 3, -2));
    expect(generateChunk(42, 3, -2)).not.toEqual(generateChunk(43, 3, -2));
    expect(findSpawn(42)).toEqual(findSpawn(42));
  });
  it('keeps edits after a chunk is unloaded, including at negative coordinates', () => {
    const world = new World(1);
    world.setBlock(-1, 40, -17, B.brick);
    world.unload(-1, -2);
    expect(world.getBlock(-1, 40, -17)).toBe(B.brick);
    expect(world.serializeEdits()).toEqual([[-1, 40, -17, B.brick]]);
  });
  it('raycasts onto the ground', () => {
    const world = new World(1);
    const hit = raycast(world, [0.5, 60, 0.5], [0, -1, 0], 64)!;
    expect(hit.adjacent[1]).toBe(hit.block[1] + 1);
  });
});

describe('generators', () => {
  it.each(STRUCTURES)('builds a sane %s at every size and facing', (kind) => {
    for (const size of [1, 3, 5]) for (const facing of ['n', 'e', 's', 'w'] as const) sane(generateStructure(kind, flat, args({ size, facing })));
  });
  it.each(FEATURES)('adds a sane %s', (kind) => {
    for (const size of [1, 5]) sane(generateFeature(kind, flat, args({ size })), kind === 'pit');
  });
  it('accepts every material', () => {
    for (const material of MATERIALS) sane(generateStructure('house', flat, args({ material })));
  });
  it('gives a house walls, windows, a roof, a floor and a door facing the player', () => {
    const house = generateStructure('house', flat, args());
    expect(count(house, B.glass)).toBeGreaterThan(3);
    expect(count(house, B.brick)).toBeGreaterThan(20);
    expect(count(house, B.planks)).toBeGreaterThan(40);
    // Facing north, the player is on the +z side, so the door is on the largest z of the walls.
    const at = new Map(house.map((e) => [e.slice(0, 3).join(), e[3]]));
    expect(at.get('0,31,3')).toBe(B.door);
    expect(at.get('0,32,3')).toBe(shapeId('door', 0, 1));
    expect(at.get('0,31,-3')).not.toBe(B.air);
  });
  it('gives a waterfall rock and falling water', () => {
    const fall = generateFeature('waterfall', flat, args());
    expect(count(fall, B.stone) + count(fall, B.cobble)).toBeGreaterThan(50);
    const heights = fall.filter((e) => e[3] === B.water).map((e) => e[1]);
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThanOrEqual(7);
  });
  it('fills and clears areas', () => {
    sane(generateArea('fill', 'flat_square', flat, args({ material: 'stone' })));
    expect(generateArea('clear', 'circle', flat, args()).some((e) => e[3] === B.air)).toBe(true);
  });
});

describe('tree detection', () => {
  it('finds one tree from a leaf and ignores bare logs', () => {
    const cells = new Map(treeShape(0, 20, 0, 5, 2).map((t) => [`${t.x},${t.y},${t.z}`, t.b]));
    const get = (x: number, y: number, z: number) => cells.get(`${x},${y},${z}`) ?? (y <= 20 ? B.grass : B.air);
    const tree = detectTree(get, [1, 24, 0])!;
    expect(tree.root).toEqual([0, 21, 0]);
    expect(tree.cells.length).toBe(cells.size);
    expect(detectTree((x, y, z) => (x === 0 && z === 0 && y > 20 && y < 24 ? B.log : B.air), [0, 21, 0])).toBeNull();
  });
});

describe('catalogue', () => {
  const places: Candidate[] = [{ id: 'place:crosshair', refType: 'place', label: 'there' }];
  it('has unique ids and examples', () => {
    expect(new Set(CATALOGUE.map((a) => a.id)).size).toBe(CATALOGUE.length);
    for (const a of CATALOGUE) expect(a.examples.length).toBeGreaterThan(0);
  });
  it('fills defaults and clamps scores', () => {
    const v = validateCall({ action: 'build_structure', params: { structure: 'house', size: 99, at: 'place:crosshair' } }, places);
    expect(v).toMatchObject({ ok: true, params: { size: 5, material: 'auto' } });
  });
  it('rejects unknown actions, choices and references', () => {
    expect(validateCall({ action: 'rm_rf', params: {} }, places).ok).toBe(false);
    expect(validateCall({ action: 'build_structure', params: { structure: 'deathstar', at: 'place:crosshair' } }, places).ok).toBe(false);
    expect(validateCall({ action: 'build_structure', params: { structure: 'house', at: 'place:moon' } }, places).ok).toBe(false);
    expect(validateCall({ action: 'remove_object', params: { target: 'place:crosshair' } }, places).ok).toBe(false);
  });
});

describe('protocol', () => {
  it('parses good messages and rejects bad ones', () => {
    expect(parseClientMessage(JSON.stringify({ type: 'edit', x: 1, y: 2, z: 3, block: 4 }))).toMatchObject({ type: 'edit' });
    expect(parseClientMessage(JSON.stringify({ type: 'edit', x: 1, y: 2, z: 3, block: 999 }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ type: 'state', pos: [0, null, 0], yaw: 0, pitch: 0 }))).toBeNull();
    expect(parseClientMessage('not json')).toBeNull();
    expect(parseClientMessage(JSON.stringify({ type: 'chat', text: 'x'.repeat(1000) }))).toBeNull();
  });
});

describe('action groups', () => {
  it('hold every action, and name only groups that exist', () => {
    const ids = new Set(GROUPS.map((g) => g.id));
    expect(ids.size).toBe(GROUPS.length);
    for (const g of GROUPS) if (g.parent) expect(ids.has(g.parent)).toBe(true);
    for (const a of CATALOGUE) { expect(a.groups?.length, a.id).toBeGreaterThan(0); for (const g of a.groups!) expect(ids.has(g), `${a.id}: ${g}`).toBe(true); }
  });
});
