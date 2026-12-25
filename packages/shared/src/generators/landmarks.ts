/**
 * The bigger things children ask for: a pirate ship, a rocket, a treasure cave and so on. All our own designs.
 * Like the other structures they are drawn in local coordinates, with the front at negative w.
 */
import { B } from '../blocks';
import { shapeId, type ShapeFamily } from '../shape-table';
import { FACINGS } from '../shapes';
import { palette, pick, type Canvas, type Palette } from './canvas';

type Gen = (c: Canvas) => void;
type P3 = readonly [number, number, number];

/** Ways seen by whoever builds: away from them, to their right, toward them, to their left. */
const AWAY = 0, RIGHT = 1, LEFT = 3;
const way = (c: Canvas, rel: number) => (FACINGS.indexOf(c.args.facing) + rel) % 4;
const shaped = (c: Canvas, family: ShapeFamily, u: number, v: number, w: number, rel = AWAY, half = 0) =>
  c.set(u, v, w, shapeId(family, way(c, rel), half));
const torch = (c: Canvas, u: number, v: number, w: number, wall?: number) =>
  c.set(u, v, w, shapeId('torch', wall === undefined ? 0 : 1 + way(c, wall)));
/** A chair for someone looking `rel` while putting it down, so its front is the other way. */
const chair = (c: Canvas, u: number, v: number, w: number, rel: number) => c.set(u, v, w, B.chair + way(c, rel));
const chest = (c: Canvas, u: number, v: number, w: number) => c.set(u, v, w, B.chest);

/** A rounded lump. With `hollow`, only its skin. */
function blob(c: Canvas, [cu, cv, cw]: P3, [ru, rv, rw]: P3, block: number, hollow = false): void {
  const out = (u: number, v: number, w: number) => ((u - cu) / ru) ** 2 + ((v - cv) / rv) ** 2 + ((w - cw) / rw) ** 2;
  for (let u = Math.floor(cu - ru); u <= Math.ceil(cu + ru); u++) {
    for (let v = Math.floor(cv - rv); v <= Math.ceil(cv + rv); v++) {
      for (let w = Math.floor(cw - rw); w <= Math.ceil(cw + rw); w++) {
        if (out(u, v, w) > 1.15) continue;
        if (hollow && [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].every(([i, j, k]) => out(u + i, v + j, w + k) <= 1.15)) continue;
        c.set(u, v, w, block);
      }
    }
  }
}

/** A limb from `a` to `b`, `r0` thick at the start and `r1` at the end. */
function limb(c: Canvas, a: P3, b: P3, r0: number, r1: number, block: number): void {
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * 2) || 1;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const at = [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t) as unknown as P3;
    const r = r0 + (r1 - r0) * t;
    if (r < 0.8) c.set(Math.round(at[0]), Math.round(at[1]), Math.round(at[2]), block);
    else blob(c, at, [r, r, r], block);
  }
}

/** A flat round layer. */
function disc(r: number, fn: (u: number, w: number, edge: boolean) => void): void {
  const inside = (u: number, w: number) => u * u + w * w <= r * r + r * 0.8;
  for (let u = -r; u <= r; u++) {
    for (let w = -r; w <= r; w++) {
      if (inside(u, w)) fn(u, w, !inside(u + 1, w) || !inside(u - 1, w) || !inside(u, w + 1) || !inside(u, w - 1));
    }
  }
}

/** Wooden fences where they fit; another material makes a low wall of it. */
const rail = (c: Canvas, p: Palette) => (c.args.material === 'auto' || c.args.material === 'wood' ? B.fence : p.trim);

const pirateShip: Gen = (c) => {
  const p = palette(c.args.material, { wall: B.planks, trim: B.log, roof: B.wool_red, floor: B.planks });
  const sail = c.args.material === 'wool_white' || c.args.material === 'snow' ? B.wool_yellow : B.wool_white;
  const stripe = c.args.material === 'auto' || c.args.material === 'wood' ? B.wool_red : p.trim;
  const half = pick(c.args.size, [6, 7, 9, 12, 15]);
  const beam = pick(c.args.size, [2, 2, 3, 3, 4]);
  const deck = pick(c.args.size, [2, 2, 4, 4, 5]);
  const top = pick(c.args.size, [6, 7, 9, 11, 13]);
  // On water it floats, on land it rests on its keel.
  const [x, z] = c.world(0, 0);
  c.level(half, beam + 1);
  let y = c.env.ground(x, z);
  const afloat = c.env.get(x, y + 1, z) === B.water;
  if (afloat) {
    while (c.env.get(x, y + 1, z) === B.water) y++;
    c.base = y - 1;
    for (let u = -half; u <= half + 2; u++) for (let w = -beam - 1; w <= beam + 1; w++) for (let v = 2; v <= deck + top + 2; v++) c.set(u, v, w, B.air);
  } else c.prepare(half + 2, beam + 1, deck + top + 2, B.cobble);

  /** How wide the hull is at one place along it, at one height; -1 where there is none. The bow points right. */
  const width = (u: number, v: number) => {
    const short = v === deck ? 0 : Math.max(0, 3 - v);
    if (Math.abs(u) > half - short) return -1;
    const t = u / (half - short);
    const full = t > 0.45 ? Math.round(beam * (1 - ((t - 0.45) / 0.55) ** 1.6)) : t < -0.85 ? beam - 1 : beam;
    return Math.max(0, full - (v === 1 ? 1 : 0));
  };
  for (let v = 1; v <= deck; v++) {
    for (let u = -half; u <= half; u++) {
      const k = width(u, v);
      for (let w = -k; w <= k; w++) {
        const edge = Math.abs(w) === k || width(u - 1, v) < Math.abs(w) || width(u + 1, v) < Math.abs(w);
        const port = v === 2 && deck >= 4 && edge && Math.abs(w) === k && u % 3 === 0 && u !== 0 && u !== 3;
        const block = v === deck ? (edge ? stripe : p.floor) : v === 1 ? p.trim : !edge ? B.air : port ? B.glass : p.wall;
        c.set(u, v, w, block);
      }
    }
  }
  // A hold with a door in the side, on the bigger ones.
  if (deck >= 4) {
    for (let v = 2; v < deck; v++) for (const u of [0, 2]) c.set(u, v, -beam, p.wall);
    c.door(1, 2, -beam);
    shaped(c, 'wood_stairs', 1, 1, -beam - 1, AWAY);
    c.set(Math.round(half / 3), deck, 0, B.lamp);
    chest(c, -2, 2, beam - 1);
    c.set(4, 2, beam - 1, B.log);
    c.set(3, 2, beam - 1, B.log);
  }
  // Rail round the deck, with a gap where the gangway arrives.
  for (let u = -half; u <= half; u++) {
    const k = width(u, deck);
    for (let w = -k; w <= k; w++) {
      const edge = Math.abs(w) === k || width(u - 1, deck) < Math.abs(w) || width(u + 1, deck) < Math.abs(w);
      if (edge && !(w === -k && (u === -1 || u === 0))) c.set(u, deck + 1, w, rail(c, p));
    }
  }
  for (let i = 1; i <= deck; i++) {
    const u = i - deck - 1;
    for (let v = Math.min(1, c.groundAt(u, -beam - 1) + 1); v < i; v++) c.set(u, v, -beam - 1, p.wall);
    shaped(c, 'wood_stairs', u, i, -beam - 1, RIGHT);
  }
  // The captain's cabin at the back.
  const a = -half + 1;
  const b = a + pick(c.args.size, [3, 3, 4, 5, 6]);
  const walls = c.args.size >= 3 ? 3 : 2;
  for (let u = a; u <= b; u++) {
    for (let w = -beam; w <= beam; w++) {
      const edge = u === a || u === b || Math.abs(w) === beam;
      for (let v = 1; v <= walls; v++) {
        const window = v === 2 && (u === a ? Math.abs(w) <= 1 : u === a + 2 && Math.abs(w) === beam);
        c.set(u, deck + v, w, !edge ? B.air : window ? B.glass : (u === a || u === b) && Math.abs(w) === beam ? p.trim : p.wall);
      }
      c.set(u, deck + walls + 1, w, p.trim);
      if (edge) c.set(u, deck + walls + 2, w, rail(c, p));
    }
  }
  shaped(c, 'door', b, deck + 1, 0, LEFT);
  shaped(c, 'door', b, deck + 2, 0, LEFT, 1);
  c.set(b - 1, deck + walls + 1, 0, B.lamp);
  c.set(a + 1, deck + 1, beam - 1, B.table);
  chair(c, a + 2, deck + 1, beam - 1, RIGHT);
  // Masts and sails.
  const masts = pick(c.args.size, [[1], [1], [0, 6], [-1, 7], [-4, 3, 10]]);
  const wide = pick(c.args.size, [2, 3, 2, 3, 3]);
  const main = masts[Math.floor(masts.length / 2) - (masts.length === 2 ? 1 : 0)];
  for (const m of masts) {
    const h = top - (m === main ? 0 : 2);
    for (let v = deck + 1; v <= deck + h; v++) c.set(m, v, 0, B.log);
    for (let v = deck + 3; v <= deck + h - 1; v++) {
      const reach = v === deck + h - 1 ? wide - 1 : wide;
      for (let u = -reach; u <= reach; u++) c.set(m + u, v, 1, v === deck + 3 + Math.floor((h - 4) / 2) ? stripe : sail);
    }
    for (let u = -wide; u <= wide; u++) if (u) c.set(m + u, deck + h, 1, B.log);
    c.set(m, deck + h, 1, B.log);
  }
  // The flag: a lamp on purple.
  c.set(main, deck + top + 1, 0, B.log);
  for (let u = 1; u <= 3; u++) c.set(main - u, deck + top + 1, 0, u === 2 ? B.wool_yellow : B.wool_purple);
  if (c.args.size >= 4) for (const [u, w] of [[1, 0], [-1, 0], [0, -1]]) shaped(c, 'wood_slab', main + u, deck + top - 2, w, AWAY, 1);
  for (let u = half + 1; u <= half + 2; u++) c.set(u, deck + u - half - 1, 0, B.log);
  c.set(half + 1, deck, 0, B.log);
  c.set(half - 2, deck + 1, 0, B.log);
  c.set(half - 2, deck + 2, 0, B.lamp);
};

const rocket: Gen = (c) => {
  const p = palette(c.args.material, { wall: B.wool_white, trim: B.wool_red, roof: B.wool_red, floor: B.stone });
  const accent = c.args.material === 'auto' ? B.wool_red : p.trim;
  const r = pick(c.args.size, [2, 2, 2, 3, 3]);
  const h = pick(c.args.size, [7, 9, 12, 16, 20]);
  const tower = c.args.size >= 4;
  c.prepare(r + 4, r + 3, h + 2 * r + 5, B.cobble);
  disc(r + 2, (u, w, edge) => c.set(u, 0, w, edge ? B.wool_yellow : B.stone));
  disc(r, (u, w, edge) => {
    c.set(u, 0, w, B.cobble);
    for (let v = 1; v <= h; v++) if (edge) c.set(u, v, w, v === h - 1 || v === 3 ? accent : p.wall);
    c.set(u, h + 1, w, p.wall);
  });
  // The pointed nose.
  let y = h + 2;
  for (let k = r - 1; k >= 0; k--) {
    disc(k, (u, w) => { c.set(u, y, w, accent); c.set(u, y + 1, w, accent); });
    y += 2;
  }
  c.set(0, y, 0, B.lamp);
  // Fins at both sides and the back; the door is in front.
  const fin = Math.max(3, Math.floor(h / 3));
  for (const [du, dw] of [[1, 0], [-1, 0], [0, 1]]) {
    for (let k = 1; k <= r; k++) {
      for (let v = 1; v <= fin - (k - 1) * 2 + 1; v++) c.set(du * (r + k), v, dw * (r + k), accent);
    }
    c.set(du * (r + 1), fin + 1, dw * (r + 1), accent);
  }
  // A round window in front, high up.
  const eye = h - 4;
  for (const [u, v] of [[0, 0], [0, 1], [0, -1], [1, 0], [-1, 0]]) c.set(u, eye + v, -r, u || v ? accent : B.glass);
  c.set(0, eye + 1, -r, B.glass);
  c.set(0, eye + 2, -r, accent);
  c.door(0, 1, -r);
  // Inside: the pilot's seat and controls, and on the taller ones a deck by the window.
  chair(c, 0, 1, r - 1, AWAY);
  c.set(r - 1, 1, 0, B.table);
  c.set(-r + 1, 1, 0, B.lamp);
  if (c.args.size >= 3) {
    const floor = eye - 2;
    disc(r, (u, w, edge) => { if (!edge) c.set(u, floor, w, B.planks); });
    chair(c, 0, 1, 0, AWAY);
    for (let v = 1; v <= floor; v++) shaped(c, 'ladder', 0, v, r - 1, AWAY);
    c.set(r - 1, floor + 1, 0, B.lamp);
  }
  // A launch tower standing beside the big ones.
  if (tower) {
    const u = r + 3;
    for (let v = 1; v <= h; v++) {
      for (const w of [0, 2]) c.set(u + 1, v, w, B.log);
      if (v % 4 === 0) for (let w = 0; w <= 2; w++) { c.set(u + 1, v, w, B.log); c.set(u, v, w, B.planks); }
      shaped(c, 'ladder', u, v, 2, RIGHT);
    }
    for (let x = r + 1; x < u; x++) c.set(x, Math.floor(h / 4) * 4, 0, B.planks);
    c.set(u + 1, h + 1, 0, B.lamp);
  }
};

const treasureCave: Gen = (c) => {
  const auto = c.args.material === 'auto' || c.args.material === 'stone';
  const p = palette(c.args.material, { wall: B.stone, trim: B.cobble, roof: B.stone, floor: B.cobble });
  const hu = pick(c.args.size, [4, 5, 6, 7, 9]);
  const hw = pick(c.args.size, [3, 4, 5, 6, 7]);
  const h = pick(c.args.size, [4, 5, 6, 7, 8]);
  c.prepare(hu, hw + 1, h + 4, B.cobble);
  const height = (u: number, w: number) => {
    const back = w > 0 ? Math.max(0, 1 - (w / (hw + 1)) ** 2) : 1;
    const base = (h + 1.4) * Math.max(0, 1 - (u / (hu + 0.6)) ** 2) ** 0.75 * back ** 0.45;
    // Lumpy, and never lower than the arch needs.
    return Math.max(Math.abs(u) <= 2 ? 5 : 1, Math.round(base + c.rand(u >> 1, w >> 1) * 1.8 - 0.9 - (w === -hw && Math.abs(u) > 2 ? 1 : 0)));
  };
  for (let u = -hu; u <= hu; u++) {
    for (let w = -hw; w <= hw; w++) {
      const high = height(u, w);
      for (let v = 1; v <= high; v++) {
        const rock = auto ? (c.rand(u, v, w) < 0.6 ? B.stone : B.cobble) : p.wall;
        c.set(u, v, w, v === high && auto && c.rand(w, u) < 0.8 ? B.grass : rock);
      }
    }
  }
  // The way in, and the cave behind it.
  const chamber = { u: Math.max(2, hu - 2), w0: Math.min(0, 2 - hw), w1: hw - 1 };
  for (let w = -hw; w <= chamber.w0; w++) for (let u = -1; u <= 1; u++) for (let v = 0; v <= 3; v++) c.set(u, v, w, v ? B.air : p.floor);
  for (let u = -chamber.u; u <= chamber.u; u++) {
    for (let w = chamber.w0; w <= chamber.w1; w++) {
      const tall = Math.max(3, Math.round((h - 1) * (1 - (u / (chamber.u + 1)) ** 2) ** 0.5));
      for (let v = 1; v <= tall; v++) c.set(u, v, w, B.air);
      c.set(u, 0, w, c.rand(w, 7, u) < 0.45 ? B.sand : p.floor);
      // A roof over every bit of it, and rock all round.
      c.set(u, tall + 1, w, p.trim);
      if (height(u, w) < tall + 1) c.set(u, tall + 2, w, p.trim);
      for (const [a, b] of [[u - 1, w], [u + 1, w], [u, w - 1], [u, w + 1]]) {
        const beside = Math.abs(a) > chamber.u || b > chamber.w1 || (b < chamber.w0 && Math.abs(a) > 1);
        if (beside) for (let v = 0; v <= tall; v++) c.set(a, v, b, c.rand(a, v, b) < 0.6 ? p.wall : p.trim);
      }
    }
  }
  for (const u of [-2, 2]) for (let v = 1; v <= 3; v++) c.set(u, v, -hw, B.log);
  c.fill(-2, 4, -hw, 2, 4, -hw, B.log);
  for (const u of [-3, 3]) {
    for (let v = 1; v <= 2; v++) c.set(u, v, -hw - 1, B.log);
    c.set(u, 3, -hw - 1, B.lamp);
  }
  // Treasure at the back: a chest, heaps of gold and glowing crystals.
  const back = chamber.w1;
  chest(c, 0, 1, back);
  for (const u of [-1, 1]) c.set(u, 1, back, B.wool_yellow);
  c.set(1, 2, back, B.wool_yellow);
  if (c.args.size >= 2) { c.set(2, 1, back, B.wool_yellow); c.set(-1, 1, back - 1, B.wool_yellow); }
  const side = chamber.u;
  for (const [u, w, tall] of [[-side, back, 2], [side, back - 1, 3], [-side, chamber.w0 + 1, 1]]) {
    for (let v = 1; v <= Math.min(tall, c.args.size); v++) c.set(u, v, w, B.glass);
    c.set(u, Math.min(tall, c.args.size) + 1, w, B.lamp);
  }
  torch(c, -1, 2, -hw + 2, LEFT);
  torch(c, 1, 2, -hw + 2, RIGHT);
  c.set(0, Math.max(4, h - 1), Math.round((chamber.w0 + back) / 2), B.lamp);
  for (let u = -hu + 1; u < hu; u++) for (let w = -hw + 1; w < hw; w++) {
    const y = height(u, w);
    if (y > 2 && c.rand(u, 3, w) < 0.06 && (Math.abs(u) > chamber.u || y > h - 1)) c.set(u, y + 1, w, B.leaves);
  }
};

const playground: Gen = (c) => {
  const p = palette(c.args.material, { wall: B.planks, trim: B.log, roof: B.wool_blue, floor: B.sand });
  const slide = c.args.material === 'auto' ? B.wool_red : p.wall;
  const hu = pick(c.args.size, [6, 7, 9, 10, 11]);
  const hw = pick(c.args.size, [4, 4, 5, 6, 7]);
  const up = pick(c.args.size, [2, 3, 3, 4, 4]);
  c.prepare(hu, hw, up + 6, B.dirt, B.sand);
  for (let u = -hu; u <= hu; u++) {
    for (let w = -hw; w <= hw; w++) if ((Math.abs(u) === hu || Math.abs(w) === hw) && !(w === -hw && Math.abs(u) <= 1)) c.set(u, 1, w, rail(c, p));
  }
  for (const u of [-2, 2]) { c.set(u, 1, -hw, p.trim); c.set(u, 2, -hw, p.trim); c.set(u, 3, -hw, B.lamp); }
  // The slide: stairs up to a deck, and a long way down.
  const left = -hu + 1;
  for (let u = left; u <= left + 2; u++) for (let w = 0; w <= 2; w++) c.set(u, up, w, B.planks);
  for (const u of [left, left + 2]) for (const w of [0, 2]) {
    for (let v = 1; v < up; v++) c.set(u, v, w, p.trim);
    for (let v = up + 1; v <= up + 3; v++) c.set(u, v, w, v === up + 1 || c.args.size >= 2 ? p.trim : B.air);
  }
  for (let u = left; u <= left + 2; u++) c.set(u, up + 1, 2, rail(c, p));
  c.set(left, up + 1, 1, rail(c, p));
  if (c.args.size >= 2) {
    c.fill(left, up + 4, 0, left + 2, up + 4, 2, p.roof);
    c.set(left + 1, up + 5, 1, p.roof);
  }
  for (let i = 1; i <= up; i++) {
    for (let v = 1; v < i; v++) c.set(left + 1, v, i - 1 - up, B.planks);
    shaped(c, 'wood_stairs', left + 1, i, i - 1 - up, AWAY);
  }
  for (let i = 0; i < up; i++) {
    for (const w of [0, 1]) {
      for (let v = 1; v < up - i; v++) c.set(left + 3 + i, v, w, slide);
      shaped(c, 'stone_stairs', left + 3 + i, up - i, w, LEFT);
    }
  }
  // Swings.
  const seats = pick(c.args.size, [1, 1, 2, 2, 3]);
  const s0 = hu - 3 * seats - 2;
  const tall = pick(c.args.size, [4, 4, 5, 5, 6]);
  for (const u of [s0, s0 + 3 * seats + 1]) for (let v = 1; v <= tall; v++) c.set(u, v, 1, B.log);
  c.fill(s0, tall, 1, s0 + 3 * seats + 1, tall, 1, B.log);
  for (let k = 0; k < seats; k++) {
    const u = s0 + 2 + 3 * k;
    for (let v = 2; v < tall; v++) c.set(u, v, 1, B.fence);
    shaped(c, 'wood_slab', u, 1, 1, AWAY, 1);
    shaped(c, 'wood_slab', u - 1, 1, 1, AWAY, 1);
  }
  // A seesaw, a ball, and a bench to watch from.
  const s = Math.min(hu - 4, 3);
  c.set(s, 1, -hw + 2, B.wool_blue);
  for (let u = -2; u <= 2; u++) shaped(c, 'wood_slab', s + u, 2, -hw + 2);
  if (c.args.size >= 2) {
    c.set(hu - 2, 1, -hw + 2, B.wool_yellow);
    for (let u = -1; u <= 0; u++) c.set(u, 1, hw - 1, B.bench + way(c, AWAY) % 2);
  }
  if (c.args.size >= 4) for (const u of [-hu + 1, hu - 1]) { c.set(u, 1, hw - 1, B.log); c.set(u, 2, hw - 1, B.leaves); }
};

const windmill: Gen = (c) => {
  const p = palette(c.args.material, { wall: B.wool_white, trim: B.log, roof: B.brick, floor: B.planks });
  const cloth = c.args.material === 'auto' ? B.wool_yellow : p.wall === B.wool_white ? B.wool_red : B.wool_white;
  const r = pick(c.args.size, [2, 2, 3, 3, 4]);
  const h = pick(c.args.size, [7, 9, 12, 15, 18]);
  const long = pick(c.args.size, [3, 4, 6, 7, 9]);
  c.prepare(Math.max(r + 1, long), r + 2, h + long + 2, B.cobble);
  disc(r, (u, w, edge) => {
    c.set(u, 0, w, p.floor);
    for (let v = 1; v <= h; v++) {
      if (!edge) continue;
      const window = v % 5 === 4 && v < h && (u === 0 || w === 0);
      c.set(u, v, w, window ? B.glass : v <= 2 && c.args.material === 'auto' ? B.cobble : v === h ? p.trim : p.wall);
    }
    c.set(u, h + 1, w, p.roof);
  });
  for (let k = r - 1, y = h + 2; k >= 0; k--, y++) disc(k, (u, w) => c.set(u, y, w, p.roof));
  c.door(0, 1, -r);
  torch(c, 1, 2, -r - 1, AWAY);
  // Four sails on a hub in front, turning like a pinwheel.
  const hub = h - 1;
  const face = -r - 2;
  c.set(0, hub, -r - 1, B.log);
  c.set(0, hub, face, B.log);
  for (const [du, dv] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    for (let k = 1; k <= long; k++) {
      c.set(du * k, hub + dv * k, face, B.log);
      if (k >= 2) for (let s = 1; s <= (c.args.size >= 4 ? 2 : 1); s++) c.set(du * k + dv * s, hub + dv * k - du * s, face, cloth);
    }
  }
  // Sacks of grain, and a way up to the top window.
  c.set(-r + 1, 1, 0, B.wool_yellow);
  c.set(r - 1, 1, 0, B.table);
  chest(c, r - 1, 1, 1);
  c.set(0, h, 0, B.lamp);
  if (c.args.size >= 3) {
    const floor = h - 4;
    disc(r, (u, w, edge) => { if (!edge) c.set(u, floor, w, B.planks); });
    for (let v = 1; v <= floor; v++) shaped(c, 'ladder', 0, v, r - 1, AWAY);
    c.set(-r + 1, floor + 1, 0, B.wool_yellow);
  }
};

const marketStall: Gen = (c) => {
  const p = palette(c.args.material, { wall: B.planks, trim: B.log, roof: B.wool_red, floor: B.cobble });
  const n = pick(c.args.size, [1, 1, 2, 2, 3]);
  const a = pick(c.args.size, [1, 2, 2, 3, 3]);
  const step = 2 * a + 3;
  const hu = Math.floor((n * step) / 2);
  c.prepare(hu, 3, 7, B.cobble);
  const stripes = c.args.material === 'auto' ? [B.wool_red, B.wool_blue, B.wool_green]
    : [p.roof, B.wool_blue, B.wool_yellow];
  const goods = [B.wool_red, B.wool_yellow, B.wool_green, B.flower, B.wool_purple, B.lamp];
  for (let i = 0; i < n; i++) {
    const m = Math.round((i - (n - 1) / 2) * step);
    for (let u = -a; u <= a; u++) for (let w = -1; w <= 1; w++) c.set(m + u, 0, w, p.floor);
    for (const u of [-a, a]) for (const w of [-1, 1]) for (let v = 1; v <= (w < 0 ? 3 : 4); v++) c.set(m + u, v, w, p.trim);
    for (let u = -a; u <= a; u++) {
      const stripe = (u + a) % 2 ? B.wool_white : stripes[i % stripes.length];
      for (let w = -2; w <= 1; w++) c.set(m + u, w < 0 ? 4 : 5, w, stripe);
      // A scalloped edge in front.
      if ((u + a) % 2 === 0) c.set(m + u, 3, -2, stripe);
    }
    // The counter with things to sell, and shelves behind.
    for (let u = -a + 1; u <= a - 1; u++) {
      c.set(m + u, 1, -1, B.table);
      c.set(m + u, 2, -1, goods[(u + a + i * 2) % goods.length]);
    }
    for (let u = -a + 1; u <= a - 1; u++) {
      c.set(m + u, 1, 1, p.wall);
      c.set(m + u, 2, 1, p.wall);
      c.set(m + u, 2, 0, B.shelf);
    }
    if (c.args.size >= 2) chest(c, m + a - 1, 1, 0);
    c.set(m - a, 1, 0, B.log);
    torch(c, m - a, 2, 0);
  }
};

const dinosaur: Gen = (c) => {
  const p = palette(c.args.material, { wall: B.wool_green, trim: B.wool_yellow, roof: B.wool_yellow, floor: B.grass });
  const long = pick(c.args.size, [3, 4, 5, 6, 8]);
  const deep = pick(c.args.size, [2, 2, 2.5, 3, 4]);
  const thick = pick(c.args.size, [1, 1, 2, 2, 3]);
  const leg = pick(c.args.size, [2, 2, 3, 4, 5]);
  const neck = pick(c.args.size, [3, 4, 5, 7, 9]);
  const mid = leg + Math.round(deep);
  const end = long + Math.ceil(neck / 2);
  c.prepare(long + neck + 3, thick + 1, mid + neck + 6, B.dirt);
  blob(c, [0, mid, 0], [long, deep, thick], p.wall);
  // Tail down to the ground.
  limb(c, [-long + 1, mid, 0], [-long - neck * 0.6, leg - 1, 0], Math.min(thick, deep) * 0.9, 0.5, p.wall);
  limb(c, [-long - neck * 0.6, leg - 1, 0], [-long - neck, 1, 0], 0.5, 0.5, p.wall);
  // Legs, with toes toward the head.
  const foot = Math.max(1, Math.round(long * 0.6));
  for (const u of [-foot, foot]) {
    for (const w of [-thick, thick]) {
      for (let v = 1; v <= mid; v++) {
        c.set(u, v, w, p.wall);
        if (c.args.size >= 3) c.set(u - 1, v, w, p.wall);
      }
      c.set(u + 1, 1, w, p.trim);
    }
  }
  const head: P3 = [end + 1, mid + neck, 0];
  limb(c, [long - 1.5, mid + 0.5, 0], [end, head[1] - 1, 0], Math.min(thick, deep * 0.7), pick(c.args.size, [0.6, 0.6, 1, 1.2, 1.5]), p.wall);
  const nod = pick(c.args.size, [1.2, 1.5, 2, 2.5, 3]);
  const jaw = Math.max(1, thick - 1);
  blob(c, head, [nod, Math.max(1, nod * 0.7), jaw], p.wall);
  blob(c, [head[0] + nod, head[1] - 0.5, 0], [nod * 0.8, Math.max(0.8, nod * 0.5), jaw], p.wall);
  const nose = head[0] + Math.round(nod * 1.7);
  for (let u = nose - 1; u <= nose; u++) c.set(u, head[1] - 1, -jaw, B.wool_red);
  for (const w of [-jaw, jaw]) c.set(head[0], head[1] + (c.args.size >= 3 ? 1 : 0), w, B.wool_blue);
  // Yellow plates along the back and up the neck, and a pale tummy.
  const plate = (u: number, v: number) => { c.set(u, v, 0, p.trim); if (c.args.size >= 4) c.set(u, v + 1, 0, p.trim); };
  for (let u = -long + 1; u <= long - 2; u += 2) plate(u, mid + Math.floor(deep * Math.sqrt(Math.max(0, 1.15 - (u / long) ** 2))) + 1);
  for (let u = -foot + 1; u < foot; u++) for (let w = -thick + 1; w < thick; w++) c.set(u, mid - Math.round(deep), w, p.trim);
  if (thick === 1) for (let u = -foot + 1; u < foot; u++) c.set(u, mid - Math.round(deep), 0, p.trim);
};

const dragon: Gen = (c) => {
  const p = palette(c.args.material, { wall: B.wool_purple, trim: B.wool_yellow, roof: B.wool_red, floor: B.grass });
  const wing = c.args.material === 'auto' ? B.wool_red : p.trim;
  const k = pick(c.args.size, [1, 1.25, 1.6, 1.95, 2.3]);
  const at = (n: number) => Math.round(n * k);
  c.prepare(at(6.5) + 1, at(3.7), at(9.2) + 1, B.dirt);
  // Sitting: a round body, two front paws and two haunches.
  const body = 1 + at(2);
  blob(c, [0, body, 0], [2 * k, 2.2 * k, 1.8 * k], p.wall);
  for (const s of [-1, 1]) {
    blob(c, [s * 1.8 * k, 1 + 0.6 * k, 0.5 * k], [1.1 * k, 1.1 * k, 1.5 * k], p.wall);
    limb(c, [s * 1.1 * k, body, -1.2 * k], [s * 1.2 * k, 1, -1.9 * k], 0.55 * k, 0.45 * k, p.wall);
    for (const d of [0, 1]) c.set(at(s * 1.2) + s * d, 1, -at(1.9) - 1, p.trim);
    // Wings: a bone up and out, with skin hanging from it in points.
    const w = at(1.2);
    const root = at(1.2);
    const elbow = at(3.6);
    const tip = at(6.5);
    for (let u = root; u <= tip; u++) {
      const upper = u <= elbow ? at(4) + ((u - root) / (elbow - root)) * at(4) : at(8) - ((u - elbow) / (tip - elbow)) * at(2.5);
      const lower = at(3) + ((u - root) / (tip - root)) * at(1.5) + ((u - root) % Math.max(2, at(1.8)) === 0 ? -1 : 0);
      for (let v = Math.round(lower); v < Math.round(upper); v++) c.set(s * u, v, w, wing);
      c.set(s * u, Math.round(upper), w, p.wall);
    }
    limb(c, [s * 0.5 * k, 3.5 * k, 0.8 * k], [s * root, at(4), w], 0.5, 0.5, p.wall);
    // Horns.
    limb(c, [s * 0.9 * k, 7.6 * k, -1.2 * k], [s * 1.8 * k, 9.2 * k, -0.4 * k], 0.5, 0.5, p.trim);
  }
  limb(c, [0, body + k, -0.4 * k], [0, 6.2 * k, -1.4 * k], 1.1 * k, 0.9 * k, p.wall);
  blob(c, [0, 6.8 * k, -1.6 * k], [1.5 * k, 1.2 * k, 1.3 * k], p.wall);
  blob(c, [0, 6.3 * k, -2.9 * k], [0.9 * k, 0.7 * k, 1.1 * k], p.wall);
  // Friendly eyes, nostrils and a smile.
  const face = -at(2.9);
  const snout = -at(2.9) - Math.round(1.1 * k);
  const eye = Math.max(1, at(0.8));
  for (const s of [-1, 1]) {
    c.set(s * eye, at(7.2), face, B.wool_blue);
    c.set(s * eye, at(7.2) + 1, face, B.wool_white);
  }
  for (let u = -Math.floor(0.7 * k); u <= Math.floor(0.7 * k); u++) c.set(u, at(6) - 1, snout + 1, B.wool_red);
  // Pale tummy and the tail curled round to the front.
  for (let v = 2; v <= at(5); v++) {
    for (let u = -Math.floor(0.8 * k); u <= Math.floor(0.8 * k); u++) {
      let w = -at(4);
      while (w < 0 && !c.has(u, v, w)) w++;
      if (c.has(u, v, w)) c.set(u, v, w, p.trim);
    }
  }
  limb(c, [0, 1 + 0.4 * k, 1.5 * k], [3.2 * k, 1, 2.2 * k], 0.8 * k, 0.6 * k, p.wall);
  limb(c, [3.2 * k, 1, 2.2 * k], [4.2 * k, 1, -0.5 * k], 0.6 * k, 0.45 * k, p.wall);
  limb(c, [4.2 * k, 1, -0.5 * k], [3.4 * k, 1, -2 * k], 0.45 * k, 0.4, p.wall);
  c.set(at(3.4) - 1, 1, -at(2), p.trim);
  c.set(at(3.4), 2, -at(2), p.trim);
};

const maze: Gen = (c) => {
  const p = palette(c.args.material, { wall: B.leaves, trim: B.log, roof: B.leaves, floor: B.sand });
  const n = pick(c.args.size, [4, 5, 6, 8, 10]);
  const tall = pick(c.args.size, [2, 2, 2, 3, 3]);
  const span = 2 * n + 1;
  c.prepare(n + 1, n + 1, tall + 5, B.dirt);
  const open = new Set<number>();
  const id = (x: number, z: number) => x * span + z;
  const start = 2 * Math.floor(n / 2) + 1;
  // Wander and knock through walls; back up when stuck. Every square gets reached.
  const stack: [number, number, number][] = [[start, 1, 0]];
  let goal = stack[0];
  open.add(id(start, 1));
  for (let step = 0; stack.length; step++) {
    const [x, z, d] = stack[stack.length - 1];
    const next = [[2, 0], [-2, 0], [0, 2], [0, -2]].map(([dx, dz]) => [x + dx, z + dz])
      .filter(([a, b]) => a > 0 && b > 0 && a < span - 1 && b < span - 1 && !open.has(id(a, b)));
    if (!next.length) { stack.pop(); continue; }
    const [a, b] = next[Math.floor(c.rand(step, x, z) * next.length)];
    open.add(id((x + a) / 2, (z + b) / 2));
    open.add(id(a, b));
    stack.push([a, b, d + 1]);
    if (d + 1 > goal[2]) goal = stack[stack.length - 1];
  }
  open.add(id(start, 0));
  for (let x = 0; x < span; x++) {
    for (let z = 0; z < span; z++) {
      c.set(x - n, 0, z - n, p.floor);
      if (!open.has(id(x, z))) for (let v = 1; v <= tall; v++) c.set(x - n, v, z - n, p.wall);
    }
  }
  // Lamps at the way in, and a flag over the prize at the far end.
  for (const u of [-1, 1]) {
    for (let v = 1; v <= tall; v++) c.set(start - n + u, v, -n, p.trim);
    c.set(start - n + u, tall + 1, -n, B.lamp);
  }
  const [gx, gz] = [goal[0] - n, goal[1] - n];
  c.set(gx, 0, gz, B.lamp);
  chest(c, gx, 1, gz);
  const post = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([du, dw]) => [gx + du, gz + dw]).find(([u, w]) => !open.has(id(u + n, w + n)))!;
  for (let v = tall + 1; v <= tall + 3; v++) c.set(post[0], v, post[1], B.log);
  c.set(post[0] + 1, tall + 3, post[1], B.wool_red);
};

const snowman: Gen = (c) => {
  const p = palette(c.args.material, { wall: B.snow, trim: B.snow, roof: B.wool_purple, floor: B.snow });
  const hat = p.wall === B.wool_purple ? B.wool_blue : B.wool_purple;
  const scarf = p.wall === B.wool_red ? B.wool_green : B.wool_red;
  const big = pick(c.args.size, [2, 3, 4, 5, 6]);
  const middle = pick(c.args.size, [2, 2, 3, 4, 4]);
  const head = pick(c.args.size, [1, 1, 2, 2, 3]);
  const y1 = big + 1;
  const y2 = y1 + big + middle - 1;
  const y3 = y2 + middle + head;
  c.prepare(big + middle + 1, big + 1, y3 + head * 2 + 4, B.dirt);
  for (const [y, r] of [[y1, big], [y2, middle], [y3, head]]) blob(c, [0, y, 0], [r, r, r], p.wall, r > 2);
  // Scarf, with an end hanging down.
  disc(head, (u, w) => c.set(u, y3 - head, w, scarf));
  for (let v = 0; v <= middle; v++) c.set(1, y3 - head - v, -(v ? middle : head) - 1, scarf);
  // Face: coal eyes, a long yellow nose and a smile.
  for (const u of [-1, 1]) c.set(u, y3 + (head > 1 ? 1 : 0), -head - (head > 1 ? 0 : 1), B.coal_block);
  for (let w = 1; w <= (c.args.size >= 4 ? 2 : 1); w++) c.set(0, y3, -head - w, B.wool_yellow);
  for (let v = 0; v < middle; v++) c.set(0, y2 + (v % 2 ? -v : v), -middle, B.coal_block);
  // Stick arms, waving.
  for (const s of [-1, 1]) {
    limb(c, [s * middle, y2, 0], [s * (middle + big), y2 + (s > 0 ? big : 1), 0], 0.5, 0.5, B.log);
    c.set(s * (middle + big), y2 + (s > 0 ? big : 1) + 1, 0, B.fence);
  }
  disc(head + 1, (u, w) => c.set(u, y3 + head + 1, w, hat));
  for (let v = 2; v <= head + 2; v++) disc(Math.max(1, head - 1), (u, w) => c.set(u, y3 + head + v, w, v === 2 ? scarf : hat));
};

export const LANDMARKS = {
  pirate_ship: pirateShip, rocket, treasure_cave: treasureCave, playground, windmill, market_stall: marketStall, dinosaur, dragon, maze, snowman,
} satisfies Record<string, Gen>;
