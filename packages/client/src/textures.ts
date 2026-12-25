/** Original block art, drawn procedurally into one atlas at startup. */
import { B, BLOCKS, BLOCK_LIST, blockBoxes, hash, shapeId } from '@speech-craft/shared';
import { farmPaint } from './farm-art';
import { landPaint, landTops } from './land-art';
import { furnitureIcon, furniturePaint } from './furniture-art';
import { plantPaint } from './garden-art';
import {
  ATLAS_COLS, TILE_CHEST_SIDE, TILE_CHEST_TOP, TILE_FURNACE_SIDE, TILE_FURNACE_TOP, TILE_GRASS_TOP, TILE_LOG_TOP, TILE_WORKBENCH_TOP, tileFor,
} from './mesher';

const S = 16;

function rgb(hex: number, k = 1, alpha = 1): string {
  const c = (shift: number) => Math.max(0, Math.min(255, Math.round(((hex >> shift) & 255) * k)));
  return `rgba(${c(16)},${c(8)},${c(0)},${alpha})`;
}

type Paint = (x: number, y: number) => string | null;

export function makeAtlas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S * ATLAS_COLS;
  const ctx = canvas.getContext('2d')!;

  const tile = (index: number, paint: Paint) => {
    const ox = (index % ATLAS_COLS) * S;
    const oy = Math.floor(index / ATLAS_COLS) * S;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const colour = paint(x, y);
        if (!colour) continue;
        ctx.fillStyle = colour;
        ctx.fillRect(ox + x, oy + y, 1, 1);
      }
    }
  };
  const speckle = (hex: number, amount: number, seed: number, alpha = 1): Paint => (x, y) =>
    rgb(hex, 1 - amount / 2 + hash(seed, x >> 1, y >> 1) * amount * 0.7 + hash(seed + 1, x, y) * amount * 0.3, alpha);

  // A soft, rounded "storybook" style: pebbles, scallops and round leaves rather than square noise.
  const near = (x: number, y: number, cx: number, cy: number) => Math.hypot(Math.min(Math.abs(x - cx), S - Math.abs(x - cx)), Math.min(Math.abs(y - cy), S - Math.abs(y - cy)));
  /** Scattered round spots that wrap around the tile edges. */
  const spots = (seed: number, count: number) => Array.from({ length: count }, (_, i) => [hash(seed, i, 1) * S, hash(seed, i, 2) * S, hash(seed, i, 3)] as const);
  const dotted = (hex: number, seed: number, count: number, radius: number, shade: number): Paint => {
    const marks = spots(seed, count);
    return (x, y) => rgb(hex, (marks.some(([cx, cy]) => near(x, y, cx, cy) < radius) ? shade : 1) + hash(seed, x >> 2, y >> 2) * 0.05);
  };
  const soil = dotted(BLOCKS[B.dirt].top, 21, 7, 1.5, 1.18);
  const meadow = dotted(BLOCKS[B.grass].top, 90, 9, 1.2, 1.14);

  // Ores are stone with lumps of their own shape; storage blocks are a framed panel with the same shape, large.
  const stone = dotted(BLOCKS[B.stone].side, 33, 4, 3.2, 1.07);
  const darkStone = dotted(0x383e54, 34, 4, 3.2, 1.1);
  type Spot = readonly [number, number];
  const scatter: readonly Spot[] = [[4, 4], [11.5, 6.5], [5.5, 11.5], [12, 13]];
  /** Negative inside the shape, with the edge at zero, in pixels from its middle. */
  type Shape = (dx: number, dy: number) => number;
  const pebble: Shape = (dx, dy) => Math.hypot(dx, dy) - 2.4;
  const bean: Shape = (dx, dy) => Math.hypot(Math.max(Math.abs(dx) - 1.8, 0), dy) - 1.5;
  const gem: Shape = (dx, dy) => Math.abs(dx) + Math.abs(dy) - 2.9;
  /** A six-sided crystal, pointed at the top. */
  const shard: Shape = (dx, dy) => Math.max(Math.abs(dx) - 1.5, Math.abs(dy) + Math.abs(dx) * 1.2 - 3.6);
  /** An open curl, like a gust of wind. */
  const curl: Shape = (dx, dy) => (dx > 0.4 && dy > 0.4 ? 1 : Math.abs(Math.hypot(dx, dy) - 2) - 0.75);

  const lumps = (shape: Shape, colour: number, back: Paint, spotsAt: readonly Spot[] = scatter): Paint => (x, y) => {
    for (const [cx, cy] of spotsAt) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const d = shape(dx, dy);
      if (d < 0) return rgb(colour, dx + dy < -1.2 ? 1.22 : dx + dy > 1.5 ? 0.84 : 1);
      if (d < 0.9) return rgb(0x3a3f55, 1, 1);
    }
    return back(x, y);
  };
  const panel = (shape: Shape, colour: number, base: number, scale: number): Paint => {
    const face: Paint = (x, y) => {
      const edge = Math.min(x, y, 15 - x, 15 - y);
      return rgb(base, edge === 0 ? 0.7 : edge === 1 ? (x + y < 15 ? 1.2 : 0.86) : 1 + hash(12, x >> 2, y >> 2) * 0.05);
    };
    return lumps((dx, dy) => shape(dx / scale, dy / scale) * scale, colour, face, [[8, 8]]);
  };
  const ores: Record<number, Paint> = {
    [B.coal_ore]: lumps(pebble, 0x2b2f3d, stone),
    [B.iron_ore]: lumps(bean, BLOCKS[B.iron_ore].side, stone),
    [B.diamond_ore]: lumps(gem, BLOCKS[B.diamond_ore].side, stone),
    [B.lanternstone_ore]: lumps(shard, BLOCKS[B.lanternstone_ore].side, darkStone, [[4.5, 5], [8.5, 11], [12.5, 6]]),
    [B.breezestone_ore]: lumps(curl, BLOCKS[B.breezestone_ore].side, dotted(0xa9b4c9, 35, 4, 3.2, 1.08), [[4.5, 4.5], [11.5, 11.5], [12, 3.5]]),
    [B.coal_block]: panel(pebble, 0x525a70, 0x2b2f3d, 2),
    [B.iron_block]: panel(bean, 0xb9b3aa, BLOCKS[B.iron_block].side, 1.6),
    [B.diamond_block]: panel(gem, 0xc4fbff, BLOCKS[B.diamond_block].side, 1.8),
    [B.lanternstone_block]: panel(shard, 0xf2fff0, BLOCKS[B.lanternstone_block].side, 1.7),
    [B.breezestone_block]: panel(curl, 0xffffff, BLOCKS[B.breezestone_block].side, 1.9),
  };

  // Things you use: a workbench with tools hung on it, a round stone oven and a chest with a gold button.
  const wood = BLOCKS[B.workbench].side;
  const workbench: Paint = (x, y) => {
    if (y < 4) return rgb(BLOCKS[B.workbench].top, y === 3 ? 0.7 : y === 0 ? 1.12 : 1);
    if (x < 3 || x > 12) return rgb(BLOCKS[B.workbench].bottom, x === 0 || x === 15 ? 0.8 : 1);
    // A round-headed mallet and a ring.
    if (Math.hypot((x - 5.5) / 1.3, y - 7) < 1.7) return rgb(0xd9dfee);
    if (x >= 5 && x <= 6 && y > 8 && y < 13) return rgb(0x5f4023);
    if (Math.abs(Math.hypot(x - 10, y - 9.5) - 1.8) < 0.7) return rgb(0xffd76a);
    return rgb(wood, 0.82 + hash(15, x >> 1, y >> 2) * 0.1);
  };
  const stones = dotted(BLOCKS[B.furnace].side, 36, 6, 2.6, 1.13);
  const furnace = (lit: boolean): Paint => (x, y) => {
    // An arched mouth with a rim.
    const d = y < 9 ? Math.hypot(x - 7.5, y - 9) : Math.abs(x - 7.5);
    if (y > 13 || d > 5.6) return stones(x, y);
    if (d > 4.2 || y === 13) return rgb(0x5a5f74);
    if (!lit) return rgb(0x252a3d, y > 11 ? 1.5 : 1);
    const flame = Math.hypot((x - 7.5) * (1 + (13 - y) / 7), (y - 11) * 0.8);
    return flame < 1.8 ? rgb(0xfff3a6) : flame < 3.6 ? rgb(0xffa23c) : rgb(0x7a2f24);
  };
  const chest: Paint = (x, y) => {
    const corner = Math.min(x, 15 - x) + Math.min(y, 15 - y);
    if (corner < 2 || x === 0 || x === 15 || y === 0 || y === 15) return rgb(BLOCKS[B.chest].bottom, 0.75);
    if (Math.hypot(x - 7.5, y - 7) < 2.2) return rgb(0xffd76a, x + y < 14 ? 1.12 : 0.88);
    if (y === 6) return rgb(BLOCKS[B.chest].bottom, 0.7);
    return rgb(y < 6 ? BLOCKS[B.chest].top : BLOCKS[B.chest].side, 0.96 + hash(16, x >> 3, y >> 2) * 0.1);
  };
  const used: Record<number, Paint> = { [B.workbench]: workbench, [B.furnace]: furnace(false), [B.furnace_lit]: furnace(true), [B.chest]: chest };
  // The sides and back: a plain stone wall, and boards with the line of the lid but no button.
  tile(TILE_FURNACE_SIDE, stones);
  tile(TILE_CHEST_SIDE, (x, y) => (x === 0 || x === 15 || y === 0 || y === 15 ? rgb(BLOCKS[B.chest].bottom, 0.75)
    : y === 6 ? rgb(BLOCKS[B.chest].bottom, 0.7) : rgb(y < 6 ? BLOCKS[B.chest].top : BLOCKS[B.chest].side, 0.96 + hash(16, x >> 3, y >> 2) * 0.1)));
  tile(TILE_WORKBENCH_TOP, (x, y) => {
    if (x === 0 || y === 0 || x === 15 || y === 15) return rgb(wood, 0.75);
    // Nine rounded places to set things down.
    const [a, b] = [(x - 1) % 5, (y - 1) % 5];
    const square = x > 0 && a < 4 && b < 4 && !((a === 0 || a === 3) && (b === 0 || b === 3));
    return rgb(BLOCKS[B.workbench].top, square ? 0.86 : 1.08);
  });
  tile(TILE_FURNACE_TOP, (x, y) => {
    const d = Math.hypot(x - 7.5, y - 7.5);
    return d < 3 ? rgb(0x3a3f55) : d < 4.3 ? rgb(0x5a5f74) : stones(x, y);
  });
  tile(TILE_CHEST_TOP, (x, y) => {
    const edge = Math.min(x, y, 15 - x, 15 - y);
    if (edge === 0) return rgb(BLOCKS[B.chest].bottom, 0.75);
    return x === 7 || x === 8 ? rgb(0xffd76a, x === 7 ? 1.05 : 0.9) : rgb(BLOCKS[B.chest].top, edge === 1 ? 1.14 : 0.98 + hash(17, x >> 2, y >> 3) * 0.08);
  });

  for (const block of BLOCK_LIST) {
    if (block.tile !== undefined) continue;
    const c = block.side;
    let paint: Paint = speckle(c, 0.1, block.id);
    switch (block.id) {
      case B.air: continue;
      case B.grass:
        paint = (x, y) => {
          const scallop = 3 + Math.round(Math.abs(Math.sin(((x + 0.5) * Math.PI) / 8)) * 3);
          return y < scallop ? meadow(x, y) : y === scallop ? rgb(block.bottom, 0.8) : soil(x, y);
        };
        break;
      case B.dirt: paint = soil; break;
      case B.stone: paint = dotted(c, 33, 4, 3.2, 1.07); break;
      case B.cobble: {
        const pebbles = [[3, 3], [11, 2], [7, 8], [15, 9], [2, 12], [11, 13]] as const;
        paint = (x, y) => {
          const i = pebbles.findIndex(([cx, cy]) => near(x, y, cx, cy) < 3.7);
          if (i < 0) return rgb(c, 0.6);
          const [cx, cy] = pebbles[i];
          return rgb(c, 0.95 + i * 0.04 + (near(x, y, cx - 1, cy - 1) < 1.5 ? 0.14 : 0));
        };
        break;
      }
      case B.log: paint = (x, y) => rgb(c, (x + Math.round(Math.sin(y / 2.5) * 1.5) + 16) % 5 === 0 ? 0.7 : 1 + hash(6, x >> 1, y >> 2) * 0.1); break;
      case B.planks:
        paint = (x, y) => {
          if (x % 8 === 7) return rgb(c, 0.66);
          if (x % 8 === 3 && (y === 2 || y === 13)) return rgb(c, 0.55);
          return rgb(c, 0.96 + hash(7, x >> 3, 0) * 0.12 + (x % 8 === 0 ? 0.08 : 0));
        };
        break;
      case B.leaves: {
        const leaves = spots(8, 16);
        paint = (x, y) => {
          let shade = 0.68;
          for (const [cx, cy, k] of leaves) if (near(x, y, cx, cy) < 2.4) shade = 0.88 + k * 0.4;
          return rgb(c, shade);
        };
        break;
      }
      case B.glass:
        paint = (x, y) => {
          const corner = Math.min(x, 15 - x) + Math.min(y, 15 - y);
          if (x === 0 || y === 0 || x === 15 || y === 15 || corner < 4) return rgb(c, 1);
          return near(x, y, 4.5, 4.5) < 1.6 ? rgb(0xffffff) : rgb(c, 1, 0.22);
        };
        break;
      case B.water: paint = (x, y) => rgb(c, (y + Math.floor(Math.sin(x / 2.5) * 2) + 16) % 8 === 0 ? 1.22 : 0.97 + hash(10, x >> 1, y >> 1) * 0.07); break;
      case B.brick:
        paint = (x, y) => {
          const bx = (x + (y >> 3) * 4) % 8;
          const by = y % 8;
          const gap = bx === 0 || by === 0 || ((bx === 1 || bx === 7) && (by === 1 || by === 7));
          return gap ? rgb(0xe6d3bb) : rgb(c, 0.94 + hash(11, (x + (y >> 3) * 4) >> 3, y >> 3) * 0.16);
        };
        break;
      case B.snow: paint = dotted(c, 12, 6, 1.3, 0.94); break;
      case B.lamp:
        paint = (x, y) => {
          const d = Math.hypot(x - 7.5, y - 7.5);
          return d < 5.5 ? rgb(c, 1.18 - d / 30) : d < 6.6 ? rgb(0xffb84d) : rgb(0x3c4a6b);
        };
        break;
      case B.flower:
        paint = (x, y) => {
          if (Math.hypot(x - 7.5, y - 4.5) < 1.6) return rgb(0xffe066);
          if ([[7.5, 1.8], [10.2, 4.5], [7.5, 7.2], [4.8, 4.5]].some(([cx, cy]) => Math.hypot(x - cx, y - cy) < 2)) return rgb(c);
          if ((x === 7 || x === 8) && y > 7) return rgb(0x2f9a62);
          return Math.hypot((x - 4.5) / 2.6, (y - 12) / 1.4) < 1 || Math.hypot((x - 10.5) / 2.6, (y - 12) / 1.4) < 1 ? rgb(0x57c27a) : null;
        };
        break;
      default:
        if (ores[block.id]) paint = ores[block.id];
        else if (farmPaint(block.id)) paint = farmPaint(block.id)!;
        else if (landPaint(block.id)) paint = landPaint(block.id)!;
        else if (used[block.id]) paint = used[block.id];
        else if (block.furniture) paint = furniturePaint(block.id) ?? paint;
        else if (block.kind === 'plant') paint = plantPaint(block.key);
        else if (block.shape) paint = shapePaint(block.shape.family, block.shape.half, c);
        else if (block.key.startsWith('wool')) paint = (x, y) => rgb(c, ((x + y) % 4 < 2 ? 0.96 : 1.04) + hash(block.id, x, y) * 0.06 - 0.03);
    }
    tile(block.id, paint);
  }
  for (const [index, paint] of landTops) tile(index, paint);
  tile(TILE_GRASS_TOP, meadow);
  tile(TILE_LOG_TOP, (x, y) => {
    const d = Math.hypot(x - 7.5, y - 7.5);
    return d > 7 ? rgb(BLOCKS[B.log].side) : rgb(BLOCKS[B.log].top, Math.floor(d) % 2 ? 0.85 : 1.05);
  });
  return canvas;
}

/** Pictures for the shaped blocks that don't share one. Where nothing is painted, you can see through. */
function shapePaint(family: string, half: number, c: number): Paint {
  const wood: Paint = (x, y) => rgb(c, 0.95 + hash(14, x >> 2, y >> 3) * 0.12);
  return (x, y) => {
    if (family === 'torch') {
      // A wooden stick with a still flame: pale in the middle, orange round it.
      if (y >= 1 && y <= 5 && x >= 6 && x <= 9) return (x === 7 || x === 8) && y >= 3 ? rgb(0xfff3a6) : rgb(y === 1 ? 0xff8a3c : 0xffb84d);
      return y > 5 && (x === 7 || x === 8) ? rgb(y < 8 ? 0x3c4a6b : 0x8a6236, x === 7 ? 1.12 : 0.85) : null;
    }
    if (family === 'ladder') {
      const rail = x === 2 || x === 3 || x === 12 || x === 13;
      return rail ? rgb(c, x % 2 ? 0.7 : 0.86) : x > 3 && x < 12 && y % 4 === 1 ? rgb(c, 1.05) : x > 3 && x < 12 && y % 4 === 2 ? rgb(c, 0.72) : null;
    }
    if (family === 'trapdoor') {
      const frame = x < 2 || x > 13 || y < 2 || y > 13 || x === 7 || x === 8;
      return frame ? rgb(c, 0.75) : y % 4 === 0 ? null : wood(x, y);
    }
    if (x === 0 || x === 15 || (half ? y === 0 : y === 15)) return rgb(c, 0.6);
    // A round window in the top half, and a round knob on the side away from the hinge.
    if (half) {
      const d = Math.hypot(x - 7.5, y - 7.5);
      return d < 3.6 ? (x === 7 || y === 7 ? rgb(c, 0.6) : null) : d < 4.8 ? rgb(c, 0.6) : wood(x, y);
    }
    if (Math.hypot(x - 12, y - 2) < 1.5) return rgb(0xffd76a);
    return x > 2 && x < 13 && y > 4 && y < 13 ? rgb(c, x === 3 || y === 5 ? 0.72 : 1.08) : wood(x, y);
  };
}

/** A little square icon of a block for the hotbar. */
export function blockIcon(atlas: HTMLCanvasElement, block: number): HTMLCanvasElement {
  const icon = document.createElement('canvas');
  icon.width = icon.height = S;
  const ctx = icon.getContext('2d')!;
  const draw = (id: number, sx: number, sy: number, w: number, h: number, dx: number, dy: number, dw = w, dh = h) => {
    const tile = tileFor(id, 0);
    ctx.drawImage(atlas, (tile % ATLAS_COLS) * S + sx, Math.floor(tile / ATLAS_COLS) * S + sy, w, h, dx, dy, dw, dh);
  };
  const family = BLOCKS[block].shape?.family;
  if (BLOCKS[block].furniture) furnitureIcon(ctx, atlas, block);
  else if (family === 'door') {
    draw(shapeId('door', 0, 1), 0, 0, S, S, 4, 0, 8, 8);
    draw(block, 0, 0, S, S, 4, 8, 8, 8);
  } else if (!family || family === 'ladder' || family === 'trapdoor' || family === 'torch') draw(block, 0, 0, S, S, 0, 0);
  else {
    // Seen from the front, or from the side for stairs, so that the step shows.
    for (const [x0, y0, z0, x1, y1, z1] of blockBoxes(block, family === 'fence' ? 10 : 0)) {
      const [from, to] = family.endsWith('stairs') ? [1 - z1, 1 - z0] : [x0, x1];
      const [x, y, w, h] = [from * S, (1 - y1) * S, (to - from) * S, (y1 - y0) * S];
      draw(block, x, y, w, h, x, y);
    }
  }
  return icon;
}
