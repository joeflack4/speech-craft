// A made-up saved world for a scenario: the game's fixed seed, with the time, weather, settings, bag and blocks it asks for.
import fs from 'node:fs';
import path from 'node:path';

export const SEED = 1337;
/** The version of the land, so that the places in the scenarios stay where they are. */
const GENERATOR = 4;
/** Where a new player stands in this land. */
export const SPAWN = [30.5, 37, -29.5];

/**
 *   time      0 to 1; 0.5 is noon
 *   settings  { mode, peaceful, mods, features }
 *   players   by name: { bag: [['stick', 4], ...], hp, hunger }
 *   blocks    [[x, y, z, id], ...] that stand there from the start
 *   map       what players have explored and marked (server/src/features/map.ts)
 */
export function writeWorld(dir, { time = 0.4, settings = {}, players = {}, blocks = [], map } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const survival = {
    players: Object.fromEntries(Object.entries(players).map(([name, { bag = [], ...rest }]) => {
      const slots = Array.from({ length: 36 }, (_, i) => (bag[i]?.[0] ? { item: bag[i][0], count: bag[i][1] } : null));
      return [`@${name.toLowerCase()}`, { bag: slots, seen: [...new Set(bag.map((s) => s?.[0]).filter(Boolean))], ...rest }];
    })),
  };
  fs.writeFileSync(path.join(dir, 'world.json'), JSON.stringify({
    version: 1, seed: SEED, generator: GENERATOR, time,
    weather: { kind: 'clear', left: 1e9 },
    edits: blocks,
    // Nothing of what is there from the start counts as built by hand, so Pip may build over it.
    hands: [], game: { settings, data: { survival, ...(map ? { map } : {}) } },
  }));
}

const GRASS = 1;
/**
 * Level grass, clear above, round the start: `side` blocks to the left and right, and `ahead` to the north, which is the
 * way a new player looks. For scenarios that put things down in set places.
 */
export function lawn(side, ahead, behind = 2) {
  const [x, y, z] = SPAWN.map(Math.floor);
  const blocks = [];
  for (let dx = -side; dx <= side; dx++) {
    for (let dz = -ahead; dz <= behind; dz++) {
      blocks.push([x + dx, y - 1, z + dz, GRASS]);
      for (let up = 0; up < 6; up++) blocks.push([x + dx, y + up, z + dz, 0]);
    }
  }
  return blocks;
}
