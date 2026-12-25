// Shots of the days and nights: survival, night, friends, the pages with the HUD, and the end.
import * as F from './film.mjs';
const { look, glide, lerp, spline, setTime, around, sleep, TMP } = F;

const MONSTERS = "['mossling','dustnip','grumblestone','glumcap']";
/** Where nothing was built, on the flower valley. */
const X = -100;
const Z = 126;

export function lifeShots({ open, shoot, floor, answered, tall, foes, volley }) {
  const top = async (f, x, z) => (await floor(f, [[x, z]]))[0];
  const bags = (items) => ({ bag: items, hunger: 18 });
  const shots = {};
  /** A lawn: flowers dug up, so that small things can be seen. */
  const lawn = (f, x, z, r) => f.run(`for (let a=${x - r};a<=${x + r};a++) for (let b=${z - r};b<=${z + r};b++) for (let y=33;y<42;y++) if (shared.isFlower(game.getBlock(a,y,b))) game.setBlock(a,y,b,0)`);
  const put = (f, list) => f.run(`for (const [x,y,z,b] of ${JSON.stringify(list)}) game.setBlock(x,y,z,typeof b==='string'?shared.B[b]:b)`);

  return Object.assign(shots, {
    /** The outline, "Build it here?", and yes. What the asker's own screen shows, without the card. */
    async preview() {
      const f = await open({ world: { time: 0.3, settings: { features: { preview: { ask: true } } } }, name: 'Cam', distance: 10 });
      const way = spline([[-84, 53, 172], [-73, 56, 168], [-62, 60, 160]]);
      const c = (t, k) => look(way(glide(k, 0.3)), [-100, 39, 121], tall ? 74 : 56);
      await f.pass(2, c(0, 0));
      const aimed = look(way(0), [-100, 35, 122], 60);
      await shoot(f, 'preview', 13, c, { speed: (t) => (t > 6 && t < 10 ? 0.6 : 1), each: async (t, i) => {
        if (i === 40) { await f.ev(`film.cam=${JSON.stringify(aimed)};speechcraft.player.yaw=${aimed.yaw};speechcraft.player.pitch=${aimed.pitch};void speechcraft.submit('build a huge castle here')`); await sleep(80); }
        if (i === 360) await f.ev("window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyY',key:'y',bubbles:true}))");
      } });
      console.log(await f.ev("[...document.querySelectorAll('#log div')].map(d=>d.textContent).join(' | ')"));
      await f.close();
    },

    /** Pip, face to face. It hovers before its player and looks at them; the camera stands where they look from. */
    async 'meet-pip'() {
      const f = await open({ name: 'Cam', world: { time: 0.29, settings: { mode: 'creative' } } });
      await f.park([X, 60, Z]);
      const s = await f.actor('Sam');
      const y = await top(f, X, Z);
      s.at([X + 0.5, y, Z + 0.5], Math.PI / 2, 0);
      const eye = [X + 0.5, y + 1.62, Z + 0.5];
      const pip = [eye[0] - 2.7, eye[1] - 0.25, eye[2] - 1.6];
      const n = [2.7 / 3.14, 0, 1.6 / 3.14];
      const c = (t, k) => { const d = (tall ? 2.0 : 1.9) - 0.12 * k; const a = 0.1 - 0.2 * k; const [dx, dz] = [n[0] * Math.cos(a) - n[2] * Math.sin(a), n[0] * Math.sin(a) + n[2] * Math.cos(a)]; return look([pip[0] + dx * d, pip[1] - 0.12, pip[2] + dz * d], [pip[0], pip[1] + 0.3, pip[2]], tall ? 54 : 46); };
      await f.pass(3, c(0, 0));
      await shoot(f, 'meet-pip', 6, c);
      await f.close();
    },

    async 'dig-tree'() {
      const f = await open({ name: 'Cam', world: { time: 0.29, settings: { mode: 'survival', peaceful: true }, players: { Sam: bags([['iron_axe']]) } } });
      await f.park([X, 60, Z]);
      const s = await f.actor('Sam');
      const tree = await f.run(`const L=[6,201,203];const g=(x,y,z)=>game.getBlock(x,y,z);let best;for(let x=-70;x<20;x++)for(let z=60;z<150;z++)for(let y=33;y<45;y++){if(!L.includes(g(x,y,z))||L.includes(g(x,y-1,z)))continue;let n=0;while(L.includes(g(x,y+n,z)))n++;if(n<4||n>7||!shared.isLeaves(g(x,y+n,z))||!shared.isLeaves(g(x+1,y+n-1,z))||!shared.isLeaves(g(x-1,y+n-1,z)))continue;let flat=0,clear=0;for(let a=-7;a<=7;a++)for(let b=-7;b<=7;b++){if(shared.isSolid(g(x+a,y-1,z+b))&&!g(x+a,y,z+b)||shared.isFlower(g(x+a,y,z+b)))flat++;if(!shared.isSolid(g(x+a,y+3,z+b))&&!shared.isLeaves(g(x+a,y+3,z+b)))clear++}const s=flat+clear;if(!best||s>best[0])best=[s,x,y,z,n]}return best.slice(1)`);
      const [x, y, z, n] = tree;
      console.log('tree', tree);
      s.at([x + 0.5, y, z + 2.2]).face([x + 0.5, y + 1, z + 0.5]);
      s.tell('survival:select', { slot: 0 });
      const way = spline([[x + 4.6, y + 1.5, z + 3.4], [x + 5, y + 2.1, z + 1.6], [x + 4.6, y + 2.8, z - 0.6]]);
      const c = (t, k) => look(way(glide(k, 0.2)), [x + 0.4, y + 1.7 + k * 0.5, z + 1], tall ? 68 : 52);
      await f.pass(1.5, c(0, 0));
      let up = 0; let since;
      const need = 0.95;
      const each = async (t) => {
        if (up >= n) { s.tell('tools:act', { act: '' }); return; }
        const cell = [x, y + up, z];
        if (since === undefined) { since = f.clock; s.face([x + 0.5, y + up + 0.5, z + 0.5]); s.tell('survival:dig', { block: cell, slot: 0 }); s.tell('tools:act', { act: 'dig' }); } else if (f.clock - since > need) {
          s.send({ type: 'edit', x, y: y + up, z, block: 0 });
          const gone = (await f.run(`return game.getBlock(${x},${y + up},${z})`)) === 0;
          if (gone) up++;
          since = undefined;
        }
      };
      await shoot(f, 'dig-tree', 9, c, { each });
      console.log('logs dug', up);
      await f.close();
    },

    /** Three suits, one after the other, on Sam and on Pip. */
    async armor() {
      const set = (m) => ['helmet', 'chest', 'legs', 'boots'].map((p) => [`${m}_${p}`]);
      const f = await open({ name: 'Cam', world: { time: 0.72, settings: { mode: 'survival', peaceful: true }, players: { Sam: bags([['stone_sword'], ['iron_sword'], ['diamond_sword'], ['shield'], ['iron_sword'], ['lanternstone_sword'], ['stone_sword'], null, null, ...set('cloth'), ...set('iron'), ...set('diamond'), ...set('iron'), ...set('diamond')].map((v) => v ?? undefined)) } } });
      await f.park([X, 60, Z]);
      await lawn(f, X, Z, 9);
      const s = await f.actor('Sam');
      const y = await top(f, X, Z);
      const facing = -Math.PI / 2;
      s.at([X + 0.5, y, Z + 0.5], facing, 0);
      const c = (t, k) => { const a = -0.55 + 1.1 * glide(k, 0.15); const r = 4.5; return look([X + 0.5 + Math.cos(a) * r, y + 1.5, Z + 0.5 + Math.sin(a) * r], [X + 0.9, y + 1.02, Z + 0.5], tall ? 48 : 34); };
      await f.pass(2, c(0, 0));
      // Each suit's slots in the bag; what comes off goes where the new piece was.
      const suits = [[0.9, 9, 0, null], [3.6, 13, 1, [17 + 4, 1]], [6.3, 17, 2, [25, 2]]];
      const jobs = [];
      suits.forEach(([t, from, sword], n) => {
        for (let i = 0; i < 4; i++) jobs.push([t + i * 0.22, () => s.tell('armor:wear', { from: from + i })]);
        jobs.push([t + 0.95, () => s.tell('survival:select', { slot: sword })]);
        if (n) { const at = n === 1 ? 21 : 25; for (let i = 0; i < 4; i++) jobs.push([t + 1.15 + i * 0.12, () => s.tell('pip:give', { from: at + i, slot: 2 + i })]); jobs.push([t + 1.7, () => s.tell('pip:give', { from: n === 1 ? 4 : 5, slot: 0 })]); }
      });
      await shoot(f, 'armor', 11, c, { each: (t) => { while (jobs.length && jobs.sort((p, q) => p[0] - q[0])[0][0] <= t) jobs.shift()[1](); } });
      await f.close();
    },

    /** A field from seed to harvest in one go. */
    async farm() {
      const f = await open({ name: 'Cam', world: { time: 0.3, settings: { mode: 'creative' } } });
      await f.park([X, 60, Z]);
      const s = await f.actor('Sam');
      const y = await top(f, X, Z) - 1;
      await lawn(f, X, Z, 12);
      const list = [];
      for (let x = X - 8; x <= X + 8; x++) for (let z = Z - 6; z <= Z + 6; z++) {
        for (let u = 1; u < 5; u++) list.push([x, y + u, z, 0]);
        const edge = Math.abs(x - X) === 8 || Math.abs(z - Z) === 6;
        list.push([x, y, z, edge ? 'log' : z === Z ? 'water' : 'wet_soil']);
        if (!edge && z !== Z) list.push([x, y + 1, z, [82, 90, 94, 86][Math.min(3, Math.floor((x - X + 7) / 4))]]);
      }
      for (const [x, z] of [[X - 8, Z - 6], [X + 8, Z - 6], [X - 8, Z + 6], [X + 8, Z + 6]]) list.push([x, y + 1, z, 'torch']);
      await put(f, list);
      s.at([X - 9.5, y + 1, Z + 1], -Math.PI / 2, 0);
      const way = spline([[X + 10, y + 5.2, Z + 12], [X + 5, y + 4.2, Z + 12.5], [X - 1, y + 3.6, Z + 11.5]]);
      const c = (t, k) => look(way(glide(k, 0.2)), [X - 0.5, y + 1, Z - 0.5], tall ? 72 : 50);
      await f.pass(1, c(0, 0));
      await shoot(f, 'farm', 9, c, { speed: 24 });
      console.log('ripe', await f.run('return [...game.state.farm].filter(k=>[85,89,93,97].includes(game.getBlock(...k.split(",").map(Number)))).length'));
      await f.close();
    },

    async fish() {
      const f = await open({ name: 'Cam', world: { time: 0.735, settings: { mode: 'survival', peaceful: true }, players: { Sam: bags([['fishing_rod']]) } } });
      await f.park([X, 60, Z]);
      await f.frame(look([-126, 45, 172], [-126, 33, 180]));
      const s = await f.actor('Sam');
      // Dry ground with open water to the west of it, where the sun goes down.
      const spot = await f.run(`const g=(x,y,z)=>game.getBlock(x,y,z);let best;for(let x=-190;x<10;x++)for(let z=-90;z<200;z+=2){let y=36;while(y>30&&!shared.isSolid(g(x,y,z)))y--;if(y!==32&&y!==33||g(x,y+1,z)&&!shared.isFlower(g(x,y+1,z)))continue;let n=0;for(let d=2;d<34;d++)for(const e of [-6,-3,0,3,6])if(g(x-d,32,z+Math.round(d*.3)+e)===10&&!g(x-d,33,z+Math.round(d*.3)+e))n++;let free=0;for(let a=0;a<7;a++)for(let u=1;u<4;u++)if(!shared.isSolid(g(x+a,y+u,z+2))&&!shared.isLeaves(g(x+a,y+u,z+2)))free++;const s=n+free*2;if(!best||s>best[0])best=[s,x,y+1,z]}return best`);
      console.log('shore', spot);
      const [, x, y, z] = spot;
      s.at([x + 0.5, y, z + 0.5], Math.PI / 2, -0.1);
      s.tell('survival:select', { slot: 0 });
      const way = spline([[x + 4.6, y + 1.7, z - 2.6], [x + 5.2, y + 2, z - 0.6], [x + 5, y + 2.4, z + 1.4]]);
      const c = (t, k) => look(way(glide(k, 0.2)), [x - 3, y + 0.9, z + 0.9], tall ? 66 : 50);
      await f.frame(c(0, 0));
      await f.pass(2, c(0, 0));
      let cast; let pulled;
      await shoot(f, 'fish', 12, c, { each: (t, i) => {
        if (i === 50) { s.tell('fishing:cast', { block: [x - 5, 32, z + 1] }); cast = t; }
        if (!pulled && s.inbox.some((m) => m.name === 'fishing:bite')) { pulled = t + 0.5; }
        if (pulled && !s.done && t >= pulled) { s.done = true; s.tell('fishing:pull'); console.log('bite, pulled at', t.toFixed(2)); }
      } });
      console.log('cast', cast, s.inbox.filter((m) => m.name === 'survival:hint').map((m) => m.data));
      await f.close();
    },

    async animals() {
      const f = await open({ name: 'Cam', world: { time: 0.3, settings: { mode: 'creative' } } });
      await f.park([X, 60, Z]);
      await lawn(f, X, Z, 8);
      const s = await f.actor('Sam');
      const y = await top(f, X, Z);
      s.at([X + 0.5, y, Z + 3.5], 0, 0);
      await f.frame(look([X, y + 4, Z - 8], [X, y, Z]));
      const kinds = ['fluffkin', 'butterbun', 'tumblet', 'nuzzlet', 'fluffkin', 'tumblet', 'nuzzlet', 'butterbun', 'tumblet'];
      for (const [i, kind] of kinds.entries()) { s.at([X + 0.5 + Math.sin(i * 1.3) * 2.6, y, Z + 3.5 + Math.cos(i * 2.1)], Math.sin(i * 2) * 0.7, 0); s.tell('animals:call', { kind }); await f.pass(0.2); }
      s.at([X + 0.5, y, Z + 2.8], 0, -0.25);
      // Holding a flower, which some of them come for.
      s.tell('tools:show', { block: 20 });
      s.tell('animals:hold', { block: 20 });
      const way = spline([[X - 4.6, y + 0.8, Z - 3.4], [X - 2.6, y + 0.9, Z - 4.6], [X + 0.8, y + 1.2, Z - 5]]);
      const c = (t, k) => look(way(glide(k, 0.2)), [X + 0.5, y + 0.75, Z + 0.6], tall ? 62 : 46);
      await f.pass(3, c(0, 0));
      await shoot(f, 'animals', 11, c, { each: async (t, i) => { if (i % 50 === 20) { const [e] = await f.run(`const p=${JSON.stringify(s.pos)};return game.entities.filter(e=>['fluffkin','butterbun','tumblet','nuzzlet'].includes(e.kind)).sort((a,b)=>Math.hypot(a.pos[0]-p[0],a.pos[2]-p[2])-Math.hypot(b.pos[0]-p[0],b.pos[2]-p[2])).map(e=>({id:e.id,pos:e.pos}))`); if (e) { s.face(e.pos); s.send({ type: 'interact', id: e.id }); } } } });
      await f.close();
    },

    /** An evening at a camp that Pip made: dough in the furnace, and then to bed until the morning. */
    async camp() {
      const f = await open({ name: 'Cam', world: { time: 0.74, settings: { mode: 'creative' }, players: { Sam: bags([['dough', 5], ['coal', 6], ['bread', 3]]) } } });
      const s = await f.actor('Sam');
      const y = await top(f, X, Z);
      await f.park([X, 60, Z]);
      await lawn(f, X, Z, 14);
      s.at([X + 0.5, y, Z + 14.5]).face([X, y, Z]);
      const c0 = look([X + 14, y + 9, Z + 14], [X, y, Z], 55);
      console.log(await f.answer(s.ask('make a camp here', [X, y - 1, Z]), c0));
      await f.pass(5, c0);
      const o = await F.lastBuild(f);
      console.log(JSON.stringify(o));
      // On the near side of the camp, in the open: a workbench, a furnace and a bed.
      const zf = o.max[2] + 2;
      const h = await top(f, X + 4, zf);
      await put(f, [[X + 4, h, zf - 1, 'furnace'], [X + 5, h, zf - 1, 'workbench'], [X + 6, h, zf - 1, 'torch'], [X + 2, h, zf - 1, 'chest']]);
      const sam = 'const p=game.players.find(p=>p.name==="Sam");';
      const bx = X - 3;
      const hb = await top(f, bx, zf);
      s.at([bx + 1.5, hb, zf + 1.5]);
      await f.pass(0.2, c0);
      await f.run(`${sam} game.edit(p,[${bx},${hb},${zf + 1},shared.B.bed_red]); game.setBlock(${bx - 1},${hb},${zf},shared.B.torch); game.setBlock(${bx + 1},${hb},${zf - 1},shared.B.torch)`);
      await f.run('game.changeSettings({mode:"survival",peaceful:true})');
      await f.pass(0.5, c0);
      s.at([X + 4.5, h, zf + 1.3]).face([X + 4.5, h + 0.6, zf - 0.5]);
      const wf = spline([[X + 1.4, h + 1.5, zf + 3.4], [X + 2, h + 1.4, zf + 2.6], [X + 2.8, h + 1.35, zf + 2.1]]);
      const cf = (t, k) => look(wf(glide(k, 0.2)), [X + 4.5, h + 0.75, zf - 0.2], tall ? 62 : 50);
      await f.pass(1.5, cf(0, 0));
      s.send({ type: 'interact', block: [X + 4, h, zf - 1] });
      await shoot(f, 'furnace', 8, cf, { speed: 1.4, each: (t, i) => { if (i === 60) { s.tell('containers:quick', { from: { area: 'bag', index: 0 } }); s.tell('containers:quick', { from: { area: 'bag', index: 1 } }); } } });
      s.tell('containers:close');
      s.at([bx + 1.6, hb, zf + 1.5]).face([bx, hb, zf + 1]);
      const wb = spline([[bx + 3.4, hb + 2.6, zf + 5], [bx + 2.6, hb + 2.3, zf + 4.6], [bx + 1.4, hb + 2.2, zf + 4.8]]);
      const cb = (t, k) => look(wb(glide(k, 0.2)), [bx + 0.6, hb + 0.6, zf], tall ? 68 : 54);
      await setTime(f, 0.83);
      await f.pass(1.5, cb(0, 0));
      await shoot(f, 'sleep', 12, cb, { each: async (t, i) => {
        if (i === 80) s.send({ type: 'interact', block: [bx, hb, zf + 1] });
        if (i === 260) await f.ev("film.socket.send(JSON.stringify({type:'feature',name:'furniture:agree'}))");
      } });
      console.log(s.inbox.filter((m) => m.name === 'survival:hint').map((m) => m.data), await f.run('return game.state.time'));
      await f.close();
    },

    /** Dusk, and they come out. */
    async 'night-fall'() {
      const f = await night({ time: 0.767 });
      const { s, y } = f;
      s.at([X + 0.5, y, Z + 0.5], -Math.PI / 2, 0);
      const way = spline([[X - 5.2, y + 1.6, Z + 3.4], [X - 5, y + 2, Z + 1.6], [X - 5.6, y + 2.5, Z - 0.6]]);
      const c = (t, k) => look(way(glide(k, 0.2)), [X + 6, y + 1.3, Z], tall ? 66 : 52);
      const spots = [[10, -5, 'mossling'], [11, 2, 'mossling'], [10, 6, 'dustnip'], [12, -2, 'grumblestone'], [13, 5, 'mossling'], [13, 0, 'glumcap'], [12, -7, 'mossling'], [14, 3, 'mossling'], [14, -4, 'grumblestone'], [13, 8, 'mossling']];
      await call(f, spots.map(([dx, dz, kind]) => [X + dx - 6 + 6, Z + dz, kind]), true);
      await f.pass(0.3, c(0, 0));
      await shoot(f, 'night-fall', 10, c, { speed: 1.3 });
      await f.close();
    },
    async 'night-bow'() {
      const f = await night({ time: 0.79 });
      const { s, y } = f;
      s.at([X + 0.5, y, Z + 0.5], -Math.PI / 2, 0);
      await call(f, [[17, -4, 'mossling'], [16, 1, 'mossling'], [18, 4, 'mossling'], [20, -1, 'grumblestone'], [21, 3, 'mossling'], [22, -5, 'mossling'], [19, 7, 'dustnip'], [24, 1, 'mossling'], [25, -3, 'grumblestone']].map(([dx, dz, k]) => [X + dx, Z + dz, k]), true);
      const way = spline([[X - 1.9, y + 1.95, Z + 2], [X - 1.7, y + 1.9, Z + 1.7], [X - 1.2, y + 1.85, Z + 1.75]]);
      const c = (t, k) => look(way(glide(k, 0.2)), [X + 10, y + 0.9, Z - 0.6], tall ? 62 : 50);
      await f.pass(0.5, c(0, 0));
      let next = f.clock;
      await shoot(f, 'night-bow', 11, c, { speed: 0.9, each: async () => { if (f.clock >= next) { next = f.clock + 1.05; await volley(f, s, 24); } } });
      await f.close();
    },
    async 'night-sword'() {
      const f = await night({ time: 0.79 });
      const { s, y } = f;
      s.at([X + 0.5, y, Z + 0.5], -Math.PI / 2, 0);
      s.tell('survival:select', { slot: 0 });
      await call(f, [[7, -2, 'mossling'], [8, 2, 'mossling'], [10, 0, 'grumblestone'], [9, -5, 'mossling'], [11, 4, 'dustnip'], [12, -2, 'mossling'], [14, 1, 'mossling'], [15, -4, 'mossling']].map(([dx, dz, k]) => [X + dx, Z + dz, k]), true);
      s.ask('protect me');
      const c = (t) => { const a = 1.9 - t * 0.13; const r = 5.6; return look([X + 1.5 + Math.cos(a) * r, y + 1.75, Z + 0.5 + Math.sin(a) * r], [X + 1.6, y + 0.9, Z + 0.5], tall ? 60 : 46); };
      await f.pass(0.6, c(0));
      let next = 0;
      await shoot(f, 'night-sword', 13, c, { speed: 0.85, each: async () => {
        if (f.clock < next) return;
        const [foe] = await foes(f, s.pos, 4.5);
        if (!foe) return;
        s.face([foe.pos[0], foe.pos[1] + 0.5, foe.pos[2]]);
        s.send({ type: 'attack', id: foe.id });
        next = f.clock + 0.72;
      } });
      console.log('hearts', s.vitals);
      await f.close();
    },

    /** Four friends put up a cottage by hand, block by block. */
    async 'together-build'() {
      const f = await open({ name: 'Cam', world: { time: 0.3, settings: { mode: 'creative' } } });
      await f.park([X, 60, Z]);
      await lawn(f, X, Z, 12);
      const y = await top(f, X, Z);
      const flat = [];
      for (let x = X - 6; x <= X + 6; x++) for (let z = Z - 6; z <= Z + 6; z++) { flat.push([x, y - 1, z, 'grass']); for (let u = 0; u < 8; u++) flat.push([x, y + u, z, 0]); }
      await put(f, flat);
      const cells = [];
      const [w, d] = [4, 3];
      for (let u = 0; u < 4; u++) for (let x = -w; x <= w; x++) for (let z = -d; z <= d; z++) {
        if (Math.abs(x) !== w && Math.abs(z) !== d) continue;
        if (z === d && x === 0 && u < 2) continue;
        const corner = Math.abs(x) === w && Math.abs(z) === d;
        const pane = u === 1 && !corner && ((Math.abs(z) === d && Math.abs(x) === 2) || (Math.abs(x) === w && z === 0));
        cells.push([x, u, z, corner ? 6 : pane ? 9 : u === 0 ? 4 : 7]);
      }
      for (let r = 0; r <= d + 1; r++) for (let x = -w - 1; x <= w + 1; x++) for (const z of r === d + 1 ? [0] : [-(d + 1 - r), d + 1 - r]) cells.push([x, 4 + r - (r === d + 1 ? 0 : 0), z, r % 2 ? 15 : 11]);
      for (let r = 0; r < d; r++) for (const x of [-w, w]) for (let z = -(d - r); z <= d - r; z++) cells.push([x, 4 + r, z, 7]);
      cells.sort((p, q) => p[1] - q[1]);
      const names = ['Sam', 'Tess', 'Leo', 'Ana'];
      const team = [];
      for (const n of names) team.push(await f.actor(n));
      const home = [[5.8, 4.6], [-5.8, 4.6], [6.2, -4.6], [-6.2, -4.6]];
      const heights = await floor(f, home.map(([a, b]) => [X + a, Z + b]));
      const pos = home.map(([a, b], i) => [X + a, heights[i], Z + b]);
      team.forEach((a, i) => a.at(pos[i]).face([X, y + 1, Z]));
      const lists = team.map(() => []);
      cells.forEach(([a, u, b, block]) => { let i = (b > 0 ? 0 : 2) + (a > 0 ? 0 : 1); if (a === 0) i = lists[i].length <= lists[i ^ 1].length ? i : i ^ 1; lists[i].push([X + a, y + u, Z + b, block]); });
      await f.ev('film.tags=true');
      const c = (t, k) => { const a = 1.15 - 1.0 * glide(k, 0.15); const r = 14.5; return look([X + Math.cos(a) * r, y + 5.2 + k * 1.6, Z + Math.sin(a) * r], [X, y + 2.6, Z], tall ? 68 : 50); };
      await f.pass(2, c(0, 0));
      const next = [0, 0.07, 0.14, 0.2];
      const most = Math.max(...lists.map((l) => l.length));
      const gap = 9 / most;
      console.log('blocks', cells.length, 'every', gap);
      await shoot(f, 'together-build', 12, c, { each: (t) => { team.forEach((a, i) => { if (!lists[i].length || t < 0.8 + next[i]) return; next[i] += gap; const [x, yy, z, b] = lists[i].shift(); a.face([x + 0.5, yy + 0.5, z + 0.5]); a.tell('tools:show', { block: b }); a.send({ type: 'edit', x, y: yy, z, block: b }); }); } });
      console.log('left over', lists.map((l) => l.length), 'standing', await f.run(`return ${JSON.stringify(cells.map(([a, u, b, k]) => [X + a, y + u, Z + b, k]))}.filter(([x,y,z,b])=>game.getBlock(x,y,z)===b).length`));
      await f.close();
    },
    /** Four friends, four wishes, all at once. */
    async 'together-ask'() {
      const f = await open({ name: 'Cam', world: { time: 0.725, settings: { mode: 'creative' } } });
      await f.park([X, 60, Z]);
      const plan = [['Sam', -131, 'build a huge rocket'], ['Tess', -108, 'make a huge dragon'], ['Leo', -84, 'build a huge windmill'], ['Ana', -62, 'build a huge lighthouse']];
      const team = [];
      for (const [n, x] of plan) { const a = await f.actor(n); const h = await top(f, x, 142); a.at([x + 0.5, h, 142.5]).face([x, h + 2, 122]); team.push(a); }
      await f.ev('film.tags=true');
      const way = spline([[-126, 40, 156], [-108, 45, 166], [-90, 52, 172]]);
      const c = (t, k) => look(way(glide(k, 0.25)), lerp([-116, 40, 126], [-97, 42, 122], glide(k, 0.25)), tall ? 80 : 62);
      await f.pass(3, c(0, 0));
      const asks = [];
      await shoot(f, 'together-ask', 13, c, { speed: (t) => (t > 1.5 && t < 7 ? 0.8 : 1), each: async (t, i) => {
        for (const [n, [, x, text]] of plan.entries()) if (i === 50 + n * 50) { const h = await top(f, x, 122); const q = team[n].ask(text, [x, h - 1, 122]); q.film = t; asks.push(q); }
        answered(f, asks);
      } });
      await f.close();
    },

    /** Sam and Pip watch the sun go down over the lake. */
    async 'end-sunset'() {
      const f = await open({ name: 'Cam', world: { time: 0.7285, settings: { mode: 'creative' } } });
      await f.park([210, 60, 14]);
      await f.frame(look([210, 48, 14], [180, 36, 14]));
      // A beach with nothing but water to the west of it, and no trees about.
      const spot = await f.run(`const g=(x,y,z)=>game.getBlock(x,y,z);let best;for(let x=150;x<275;x++)for(let z=-60;z<90;z+=2){let y=44;while(y>30&&!shared.isSolid(g(x,y,z)))y--;if(y<32||y>35||shared.isLeaves(g(x,y,z))||g(x,y+1,z)&&!shared.isFlower(g(x,y+1,z)))continue;let n=0;for(let d=2;d<70;d+=2)for(const e of [-10,-5,0,5,10])if(!shared.isSolid(g(x-d,33,z+Math.round(d*.35)+e))&&g(x-d,32,z+Math.round(d*.35)+e)===10)n++;let block=0;for(let d=-8;d<20;d++)for(let u=1;u<10;u+=2)for(const e of [-6,-3,0,3,6])if(shared.isSolid(g(x+d,y+u+Math.max(0,Math.floor(d/5)),z-Math.round(d*.35)+e))||shared.isLeaves(g(x+d,y+u,z+e)))block++;const s=n-block*2;if(!best||s>best[0])best=[s,x,y+1,z]}return best`);
      console.log('spot', spot);
      const [, x, y, z] = spot;
      const s = await f.actor('Sam');
      // Facing the sun: a little to the south of west.
      const a = Math.atan2(0.35, -1);
      const yaw = Math.atan2(-Math.cos(a), -Math.sin(a));
      s.at([x + 0.5, y, z + 0.5], yaw, 0.05);
      const back = (d, side, h) => [x + 0.5 - Math.cos(a) * d - Math.sin(a) * side, y + h, z + 0.5 - Math.sin(a) * d + Math.cos(a) * side];
      const land = await floor(f, [back(9, -1, 0), back(12, -0.8, 0), back(16, -0.4, 0)].map((p) => [p[0], p[2]]));
      const lift = (i, h) => Math.max(h, land[i] - y + 1.6);
      const way = spline([back(9, -1, lift(0, 1.9)), back(12, -0.8, lift(1, 2.9)), back(16, -0.4, lift(2, 4.4))]);
      const c = (t, k) => { const p = way(glide(k, 0.25)); const m = back(-20, 0.3, 0); return look(p, [m[0], p[1] + (tall ? 5.6 : 4.4), m[2]], tall ? 62 : 48); };
      // The evening is held where it is best.
      const hold = () => setTime(f, 0.7335);
      await hold();
      await f.pass(3, c(0, 0), hold);
      await shoot(f, 'end-sunset', 22, c, { each: hold });
      await f.close();
    },

    // ---------- with the HUD: what a player sees ----------

    async hud() {
      const kit = [['iron_pickaxe'], ['iron_axe'], ['stone_sword'], ['bow'], ['arrow', 24], ['torch', 16], ['bread', 5], ['planks', 32], ['apple', 4], ['log', 12], ['iron', 14], ['coal', 9], ['stick', 18], ['cobble', 40], ['wool_white', 6], ['goldtuft', 8], ['diamond', 5], ['lanternstone', 4], ['berries', 7], ['iron_helmet'], ['iron_chest']];
      const f = await open({ hud: true, name: 'Sam', pip: true, world: { time: 0.32, settings: { mode: 'survival', peaceful: true }, players: { Sam: bags(kit) } } });
      const y = await top(f, X, Z);
      await lawn(f, X, Z, 6);
      await put(f, [[X, y, Z - 3, 'workbench'], [X + 1, y, Z - 3, 'furnace'], [X - 2, y, Z - 3, 'chest']]);
      await f.ev(`film.free=true; speechcraft.player.pos=[${X + 0.5},${y},${Z + 0.5}]; speechcraft.player.vel=[0,0,0]; speechcraft.player.yaw=0; speechcraft.player.pitch=-0.12; film.hand=true`);
      await f.pass(3);
      const key = (code, k = code) => f.ev(`window.dispatchEvent(new KeyboardEvent('keydown',{code:'${code}',key:'${k}',bubbles:true}));window.dispatchEvent(new KeyboardEvent('keyup',{code:'${code}',key:'${k}',bubbles:true}))`);
      const turn = (yaw) => f.ev(`speechcraft.player.yaw=${yaw}`);
      const press = (sel) => f.ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e?.scrollIntoView({block:'nearest'});e?.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));e?.click();return !!e})()`);
      await f.still(`${TMP}/hud-play.png`);
      await shoot(f, 'hud-play', 6, () => undefined, { each: async (t, i) => { await turn(0.35 * Math.sin(t * 0.8)); if (i % 60 === 30) await f.ev(`window.dispatchEvent(new KeyboardEvent('keydown',{code:'Digit${1 + ((i / 60) | 0)}',key:'x',bubbles:true}))`); } });
      await turn(0);
      // The bag, with its recipe book; three things are made.
      await shoot(f, 'hud-bag', 9, () => undefined, { each: async (t, i) => {
        if (i === 30) await key('KeyE');
        if (i === 200) console.log('sticks', await press('#bag [data-recipe="survival:stick"]'));
        if (i === 290) console.log('planks', await press('#bag [data-recipe="survival:planks"]'));
        if (i === 380) console.log('dough', await press('#bag [data-recipe="farming:dough"]'));
      } });
      await f.still(`${TMP}/hud-bag.png`);
      await key('KeyE');
      await f.pass(0.5);
      // The workbench has more recipes.
      await f.ev(`film.socket.send(JSON.stringify({type:'interact',block:[${X},${y},${Z - 3}]}))`);
      await f.pass(0.5);
      await shoot(f, 'hud-recipes', 9, () => undefined, { each: async (t, i) => {
        await f.ev(`(()=>{for(const e of document.querySelectorAll('#bag *'))if(e.scrollHeight>e.clientHeight+30&&getComputedStyle(e).overflowY!=='visible')e.scrollTop=${Math.max(0, t - 1.2) * 70}})()`);
        if (i === 400) console.log('sword', await press('#bag [data-recipe*="diamond_sword"]'));
      } });
      await f.still(`${TMP}/hud-recipes.png`);
      await key('KeyE');
      await f.pass(0.5);
      // A walk round the country first, so that there is something on the map.
      await f.ev('film.free=false');
      for (const [x, z] of [[-140, 60], [-60, 40], [0, 60], [60, 100], [40, 160], [-20, 200], [-120, 190], [-180, 130], [-100, -10], [0, -20], [80, 20], [120, 80], [-40, 110]]) { await f.frame(look([x, 60, z], [x + 10, 40, z])); await f.pass(0.5, look([x, 60, z], [x + 10, 40, z])); }
      await f.ev(`film.free=true; speechcraft.player.pos=[${X + 0.5},${y},${Z + 0.5}]; speechcraft.player.vel=[0,0,0]; speechcraft.player.flying=false; speechcraft.player.pitch=-0.05`);
      await f.pass(3);
      await shoot(f, 'hud-map', 7, () => undefined, { each: async (t, i) => { if (i === 40) await key('KeyM'); } });
      await f.still(`${TMP}/hud-map.png`);
      await key('KeyM');
      await f.pass(0.5);
      await shoot(f, 'hud-menu', 8, () => undefined, { each: async (t, i) => { if (i === 30) await key('KeyP', 'p'); if (i > 120) await f.ev(`document.querySelector('#menu').scrollTop=${(t - 2) * 90};document.querySelector('#menu .card').scrollTop=${(t - 2) * 90}`); } });
      await f.still(`${TMP}/hud-menu.png`);
      await f.close();
    },
  });

  /** A player with a bow and a sword, and torches round about, in the dark. */
  async function night({ time }) {
    const f = await open({ name: 'Cam', world: { time, settings: { mode: 'survival', peaceful: false, features: { creatures: { on: false } } }, players: { Sam: bags([['lanternstone_sword'], ['bow'], ['arrow', 64], ['apple', 6], ['diamond_sword'], ['iron_helmet'], ['iron_chest'], ['iron_helmet'], ['iron_chest'], ['iron_legs'], ['iron_boots']]) } } });
    await f.park([X, 62, Z + 40]);
    f.s = await f.actor('Sam');
    f.y = await top(f, X, Z);
    f.kit = await f.actor('Kit');
    f.kit.tell('pip:options', { fights: false, shown: false, look: 'lantern' });
    f.kit.at([X, 62, Z + 40]);
    await lawn(f, X + 8, Z, 22);
    const spots = [[3, -4], [4, 5], [10, -7], [11, 3], [17, -3], [18, 7], [-4, -5], [24, 1], [-3, 6], [25, -8]];
    const h = await floor(f, spots.map(([a, b]) => [X + a, Z + b]));
    await put(f, spots.map(([a, b], i) => [X + a, h[i], Z + b, 21]));
    for (let i = 0; i < 4; i++) f.s.tell('armor:wear', { from: 7 + i });
    f.s.tell('pip:give', { from: 4, slot: 0 });
    f.s.tell('pip:give', { from: 5, slot: 2 });
    f.s.tell('pip:give', { from: 6, slot: 3 });
    f.s.at([X + 0.5, f.y, Z + 0.5], -Math.PI / 2, 0);
    await f.pass(1, look([X - 6, f.y + 3, Z + 4], [X + 6, f.y + 1, Z], 52));
    return f;
  }
  /** Called with the menu's buttons at those spots, looking back at the player. */
  async function call(f, spots) {
    const h = await floor(f, spots.map(([x, z]) => [x + 6, z]));
    for (const [i, [x, z, kind]] of spots.entries()) { f.kit.at([x + 6, h[i], z], Math.PI / 2, 0); f.kit.tell('creatures:spawn', { kind }); }
    await sleep(60);
    await f.run('0');
    f.kit.at([X, 62, Z + 40]);
    await sleep(20);
  }
}
