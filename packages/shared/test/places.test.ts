import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  B, BLOCKS, HEIGHT, PLACE_CLEAR, PLACE_GEN, World, buildPlace, calmAt, findSpawn, firstCamp, generateChunk, heightAt, isSolid, unturned,
  placesNear, seaLevel, type Place, type Vec3,
} from '@speech-craft/shared';

describe('generators 1 to 3, as worlds were saved with them', () => {
  // Taken before there was a generator 4. If one of these changes, the ground moves under people's builds.
  const stored: [number, number, string, number[]][] = [
    [1, 1, 'd6f2b310b596ff47c19267d600917adf1a7130096ff0eed92962c1afd47f683f', [44.5, 24, 18.5]],
    [1, 42, '32c10730861416aa4d474273a4fd6ea654643f0d48958e6b0e500299f0dc7a08', [0.5, 24, 0.5]],
    [1, 1337, '7ebcb39dbb2405b4bc25c27508a17f8b694b31ffcb7787c006b3e38d21e89fc7', [30.5, 26, 30.5]],
    [1, 987654, 'f159437282b372cddadc30f0530a31dde7279c578e3398838edd7331b7e52176', [-12.5, 27, -12.5]],
    [1, 2024, 'e67a8065fb29894f349cb5e18a9f4a1a96b90fca6d734ffc26db3887183133f1', [59.5, 23, 59.5]],
    [2, 1, '64ce6c6713ac6e30c38960221c2ba72c7f727199e3a4534a12d99901ccb9ee05', [34.5, 38, 34.5]],
    [2, 42, 'a726278a786d0c467d57075e1075b7373a2cd2df5bc1275e27a87fceee21e567', [0.5, 36, 0.5]],
    [2, 1337, '90bd189fe29d8adb698089097efb83051b4a9f2af79d56b16aada9b7d9465768', [30.5, 37, -29.5]],
    [2, 987654, '4762f0bc38b7d981158a2a5a1374edf709924f12b855d336cf261124f2d874f9', [22.5, 37, 9.5]],
    [2, 2024, '0f7993431662a0b39b00564a663c7b3891ed650db90a2300528eead8aa0eb23c', [59.5, 35, 59.5]],
    [3, 1, '04384b778743cfb579a1ea3644e4ba1f4c35f1a2be2fea3c9815ab9907252ff5', [0.5, 38, -59.5]],
    [3, 42, 'c2ab3b03a34519a671e360ad9c57e348705b71149c63e906b368fa70798ed8d3', [0.5, 36, 0.5]],
    [3, 1337, 'faef5baf887fd0f9388eb11e30baf9bef643491437848f579d0dfa212c4753ad', [30.5, 37, -29.5]],
    [3, 987654, 'bf801c0dd11b859563606867e5f72857398af8f14686eb240f4aba59e03d43b6', [23.5, 38, -54.5]],
    [3, 2024, '235282819ff4e3f35ae927da6460c3aff3e7aafcb35766afea7b976ed96a22d1', [-104.5, 40, -43.5]],
  ];
  it('makes the same ground, block for block', () => {
    for (const [gen, seed, hash, spawn] of stored) {
      const all = createHash('sha256');
      for (let x = -40; x <= 40; x += 8) for (let z = -40; z <= 40; z += 8) all.update(generateChunk(seed, x, z, gen));
      for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) all.update(generateChunk(seed, x, z, gen));
      expect(all.digest('hex'), `generator ${gen}, seed ${seed}`).toBe(hash);
      expect(findSpawn(seed, gen)).toEqual(spawn);
    }
  });
  it('have no places', () => {
    expect(placesNear(1337, 3, 0, 0, 500)).toEqual([]);
  });
});

const SEEDS = [1, 7, 42, 99, 1337, 2024, 31337, 987654];
const all = SEEDS.flatMap((seed) => {
  const [x, , z] = findSpawn(seed, PLACE_GEN);
  return placesNear(seed, PLACE_GEN, x, z, 300).map((place) => ({ seed, place, spawn: [x, z] }));
});
const some = (kind: Place['kind']) => all.filter((p) => p.place.kind === kind).slice(0, 4);
const worlds = new Map<number, World>();
const world = (seed: number) => worlds.get(seed) ?? worlds.set(seed, new World(seed, PLACE_GEN)).get(seed)!;
const solidUnder = (b: number) => isSolid(b) || !!BLOCKS[b].shape;

/** Whether someone on foot can get from the floor block `from` to beside `to`, a step up or down at a time. */
function walk(seed: number, place: Place, from: Vec3, to: Vec3): boolean {
  const get = (x: number, y: number, z: number) => world(seed).getBlock(x, y, z);
  const open = (b: number) => !isSolid(b) && (!BLOCKS[b].shape || ['torch', 'door', 'ladder'].includes(BLOCKS[b].shape!.family));
  const floor = (x: number, y: number, z: number) => (isSolid(get(x, y, z)) || /_(stairs|slab)$/.test(BLOCKS[get(x, y, z)].shape?.family ?? '')) && open(get(x, y + 1, z)) && open(get(x, y + 2, z));
  const [x0, z0, x1, z1] = place.box;
  const seen = new Set([String(from)]);
  const list = [from];
  for (let i = 0; i < list.length; i++) {
    const [x, y, z] = list[i];
    if (Math.abs(x - to[0]) + Math.abs(z - to[2]) === 1 && Math.abs(y + 1 - to[1]) <= 1) return true;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      for (const dy of [0, 1, -1]) {
        const next: Vec3 = [x + dx, y + dy, z + dz];
        if (next[0] < x0 - 1 || next[0] > x1 + 1 || next[2] < z0 - 1 || next[2] > z1 + 1 || seen.has(String(next)) || !floor(...next)) continue;
        seen.add(String(next));
        list.push(next);
      }
    }
  }
  return false;
}

describe('places', () => {
  it('are of every kind, and not far to find', () => {
    for (const kind of ['village', 'ruins', 'camp', 'mine', 'room'] as const) expect(some(kind).length, kind).toBeGreaterThan(2);
  });

  it('are the same for the same seed, in whatever order the chunks are made', async () => {
    const { seed, place } = some('village')[0];
    const [x0, z0, x1, z1] = place.box.map((n) => Math.floor(n / 16));
    const chunks: [number, number][] = [];
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) chunks.push([cx, cz]);
    const first = chunks.map(([cx, cz]) => generateChunk(seed, cx, cz, PLACE_GEN));
    const again = [...chunks].reverse().map(([cx, cz]) => generateChunk(seed, cx, cz, PLACE_GEN)).reverse();
    expect(again).toEqual(first);
    const land = chunks.map(([cx, cz]) => generateChunk(seed, cx, cz, PLACE_GEN - 1));
    expect(first).not.toEqual(land);
  });

  it('are never near the start, but for one little camp that is a short walk away', () => {
    let camps = 0;
    for (let seed = 100; seed < 140; seed++) {
      const [x, , z] = findSpawn(seed, PLACE_GEN);
      expect(findSpawn(seed, PLACE_GEN)).toEqual(findSpawn(seed, PLACE_GEN - 1));
      const near = placesNear(seed, PLACE_GEN, x, z, 200);
      for (const p of near) {
        if (p.id === 'first') continue;
        const [x0, z0, x1, z1] = p.box;
        expect(Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1))).toBeGreaterThanOrEqual(PLACE_CLEAR);
      }
      const first = firstCamp(seed);
      if (!first) continue;
      camps++;
      const far = Math.hypot(first.x - x, first.z - z);
      expect(far).toBeGreaterThan(20);
      expect(far).toBeLessThan(60);
    }
    expect(camps).toBeGreaterThanOrEqual(36);
  });

  it('stand on dry ground, with nothing under them hanging', () => {
    for (const { seed, place } of [...some('village'), ...some('camp'), ...some('ruins')]) {
      const [x0, z0, x1, z1] = place.box;
      const bad: string[] = [];
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          for (let y = place.y - 5; y <= place.y; y++) {
            const b = world(seed).getBlock(x, y, z);
            // Water is only a garden's or a well's, held in on every side.
            if (b === B.air || (b === B.water && ![[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]].every(([dx, dy, dz]) => world(seed).getBlock(x + dx, y + dy, z + dz) !== B.air))) bad.push(`${x},${y},${z}`);
          }
          expect(heightAt(seed, x, z, PLACE_GEN)).toBeGreaterThan(seaLevel(PLACE_GEN));
        }
      }
      expect(bad, `${place.kind} ${seed} ${place.id}`).toEqual([]);
    }
  });

  it('have chests that stand on something and can be opened', () => {
    for (const kind of ['village', 'camp', 'mine', 'room'] as const) {
      for (const { seed, place } of some(kind)) {
        const { chests } = buildPlace(seed, place);
        expect(chests.length, kind).toBe(1);
        const [x, y, z] = chests[0];
        expect(unturned(world(seed).getBlock(x, y, z))).toBe(B.chest);
        expect(solidUnder(world(seed).getBlock(x, y - 1, z))).toBe(true);
        expect(isSolid(world(seed).getBlock(x, y + 1, z))).toBe(false);
      }
    }
  });

  it('have a way in and out of every tunnel and hidden room', () => {
    for (const { seed, place } of some('mine')) {
      const top = heightAt(seed, place.x, place.z, PLACE_GEN);
      const chest = buildPlace(seed, place).chests[0];
      expect(walk(seed, place, [place.x, top, place.z], chest), `mine ${seed} ${place.id}`).toBe(true);
    }
    for (const { seed, place } of some('room')) {
      const top = heightAt(seed, place.x, place.z, PLACE_GEN);
      for (let y = place.y + 1; y <= top; y++) expect(BLOCKS[world(seed).getBlock(place.x, y, place.z - 2)].shape?.family, `room ${seed} ${place.id} at ${y}`).toBe('ladder');
      expect(world(seed).getBlock(place.x, top + 1, place.z - 2)).toBe(B.air);
      expect(walk(seed, place, [place.x, place.y, place.z - 1], buildPlace(seed, place).chests[0])).toBe(true);
    }
  });

  it('can be walked into, all the way to the village chest', () => {
    for (const { seed, place } of some('village')) {
      expect(walk(seed, place, [place.x, place.y, place.z + 16], buildPlace(seed, place).chests[0]), `${seed} ${place.id}`).toBe(true);
    }
  });

  it('give way to whatever a player built', () => {
    const { seed, place } = some('ruins')[0];
    const built = new World(seed, PLACE_GEN);
    built.setBlock(place.x, place.y + 1, place.z, B.glass);
    built.setBlock(place.x - 4, place.y + 1, place.z - 3, B.air);
    expect(built.getBlock(place.x, place.y + 1, place.z)).toBe(B.glass);
    expect(built.getBlock(place.x - 4, place.y + 1, place.z - 3)).toBe(B.air);
  });

  it('count their yard as the ground, and are calm', () => {
    const { seed, place } = some('village')[0];
    expect(world(seed).groundY(place.x + 6, place.z)).toBe(place.y);
    expect(calmAt(seed, PLACE_GEN, place.x, place.y + 1, place.z)).toBe(true);
    expect(calmAt(seed, PLACE_GEN - 1, place.x, place.y + 1, place.z)).toBe(false);
    expect(calmAt(seed, PLACE_GEN, place.x, HEIGHT + 20, place.z)).toBe(false);
  });
});
