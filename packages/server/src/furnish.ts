/**
 * Where Pip puts furniture in a building: on the floor against the walls, never in front of a door, over anything or
 * round the player, and always leaving a way to every free spot. Wall pieces hang above, and curtains at windows.
 */
import {
  B, BLOCKS, CURTAIN_CLOTHS, DIRS, USUAL, BED_HEAD, WARDROBE_TOP, bumpBoxes, holdsUp, inTheWay, isSolid, itemDef, onWall, pieceItem, wallSide,
  type Cloth, type Edit, type GetBlock, type Vec3, type Wanted,
} from '@speech-craft/shared';
import { countItems, type Slots } from './inventory';
import type { GameState, WorldObject } from './state';

export interface Want { piece: Wanted; count?: number; cloth?: Cloth }
export interface Furnished { edits: Edit[]; placed: { piece: Wanted; cloth?: Cloth }[]; missed: Wanted[] }

const CLOTH: Partial<Record<Wanted, Cloth>> = { bed: 'red', rug: 'blue', curtains: 'white' };
const COLOURS: readonly Cloth[] = ['white', 'red', 'yellow', 'green', 'blue', 'purple'];
/** "Curtains" means the windows, not one window. */
const WINDOWS = 4;

const key = ([x, y, z]: Vec3) => `${x},${y},${z}`;
const step = ([x, y, z]: Vec3, way: number, far = 1): Vec3 => [x + DIRS[way][0] * far, y, z + DIRS[way][1] * far];
const WAYS = [0, 1, 2, 3];
const door = (id: number) => BLOCKS[id]?.shape?.family === 'door';
const open = (id: number) => id === B.air || BLOCKS[id]?.shape?.family === 'ladder' || !!BLOCKS[id]?.furniture;

interface Room { floor: Vec3[]; front: Set<string>; own: Set<string> }

/** The floor inside a building: roofed, walled off from outside, and the lowest there is. */
function roomIn(get: GetBlock, obj: WorldObject): Room | undefined {
  const own = new Set(obj.cells.map((c) => key([c[0], c[1], c[2]])));
  // A doorway still counts as wall if its door has been taken away.
  const doorways = new Set(obj.cells.filter((c) => door(c[3])).map((c) => key([c[0], c[1], c[2]])));
  const [x0, y0, z0] = obj.min;
  const [x1, y1, z1] = obj.max;
  const wall = (c: Vec3) => doorways.has(key(c)) || !open(get(...c));
  const roofed = ([x, y, z]: Vec3) => { for (let h = y + 1; h <= y1; h++) if (get(x, h, z) !== B.air) return true; return false; };
  for (let y = y0; y <= y1; y++) {
    const seen = new Set<string>();
    const floor: Vec3[] = [];
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        if (seen.has(key([x, y, z])) || wall([x, y, z])) continue;
        seen.add(key([x, y, z]));
        const space: Vec3[] = [[x, y, z]];
        let outside = false;
        for (let i = 0; i < space.length; i++) {
          const c = space[i];
          if (c[0] <= x0 || c[0] >= x1 || c[2] <= z0 || c[2] >= z1) { outside = true; continue; }
          for (const way of WAYS) {
            const n = step(c, way);
            if (seen.has(key(n)) || wall(n)) continue;
            seen.add(key(n));
            space.push(n);
          }
        }
        if (outside) continue;
        floor.push(...space.filter((c) => own.has(key(c)) && holdsUp(get(c[0], c[1] - 1, c[2])) && roofed(c)));
      }
    }
    if (!floor.length) continue;
    // In front of each door, and a step further in.
    const front = new Set<string>();
    for (const cell of floor) {
      for (const way of WAYS) {
        const next = step(cell, way);
        if (!doorways.has(key(next)) && !door(get(...next))) continue;
        front.add(key(cell));
        front.add(key(step(cell, way, -1)));
      }
    }
    return { floor, front, own };
  }
  return undefined;
}

/** The floor cells a player can walk to from the door. */
function reached(get: GetBlock, room: Room): Set<string> {
  const free = new Map(room.floor.filter((c) => !bumpBoxes(get(...c)).length).map((c) => [key(c), c]));
  const start = [...free.values()].find((c) => room.front.has(key(c))) ?? free.values().next().value;
  const found = new Set<string>(start ? [key(start)] : []);
  const queue = start ? [start] : [];
  for (let i = 0; i < queue.length; i++) {
    for (const way of WAYS) {
      const n = step(queue[i], way);
      if (!free.has(key(n)) || found.has(key(n))) continue;
      found.add(key(n));
      queue.push(n);
    }
  }
  return found;
}

/**
 * Plans the pieces wanted in a building, or says why none can go in. `bag` is given in survival, to choose colours from
 * what is there; `body` is the player, who is not built over.
 */
export function planFurniture(state: GameState, obj: WorldObject, wanted: readonly Want[] | 'usual', body: Vec3, bag?: Slots): Furnished | string {
  const made = new Map<string, number>();
  const get: GetBlock = (x, y, z) => made.get(`${x},${y},${z}`) ?? state.get(x, y, z);
  const room = roomIn(get, obj);
  if (!room) return `There's no room inside the ${obj.name} for furniture`;
  const out: Furnished = { edits: [], placed: [], missed: [] };
  const floor = new Set(room.floor.map(key));
  const have = bag && countItems(bag);

  let want: readonly Want[];
  if (wanted !== 'usual') want = wanted;
  else {
    want = USUAL.filter((piece) => !have || (CLOTH[piece] ? COLOURS.some((c) => have[pieceItem(piece, c)]) : have[piece])).map((piece) => ({ piece }));
    if (!want.length) return "I have no furniture to use. Make some at a workbench first, such as a chair or a table";
  }

  const doors = room.floor.filter((c) => room.front.has(key(c)));
  const fromDoor = (c: Vec3) => (doors.length ? Math.min(...doors.map((d) => Math.abs(d[0] - c[0]) + Math.abs(d[2] - c[2]))) : 0);
  const solid = (c: Vec3) => isSolid(get(...c));
  const walls = (c: Vec3) => WAYS.filter((w) => solid(step(c, w)));
  const usable = (c: Vec3) => floor.has(key(c)) && !room.front.has(key(c)) && get(...c) === B.air;
  const isTable = (c: Vec3) => get(...c) === B.table;
  const wallPieces: Vec3[] = [];
  /** What is in the way on the floor, each piece with its cells. */
  const standing: Vec3[][] = [];
  for (const c of room.floor) if (bumpBoxes(get(...c)).length) standing.push([c]);

  /** Keeps a piece if nobody is in the way and everything can still be walked to. */
  const put = (cells: Edit[]): boolean => {
    if (inTheWay(get, cells, body, 0.6, 1.8)) return false;
    const before = reached(get, room);
    for (const [x, y, z, id] of cells) made.set(`${x},${y},${z}`, id);
    const solidOnes = cells.flatMap(([x, y, z, id]): Vec3[] => (bumpBoxes(id).length && floor.has(key([x, y, z])) ? [[x, y, z]] : []));
    if (solidOnes.length) {
      const after = reached(get, room);
      const kept = [...before].every((k) => after.has(k) || solidOnes.some((c) => key(c) === k));
      // Every piece, old and new, can still be walked up to.
      const touched = [...standing, solidOnes].every((piece) => piece.some((c) => WAYS.some((w) => after.has(key(step(c, w))))));
      if (!kept || !touched) {
        for (const [x, y, z] of cells) made.delete(`${x},${y},${z}`);
        return false;
      }
      standing.push(solidOnes);
    }
    out.edits.push(...cells);
    return true;
  };

  /** Floor cells to try: the corners first, then along the walls, the far end before the near one. */
  const spots = () => room.floor.filter(usable).sort((a, b) => walls(b).length - walls(a).length || fromDoor(b) - fromDoor(a) || a[0] - b[0] || a[2] - b[2]);

  const place = (piece: Wanted, id: number): boolean => {
    if (piece === 'bed') {
      const tries: { cells: Edit[]; points: number }[] = [];
      for (const foot of spots()) {
        for (const way of WAYS) {
          const head = step(foot, way);
          if (!usable(head)) continue;
          // Best with the headboard to a wall, else lying along one.
          const headboard = solid(step(head, way));
          const along = [1, 3].some((turn) => solid(step(head, (way + turn) % 4)) && solid(step(foot, (way + turn) % 4)));
          if (headboard || along) tries.push({ cells: [[...foot, id], [...head, BED_HEAD + way]], points: (headboard ? 2 : 0) + (along ? 1 : 0) });
        }
      }
      return tries.sort((a, b) => b.points - a.points).some((t) => put(t.cells));
    }
    if (piece === 'rug') {
      const middle = [0, 2].map((i) => room.floor.reduce((sum, c) => sum + c[i], 0) / room.floor.length);
      const off = (c: Vec3) => Math.hypot(c[0] - middle[0], c[2] - middle[1]);
      return room.floor.filter(usable).sort((a, b) => off(a) - off(b) || a[0] - b[0] || a[2] - b[2]).some((c) => put([[...c, id]]));
    }
    if (onWall(piece)) {
      const tries: Vec3[] = [];
      for (const [x, y, z] of room.floor) {
        for (const up of piece === 'curtains' ? [1, 2] : [1, 2, 0]) {
          const c: Vec3 = [x, y + up, z];
          if (room.front.has(key([x, y, z])) || get(...c) !== B.air || !room.own.has(key(c))) continue;
          const side = wallSide(get, piece, c);
          if (side !== undefined && (get(...step(c, side)) === B.glass) === (piece === 'curtains')) tries.push(c);
        }
      }
      // Spread them out: curtains at the top of a window, the rest at head height before anything else.
      const crowd = (c: Vec3) => wallPieces.length ? Math.min(...wallPieces.map((w) => Math.abs(w[0] - c[0]) + Math.abs(w[2] - c[2]))) : 9;
      const floorY = room.floor[0][1];
      const height = piece === 'curtains' ? floorY + 2 : floorY + 1;
      tries.sort((a, b) => Math.abs(a[1] - height) - Math.abs(b[1] - height) || crowd(b) - crowd(a) || fromDoor(b) - fromDoor(a));
      return tries.some((c) => put([[...c, id]]) && !!wallPieces.push(c));
    }
    let tries = spots().flatMap((c) => walls(c).map((way) => ({ c, way })));
    // A chair likes to be by the table.
    if (piece === 'chair') tries = tries.sort((a, b) => Number(WAYS.some((w) => isTable(step(b.c, w)))) - Number(WAYS.some((w) => isTable(step(a.c, w)))));
    return tries.some(({ c, way }) => {
      if (piece === 'wardrobe') {
        const top: Vec3 = [c[0], c[1] + 1, c[2]];
        return get(...top) === B.air && solid(step(top, way)) && put([[...c, id + way], [...top, WARDROBE_TOP]]);
      }
      return put([[...c, piece === 'chair' ? id + way : piece === 'bench' ? id + (way % 2) : id]]);
    });
  };

  for (const { piece, count, cloth } of want) {
    for (let i = 0; i < (count ?? (piece === 'curtains' ? WINDOWS : 1)); i++) {
      let colour = cloth ?? CLOTH[piece];
      if (colour) {
        const allowed = piece === 'curtains' ? CURTAIN_CLOTHS : COLOURS;
        // In survival, a colour that is in the bag, if none was asked for.
        if (!cloth && have && !have[pieceItem(piece, colour)]) colour = allowed.find((c) => have[pieceItem(piece, c)]) ?? colour;
        if (!allowed.includes(colour)) colour = 'white';
      }
      const item = pieceItem(piece, colour);
      // Only as many as there are of what was not asked for by name.
      if (wanted === 'usual' && have && !have[item]) break;
      if (!place(piece, itemDef(item)!.block!)) {
        // More windows than asked for is no loss.
        if (!(i && piece === 'curtains')) out.missed.push(piece);
        break;
      }
      if (have?.[item]) have[item]--;
      out.placed.push({ piece, ...(colour ? { cloth: colour } : {}) });
    }
  }
  if (!out.placed.length) return `I couldn't find a spot in the ${obj.name} where that fits`;
  return out;
}

/** The pieces in a building now, so that they can be put back when it is rebuilt. */
export function piecesIn(state: GameState, obj: WorldObject): Want[] {
  const found = new Map<string, Want>();
  for (const [x, y, z, id] of state.intact(obj)) {
    const f = BLOCKS[id]?.furniture;
    if (!f || f.piece === 'bed_head' || f.piece === 'wardrobe_top' || BLOCKS[state.get(x, y, z)]?.furniture !== f) continue;
    const want = found.get(`${f.piece},${f.cloth}`);
    if (want) want.count!++;
    else found.set(`${f.piece},${f.cloth}`, { piece: f.piece as Wanted, count: 1, ...(f.cloth ? { cloth: f.cloth } : {}) });
  }
  return [...found.values()].sort((a, b) => USUAL.indexOf(b.piece) - USUAL.indexOf(a.piece));
}

/** "a red bed, a table and two chairs" */
export function described(placed: Furnished['placed']): string {
  const counts = new Map<string, number>();
  for (const { piece, cloth } of placed) {
    const name = piece === 'floor_lamp' ? 'reading lamp' : itemDef(pieceItem(piece, cloth))!.name.toLowerCase();
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const parts = [...counts].map(([name, n]) => (name.endsWith('curtains') ? name : n > 1 ? `${n} ${name.replace(/shelf$/, 'shelve').replace(/bench$/, 'benche')}s` : `a ${name}`));
  return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}
