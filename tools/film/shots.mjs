// The shots. node shots.mjs [--tall] [--draft] <id> ...
import fs from 'node:fs';
import * as F from './film.mjs';
import { landShots } from './more.mjs';
import { lifeShots } from './life.mjs';
import { raidShots } from './raid.mjs';
const { Film, buildServer, lastBuild, look, glide, ease, lerp, orbit, skim, pilot, setTime, sheet, OUT, TMP } = F;

const args = process.argv.slice(2);
const tall = args.includes('--tall');
const draft = args.includes('--draft');
const out = draft ? TMP : OUT;
const port = Number(process.env.FILM_PORT || 8530);
let last;
const open = async (o) => (last = await Film.open({ port, tall, ...o }));
const shoot = (f, id, s, cam, o = {}) => f.shoot(id, s, cam, { out, ...o });

const WORLDS = `${TMP}/worlds`;
const CASTLE = [-100, 34, 118];

/** Builds something once, by asking Pip, and keeps the world for the shots that need it. */
async function prepare(name, world, build) {
  const file = `${WORLDS}/${name}.json`;
  if (!fs.existsSync(file)) {
    const f = await Film.open({ port, world, name: 'Cam', distance: 5, detail: 'normal' });
    const answers = await build(f);
    await f.run('game.state.save(process.env.DATA_DIR)');
    await f.close(true);
    fs.mkdirSync(WORLDS, { recursive: true });
    fs.copyFileSync(`${f.dir}/world.json`, file);
    fs.rmSync(f.dir, { recursive: true, force: true });
    if (answers) fs.writeFileSync(`${WORLDS}/${name}.txt`, answers.join('\n'));
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
/** The saved world with changes: settings, bags, time. */
const from = (saved, { time, weather, settings = {}, players = {}, days } = {}) => {
  const w = structuredClone(saved);
  if (time !== undefined) w.time = time;
  if (weather) w.weather = { kind: weather, left: 1e9 };
  w.game.settings = { ...w.game.settings, ...settings };
  w.game.data.survival = { players: Object.fromEntries(Object.entries(players).map(([n, { bag = [], ...rest }]) => [`@${n.toLowerCase()}`, { bag: Array.from({ length: 36 }, (_, i) => (bag[i] ? { item: bag[i][0], count: bag[i][1] ?? 1 } : null)), seen: [], ...rest }])) };
  if (days !== undefined) w.game.data.creatures = { seconds: days * 600 };
  return { saved: w };
};
const castleWorld = () => prepare('castle', { time: 0.4 }, async (f) => {
  const c = look([-60, 60, 165], CASTLE, 55);
  const a = await f.actor('Sam');
  a.at([-100, 36, 150]).face([-100, 36, 128]);
  await f.park([-100, 60, 170]);
  await f.pass(1, c);
  const said = 'build a huge castle here';
  const reply = await f.answer(a.ask(said, [-100, 34, 128]), c);
  await f.pass(6, c);
  return [said, reply];
});

const TORCH = 21;
/** The castle with torches in the field and Defense plants before the gate, grown. */
const siegeWorld = async () => prepare('siege', from(await castleWorld(), { settings: { mods: { garden: true } } }), async (f) => {
  const a = await f.actor('Sam');
  a.at([-100, 45, 150]);
  await f.pass(0.5, look([-60, 60, 165], CASTLE, 55));
  const got = await f.run(`
    const { B, isSoil } = shared;
    const player = game.players.find((p) => p.name === 'Sam');
    const top = (x, z) => { let y = 62; while (y > 0 && !shared.isSolid(game.getBlock(x, y, z))) y--; return y; };
    const clear = (x, z) => { const y = top(x, z); if (y < 32 || y > 38 || !isSoil(game.getBlock(x, y, z))) return 0; if (game.getBlock(x, y + 1, z)) game.setBlock(x, y + 1, z, 0); return y + 1; };
    let torches = 0, plants = 0;
    // An open, level field of sand to the west and south of the castle, like the beach beside it: trees and flowers dug up.
    const lie = new Map();
    for (let x = -186; x <= -76; x++) for (let z = 88; z <= 178; z++) {
      if (x > -122 && z < 148) continue;
      let y = 60; while (y > 0 && (!shared.isSolid(game.getBlock(x, y, z)) || shared.isLeaves(game.getBlock(x, y, z)) || shared.isLog(game.getBlock(x, y, z)))) y--;
      if (y < 33 || shared.isWet(game.getBlock(x, y + 1, z)) || !isSoil(game.getBlock(x, y, z))) continue;
      // Level inside, and as the land lies at its edges.
      const inside = Math.min(x + 186, 178 - z, z - 88) / 4;
      const h = Math.round(Math.min(34 + Math.max(0, 6 - inside), Math.max(34 - Math.max(0, 6 - inside), y)));
      for (let u = Math.max(h, y) + 1; u > h; u--) if (game.getBlock(x, u, z)) game.setBlock(x, u, z, 0);
      for (let u = Math.min(y, h) - 1; u <= h; u++) game.setBlock(x, u, z, B.sand);
      if (shared.isFlower(game.getBlock(x, h + 1, z))) game.setBlock(x, h + 1, z, 0);
    }
    for (let x = -184; x <= -76; x++) for (let z = 90; z <= 176; z++) if (x < -123 || z > 149) for (let y = 33; y < 56; y++) { const b = game.getBlock(x, y, z); if (b && (shared.isLeaves(b) || shared.isLog(b) || shared.isFlower(b))) game.setBlock(x, y, z, 0); }
    for (const [x, z] of [[-108,150],[-92,150],[-117,157],[-104,163],[-94,163],[-82,156],[-112,169],[-98,170],[-86,168],[-74,148],[-72,162], ...[-124,-131,-138,-145,-152,-159].flatMap((x) => [[x, 112], [x - 3, 139]]), [-132,120],[-138,119],[-146,121],[-152,131],[-147,133],[-160,119],[-162,132],[-168,125],[-130,133],[-140,133],[-128,126],[-142,125],[-156,126],[-150,118],[-136,132],[-122,150],[-134,152]]) {
      const y = clear(x, z); if (y && game.setBlock(x, y, z, ${TORCH})) torches++;
    }
    const plant = (x, z, name) => { const y = clear(x, z); if (y && game.edit(player, [x, y, z, B[name]])) plants++; };
    for (let x = -113; x <= -87; x += 2) if (Math.abs(x + 100) > 1) plant(x, 158, 'rootknot');
    for (let x = -112; x <= -88; x += 3) if (Math.abs(x + 100) > 1) plant(x, 156, 'pinchfern');
    for (let x = -114; x <= -86; x += 3) if (Math.abs(x + 100) > 1) plant(x, 153, 'breezebell');
    for (const x of [-106, -103, -97, -94]) plant(x, 161, 'syrupmoss');
    return [torches, plants];`);
  console.log('torches and plants', got);
  await f.pass(12, look([-60, 60, 165], CASTLE, 55));
});

const KIT = [['diamond_sword'], ['bow'], ['arrow', 64], ['arrow', 64], ['arrow', 64], ['apple', 20], ['lanternstone_sword'], ['shield'], ['arrow', 64], ['iron_helmet'], ['iron_chest'], ['iron_legs'], ['iron_boots'], ['diamond_sword'], ['diamond_helmet'], ['diamond_chest'], ['diamond_legs'], ['diamond_boots']];
const RAID = { raiders: 40, extra: 100, waves: 1, seconds: 600, atOnce: 24, toughness: 12, hunt: true, near: 8, health: 100, attack: 50 };
const HOSTILE = ['mossling', 'dustnip', 'grumblestone', 'glumcap'];
/** How many monsters are on the field: only those round the castle. */
const count = (f) => f.run(`return game.entities.filter((e) => ${JSON.stringify(HOSTILE)}.includes(e.kind) && Math.hypot(e.pos[0] + 122, e.pos[2] - 132) < 48).length`);

/** The siege: survival at night, four who defend, and somebody to call creatures from the Developer menu's buttons. */
async function siege({ time = 0.775, raid = {}, bags = {} } = {}) {
  const f = await open({ name: 'Cam', world: from(await siegeWorld(), {
    time, settings: { mode: 'survival', peaceful: true, mods: { garden: true }, features: { ...(await siegeWorld()).game.settings.features, raid: { ...RAID, ...raid }, creatures: { on: false, attack: 25 } } },
    players: Object.fromEntries(['Sam', 'Tess', 'Leo', 'Ana'].map((n) => [n, { bag: bags[n] ?? KIT, hunger: 20 }])),
  }) });
  await f.park([-100, 47, 118]);
  const team = {};
  for (const n of ['Sam', 'Tess', 'Leo', 'Ana']) {
    const a = (team[n] = await f.actor(n));
    const set = n === 'Sam' || n === 'Ana' ? 14 : 9;
    for (let i = 0; i < 4; i++) a.tell('armor:wear', { from: set + i });
    a.tell('survival:select', { slot: 0 });
    a.at([-100, 36, 146]);
  }
  // In the castle too: raiders come from round about every player, and nobody else is far off.
  team.caller = await f.actor('Kit');
  team.caller.at([-100, 36, 101]);
  f.team = team;
  f.ground = (x, z) => f.ev(`(()=>{let y=62;const w=speechcraft.world;while(y>0&&[0,${TORCH}].includes(w.getBlock(${Math.floor(x)},y,${Math.floor(z)}))||[12,13,14,15,16,17,18].includes(-1))y--;return y+1})()`);
  /** Presses the menu's "Call a ..." from somebody standing at each spot, looking at the castle. */
  f.callAt = async (spots, to) => {
    let i = 0;
    for (const [x, z, kind] of spots) {
      const y = await f.run(`let y=62;while(y>0&&!shared.isSolid(game.getBlock(${Math.floor(x)},y,${Math.floor(z)})))y--;return y+1`);
      const yaw = to ? Math.atan2(-(to[0] - x), -(to[2] - z)) : -Math.PI / 2;
      team.caller.at([x, y, z], yaw, 0);
      team.caller.tell('creatures:spawn', { kind });
      if (++i % 35 === 0) { await sleep(30); await f.pass(2); }
    }
    await sleep(40);
    team.caller.at([-100, 36, 101]);
  };
  return f;
}
const sleep = F.sleep;

/** The top of the land, by column, as the server has it. */
const floor = (f, spots) => f.run(`return ${JSON.stringify(spots.map(([x, z]) => [Math.floor(x), Math.floor(z)]))}.map(([x,z])=>{let y=62;while(y>0&&!shared.isSolid(game.getBlock(x,y,z)))y--;return y+1})`);

/**
 * The raid comes over the west field with everything the game lets there be: 24 raiders at once, and more called with the
 * Developer menu's buttons. Two stand out in the field and fall back to the wall, two shoot from the top of it.
 * `step(t)` moves them all; call it before each frame.
 */
async function horde(o = {}) {
  const f = await siege(o);
  const { Sam, Tess, Leo, Ana } = f.team;
  const c = look([-166, 50, 142], [-112, 40, 122], 45);
  const top = async (z) => { for (let x = -123; x < -112; x++) { const [y] = await floor(f, [[x, z]]); if (y >= 41) return [x + 0.5, y, z + 0.5]; } throw new Error('no wall'); };
  const [T, A] = [await top(122), await top(113)];
  console.log('on the wall', T, A);
  Tess.at(T).face([-150, 36, 130]);
  Ana.at(A).face([-150, 36, 130]);
  const from = o.out ?? -133;
  const line = Array.from({ length: 40 }, (_, i) => -160 + i);
  const [g1, g2] = [await floor(f, line.map((x) => [x, 136])), await floor(f, line.map((x) => [x, 124]))];
  const y = (g, x) => g[Math.max(0, Math.min(39, Math.floor(x + 160)))];
  const stand = (a, g, x, z) => a.at([x, y(g, x), z], Math.PI / 2, 0);
  stand(Sam, g1, from, 136.5); stand(Leo, g2, from, 124.5);
  await f.run('game.changeSettings({peaceful:false}); return startRaid(game)');
  await f.pass(4.7, c);
  await f.run('const was = dice.roll; dice.roll = () => { dice.roll = was; return 0.5; };');
  const spots = [];
  const kinds = ['mossling', 'grumblestone', 'mossling', 'dustnip', 'mossling', 'mossling', 'grumblestone', 'mossling', 'glumcap', 'mossling', 'dustnip', 'mossling'];
  const calls = o.calls ?? 56;
  for (let i = 0; i < calls; i++) spots.push([from - 5 - ((i * 0.7548) % 1) * 14, 114 + ((i * 0.5698) % 1) * 33, kinds[i % kinds.length]]);
  await f.callAt(spots, [-100, 0, 128]);
  await f.pass(0.6, c);
  let t0;
  const back = o.back ?? 3.2;
  let shots = 0;
  const step = async () => {
    t0 ??= f.clock;
    const t = f.clock - t0;
    const x = Math.min(-121.5, from + t * back);
    if (x < -121.5 || !step.there) { stand(Sam, g1, x, 136.5 - Math.min(6, t * 0.5)); stand(Leo, g2, x, 124.5); step.there = x >= -121.5; }
    // A shot each in turn, at whatever is nearest.
    const due = Math.floor(t / 0.75);
    if (due > shots) {
      shots = due;
      const near = await f.run(`const from=${JSON.stringify([-119.5, 42, 118])};const list=game.entities.filter(e=>${JSON.stringify(HOSTILE)}.includes(e.kind)).map(e=>({pos:e.pos,vel:e.vel,id:e.id,h:e.def.height})).sort((a,b)=>Math.hypot(...a.pos.map((v,i)=>v-from[i]))-Math.hypot(...b.pos.map((v,i)=>v-from[i])));return list.slice(0,12)`);
      const archer = shots % 2 ? Tess : Ana;
      const goal = near[Math.floor(Math.random() * near.length)];
      if (goal) shootAt(archer, goal);
      for (const a of [Sam, Leo]) {
        const foe = near.concat().sort((p, q) => Math.hypot(p.pos[0] - a.pos[0], p.pos[2] - a.pos[2]) - Math.hypot(q.pos[0] - a.pos[0], q.pos[2] - a.pos[2]))[0];
        if (foe && Math.hypot(foe.pos[0] - a.pos[0], foe.pos[2] - a.pos[2]) < 5) { a.face([foe.pos[0], foe.pos[1] + 0.6, foe.pos[2]]); a.send({ type: 'attack', id: foe.id }); }
      }
    }
  };
  /** Draws, and lets go at the next turn. */
  function shootAt(a, goal) {
    if (a.drawn) {
      const e = [a.pos[0], a.pos[1] + 1.5, a.pos[2]];
      const d = Math.hypot(goal.pos[0] - e[0], goal.pos[2] - e[2]);
      const time = d / 34;
      const to = [goal.pos[0] + goal.vel[0] * time, goal.pos[1] + goal.h / 2 + 10 * time * time, goal.pos[2] + goal.vel[2] * time];
      a.face(to);
      a.tell('tools:shoot', { yaw: a.yaw, pitch: a.pitch });
    } else a.face(goal.pos);
    a.tell('survival:select', { slot: 1 });
    a.tell('tools:draw');
    a.drawn = true;
  }
  return { f, step };
}

/** The nearest beach with deep water in front, near the coast. */
const shore = (f) => f.run(`for (let z = 40; z > -40; z -= 3) for (let x = 120; x < 240; x += 2) { const h = (a, b) => shared.heightAt(1337, a, b); if (h(x, z) >= 33 && h(x, z) <= 35 && h(x + 14, z) < 30 && h(x - 8, z) >= 33 && h(x, z + 8) >= 32 && h(x,z-8)>=32) return [x - 4, z]; } return [150, 0]`);
/**
 * The horde: 24 raiders, which is as many as the game lets be there at once, and some 74 more called with the Developer
 * menu's buttons. They stand close together before `lure`, players who fall back to the castle at `pace`, and come after
 * them. Call `step` before each frame.
 */
async function march({ time = 0.775, lead = -147, stop = -122, pace = 2.4, row = 125, calls = 1, lure = ['Sam', 'Leo'], wall = false, raid = {}, spread = 1, order, apart = 2 } = {}) {
  const f = await siege({ time, raid });
  const { Sam, Tess, Leo, Ana } = f.team;
  const c = look([lead - 14, 50, row + 20], [lead, 36, row], 50);
  const top = async (z) => { for (let x = -123; x < -112; x++) { const [y] = await floor(f, [[x, z]]); if (y >= 41) return [x + 0.5, y, z + 0.5]; } throw new Error('no wall'); };
  const [T, A] = [await top(row - 3), await top(row + 4)];
  Tess.at(T).face([-150, 36, row]);
  Ana.at(A).face([-150, 36, row]);
  const heights = {};
  for (const z of [row - apart, row + apart]) heights[z] = await floor(f, Array.from({ length: 70 }, (_, i) => [-180 + i, z]));
  const y = (x, z) => { const h = heights[z]; const u = Math.min(68, Math.max(0, x + 180 - 0.5)); const i = Math.floor(u); return h[i] + (h[i + 1] - h[i]) * Math.min(1, Math.max(0, (u - i - 0.3) / 0.4)); };
  const runners = lure.map((n, i) => [f.team[n], row + (i ? apart : -apart)]);
  const stand = (x, look = Math.PI / 2) => { for (const [a, z] of runners) a.at([x, y(x, z), z + 0.5], look, 0); };
  if (wall) { const [p, q] = [await top(row), await top(row + 8)]; Sam.at(p).face([-150, 36, row]); Leo.at(q).face([-150, 36, row]); } else { stand(lead + 12); for (const n of ['Sam', 'Leo']) if (!lure.includes(n)) f.team[n].at([-100, 36, 101]); }
  await f.run('game.changeSettings({peaceful:false}); return startRaid(game)');
  await f.pass(4.7, c);
  await f.run('const was = dice.roll; dice.roll = () => { dice.roll = was; return 0.5; };');
  await f.pass(0.8, c);
  if (!wall) stand(lead);
  const near = wall ? -120 : lead;
  // The slow stones in front, then the stumps, the quick little ones behind.
  const rows = order ?? [['mossling', 9, 6], ['grumblestone', 7, 7.6], ['mossling', 12, 9.2], ['dustnip', 8, 10.6], ['mossling', 12, 12], ['grumblestone', 5, 13.4], ['mossling', 7, 14.6], ['glumcap', 3, 15.6]];
  const spots = [];
  for (const [kind, n, back] of rows) { const m = Math.round(n * calls); for (let i = 0; i < m; i++) spots.push([near - back - 6 - Math.random() * 0.9, row + (((i + 0.5) / m - 0.5) * 22 + (Math.random() - 0.5) * 1.1) * spread, kind]); }
  // The caller looks east, along the way they will go, and each one appears six blocks before them.
  await f.callAt(spots, null);
  let t0;
  let turn = 0;
  const step = async () => {
    t0 ??= f.clock;
    const t = f.clock - t0;
    if (!wall) { const x = Math.min(stop, lead + t * pace); if (x < stop || step.x !== x) { step.x = x; stand(x, x < stop ? -Math.PI / 2 : Math.PI / 2); } }
    const due = Math.floor(t / 0.55);
    if (due <= turn) return;
    turn = due;
    const archers = wall ? [Tess, Ana, Sam, Leo] : [Tess, Ana];
    await volley(f, archers[turn % archers.length], 26);
  };
  step.f = f;
  return { f, step, T, A, row, lead };
}
const foes = (f, from, within = 99) => f.run(`const from=${JSON.stringify(from)};return game.entities.filter(e=>${JSON.stringify(HOSTILE)}.includes(e.kind)).map(e=>({pos:e.pos,vel:e.vel,id:e.id,kind:e.kind,h:e.def.height,d:Math.hypot(...e.pos.map((v,i)=>v-from[i]))})).filter(e=>e.d<${within}).sort((a,b)=>a.d-b.d).slice(0,24)`);
/** Lets go of the bow that was drawn last time, and draws again. */
async function volley(f, a, within = 30) {
  const list = await foes(f, a.pos, within);
  if (!list.length) return;
  const goal = list[Math.floor(Math.random() * Math.min(12, list.length))];
  if (a.drawn && f.clock - a.drawn > 0.4) {
    const e = [a.pos[0], a.pos[1] + 1.5, a.pos[2]];
    const time = Math.hypot(goal.pos[0] - e[0], goal.pos[2] - e[2]) / 33;
    a.face([goal.pos[0] + goal.vel[0] * time, goal.pos[1] + goal.h / 2 + 10 * time * time, goal.pos[2] + goal.vel[2] * time]);
    a.tell('tools:shoot', { yaw: a.yaw, pitch: a.pitch });
  } else a.face(goal.pos);
  a.tell('survival:select', { slot: 1 });
  a.tell('tools:draw');
  a.drawn = f.clock;
}
const answered = (f, asks) => { for (const a of asks) if (!a.told) { const r = a.answer(); if (r) { a.told = true; console.log(`  at ${a.film?.toFixed(2)} s "${a.text}", Pip answers at ${f.filmAt.toFixed(2)} s: "${r.reply}"`); } } };
const smooth = (points) => { const s = F.spline(points); return (k) => s(glide(k, 0.25)); };

// What to say, and where: [x, z], with a size to stand back by.
const VALLEY = [-100, 124];
const SNOW = [0, 324];
const BUILDS = {
  'pirate-ship': ['build a huge pirate ship', [168, 14], 24, 0.735],
  rocket: ['build a huge rocket', VALLEY, 20, 0.725],
  windmill: ['build a huge windmill', VALLEY, 18, 0.28],
  treehouse: ['build a huge treehouse', [-100, 130], 16, 0.3],
  lighthouse: ['build a huge lighthouse', 'shore', 16, 0.74],
  dinosaur: ['build a huge dinosaur', VALLEY, 18, 0.3],
  rainbow: ['add a huge rainbow', VALLEY, 18, 0.3],
  fountain: ['build a huge fountain', VALLEY, 14, 0.285],
  playground: ['build a huge playground', VALLEY, 16, 0.31],
  igloo: ['build a huge igloo', SNOW, 14, 0.28],
  maze: ['build a huge maze', VALLEY, 18, 0.3],
  snowman: ['build a huge snowman', SNOW, 12, 0.3],
  dragon: ['make a huge dragon', VALLEY, 18, 0.72],
  statue: ['build a huge robot statue', VALLEY, 14, 0.72],
};

const shots = {
  async caves() {
    const f = await open({ world: { time: 0.4 }, name: 'Cam' });
    const found = await f.run(`const w=game.state.world;const out=[];const g=(x,y,z)=>w.getBlock(x,y,z);
      for(let x=-150;x<150;x+=3)for(let z=-150;z<150;z+=3)for(let y=6;y<30;y+=3){ if(g(x,y,z))continue; let open=0,ore=0; for(let a=-6;a<=6;a+=2)for(let b=-4;b<=4;b+=2)for(let c=-6;c<=6;c+=2){const k=g(x+a,y+b,z+c); if(k===0)open++;} if(open<95)continue; for(let a=-7;a<=7;a++)for(let b=-5;b<=5;b++)for(let c=-7;c<=7;c++){const k=g(x+a,y+b,z+c); if(k===33&&[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]].some(d=>!g(x+a+d[0],y+b+d[1],z+c+d[2])))ore++; } out.push([ore*14+open,ore,open,x,y,z]); }
      out.sort((p,q)=>q[0]-p[0]); const pick=[]; for(const o of out){ if(pick.every(p=>Math.hypot(p[3]-o[3],p[5]-o[5])>16))pick.push(o); if(pick.length>=6)break;} return pick`);
    console.log(JSON.stringify(found));
    const list = [];
    for (const [, , , x, y, z] of found.slice(0, 5)) for (const d of [0, 2.1, 4.2]) list.push([look([x, y + 0.5, z], [x + Math.cos(d) * 5, y, z + Math.sin(d) * 5], 75), 0.4, `${x},${y},${z} ${d}`]);
    const P = (x, y, z, tx, ty, tz, n) => [look([x, y, z], [tx, ty, tz], 60), 0.3, n];
    list.push(P(-119 + 12, 44, 51 + 12, -119, 37, 51, 'ruin1'), P(57 + 12, 44, 126 + 12, 57, 37, 126, 'ruin2'), P(-35 + 12, 44, -173 + 12, -35, 37, -173, 'ruin3'), P(168 + 12, 53, 224 + 12, 168, 46, 224, 'ruin4'), P(-338 + 12, 64, -110 + 12, -338, 57, -110, 'ruin5'), P(-46, 40, 152, -46, 37, 133, 'village'));
    await F.scout(f, list, `${TMP}/caves.jpg`, 4);
    await f.close();
  },
  /** One second each in the film: asked for, grown, and the camera goes round. All of them, or FILM_BUILDS=rocket,maze. */
  async builds() {
    const names = process.env.FILM_BUILDS?.split(',') ?? Object.keys(BUILDS);
    for (const name of names) {
      const [text, where, back, time] = BUILDS[name];
      const f = await open({ world: { time }, name: 'Cam' });
      const a = await f.actor('Sam');
      const spot = where === 'shore' ? await shore(f) : where;
      await f.frame(look([spot[0], 60, spot[1] + 20], [spot[0], 35, spot[1]]));
      const [y, y2] = await f.run(`return ${JSON.stringify([spot, [spot[0], spot[1] + back]])}.map(([x,z])=>{let y=62;while(y>0&&!shared.isSolid(game.getBlock(x,y,z))&&!shared.isWet(game.getBlock(x,y,z)))y--;return y})`);
      a.at([spot[0] + 0.5, y2 + 1, spot[1] + back + 0.5]).face([spot[0], y, spot[1]]);
      await f.park([spot[0], 62, spot[1] + back]);
      await f.pass(0.5, look([spot[0], 60, spot[1] + 20], [spot[0], 35, spot[1]]));
      // Once unseen, to know how big it is and where to stand; then undone, and again for the film.
      const reply = await f.answer(a.ask(text, [spot[0], y, spot[1]]), undefined);
      await f.pass(5);
      const o = await lastBuild(f);
      if (!o) { console.log(name, 'NOT BUILT', reply); await f.close(); continue; }
      const c = await F.around(f, o, { fov: tall ? 62 : 48, sweep: 75 });
      await f.answer(a.ask('undo', [spot[0], y, spot[1]]));
      a.at([spot[0] + 0.5, y2 + 1, spot[1] + back + 0.5]).face([spot[0], y, spot[1]]);
      await setTime(f, time);
      await f.pass(2.5, c(0));
      const q = a.ask(text, [spot[0], y, spot[1]]);
      await f.pass(0.35, c(0));
      console.log(name, JSON.stringify(o), 'blocked', f.blocked);
      await shoot(f, `build-${name}`, 7, (t, k) => c(glide(k, 0.15)));
      console.log(sheet(`${out}/build-${name}${tall ? '-tall' : ''}.mp4`, 6, 6), q.answer()?.reply);
      await f.close();
    }
  },
  async 'ask-castle'() {
    const f = await open({ world: { time: 0.268 }, name: 'Cam' });
    const a = await f.actor('Sam');
    const [y] = await floor(f, [[-100, 152]]);
    a.at([-100, y, 152.5]).face([-100, 36, 128]);
    await f.park([-100, 70, 175]);
    const at = F.spline([[-97.4, y + 2.6, 158], [-96, y + 4, 161], [-88, y + 13, 170], [-72, y + 23, 172], [-58, y + 27, 160]]);
    const to = F.spline([[-100, y + 1.6, 145], [-100, y + 3, 140], [-100, y + 5, 128], [-100, y + 5, 122], [-100, y + 4, 119]]);
    const c = (t, k) => { const e = glide(Math.max(0, (t - 1.2) / 15), 0.3); return look(at(e), to(e), tall ? 72 : 58); };
    await f.pass(3, c(0));
    const asks = [];
    await shoot(f, 'ask-castle', 17, c, {
      speed: (t) => (t < 2.4 ? 1 : t < 11 ? 0.5 : 1),
      each: (t, i) => { if (i === 60) { const q = a.ask('build a huge castle here', [-100, 34, 128]); q.film = t; asks.push(q); } answered(f, asks); },
    });
    await f.close();
  },
  async look1() {
    const f = await open({ world: from(await castleWorld(), { time: 0.79 }), name: 'Cam' });
    await f.frame(look([-150, 60, 180], [-95, 40, 140], 55));
    console.log(await f.ev(`JSON.stringify([-112,-104,-100,-96,-90].map(x=>{const r=[];for(let z=130;z<152;z++){let y=62;while(!speechcraft.world.getBlock(x,y,z))y--;r.push(y+1)}return x+': '+r.join(' ')}))`));
    const L = (p, t, fov = 55) => look(p, t, fov);
    await F.scout(f, [[L([-150, 60, 180], [-95, 40, 140]), .79], [L([-150, 60, 180], [-95, 40, 140]), .83], [L([-150, 60, 180], [-95, 40, 140]), .9], [L([-100, 38, 185], [-100, 42, 130], 60), .8], [L([-70, 50, 170], [-100, 40, 130], 60), .8], [L([-130, 44, 134], [-90, 36, 160], 60), .8]], `${TMP}/look1.jpg`);
    await f.close();
  },
  async 'open-fly'() {
    const f = await open({ world: { time: 0.262 } });
    await f.frame(look([-330, 50, 0], [-250, 50, 0]));
    const way = await skim(f, [[-405, 14], [-360, 6], [-315, 2], [-285, -14], [-255, -22], [-225, -20], [-190, -10], [-150, -4]], 3.2, { least: 32 });
    await f.pass(1, pilot(way, 0));
    await shoot(f, 'open-fly', 15, (t, k) => pilot(way, glide(k, 0.12), { fov: tall ? 78 : 66 }));
    await f.close();
  },
};
Object.assign(shots, lifeShots({ open, shoot, floor, answered, tall, foes, volley }), landShots({ open, shoot, floor, answered, tall }), raidShots({ march, siege, floor, count, foes, volley, shoot, tall }));
buildServer();
for (const id of args.filter((a) => !a.startsWith('--'))) {
  console.log(`== ${id}`);
  try { await shots[id](); } catch (err) { console.log(`FAILED ${id}`, err.stack); try { await last?.close(); } catch { /* it was closed */ } }
  for (const file of [`${out}/${id}${tall ? '-tall' : ''}.mp4`]) try { console.log(sheet(file)); } catch { /* it has other names */ }
}
