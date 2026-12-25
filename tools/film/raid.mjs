// The raid's shots. What brings the crowd together is `march` in shots.mjs.
import * as F from './film.mjs';
const { look, glide, lerp, spline, setTime } = F;

export function raidShots({ march, siege, floor, count, foes, volley, shoot, tall }) {
  /** Heights of the land along a line of the camera's, evened out, so that it never dips with a step. */
  const ground = async (f, points) => {
    const line = spline(points);
    const h = await floor(f, Array.from({ length: 41 }, (_, i) => line(i / 40)));
    const even = h.map((_, i) => { let a = 0; let n = 0; for (let j = Math.max(0, i - 8); j <= Math.min(40, i + 8); j++) { a += h[j]; n++; } return Math.max(a / n, h[i] - 0.6); });
    return (k) => { const u = Math.min(39.999, Math.max(0, k * 40)); const i = Math.floor(u); const [x, z] = line(k); return [x, even[i] + (even[i + 1] - even[i]) * (u - i), z]; };
  };
  const up = ([x, y, z], h) => [x, y + h, z];
  const report = async (f, id) => console.log(`  ${id}: monsters now ${await count(f)}`);

  return {
    /** From behind and just over their heads, going with them: the castle and the moon ahead. */
    async 'raid-wide'() {
      const { f, step, lead, row } = await march({ time: 0.7755, pace: 2.1 });
      const way = await ground(f, [[lead - 22, row + 3], [lead - 6, row + 3], [lead + 13, row + 5]]);
      await report(f, 'raid-wide');
      await shoot(f, 'raid-wide', 15, (t, k) => { const e = glide(k, 0.2); return look(up(way(e), 2.3 + e * e * 4), lerp([-119, 40.5, 121], [-119, 37, 122], e), tall ? 64 : 46); }, { each: step });
      await report(f, 'raid-wide end');
      if (!tall) console.log('live', await f.ev('film.bench(180)'));
      await f.close();
    },
    /** Face to face: the camera falls back before the front row. */
    async 'raid-front'() {
      const { f, step, lead, row } = await march({ time: 0.777, pace: 2.5 });
      const way = await ground(f, [[lead - 0.6, row], [lead + 12, row], [lead + 27, row]]);
      await report(f, 'raid-front');
      await shoot(f, 'raid-front', 10, (t) => { const e = Math.min(1, (t * 2.45) / 27.6); const p = way(e); return tall ? look(up(p, 2 + t * 0.14), [p[0] - 9, p[1] + 0.3, row - 3], 52) : look(up(p, 1.3 + t * 0.09), [p[0] - 9, p[1] + 0.9, row - 0.5], 42); }, { each: step });
      await f.close();
    },
    /** Low beside them, a little ahead, so that they come at the camera and past it. */
    async 'raid-side'() {
      const { f, step, lead, row } = await march({ time: 0.7785, pace: 2.2, spread: 0.7 });
      const way = await ground(f, [[lead - 7, row + 8.2], [lead + 6, row + 6.6], [lead + 17, row + 5.4]]);
      await report(f, 'raid-side');
      await shoot(f, 'raid-side', 11, (t, k) => { const e = glide(k, 0.08); const p = way(e); return look(up(p, 0.95), [p[0] - 6, p[1] + 0.85, row - 1.5], tall ? 62 : 46); }, { each: step });
      await f.close();
    },
    /** One face, and then all of them: back and up. */
    async 'raid-rise'() {
      const { f, step, lead, row } = await march({ time: 0.7775, pace: 2.3, apart: 2.8, order: [['mossling', 1, 7], ['mossling', 9, 8.4], ['grumblestone', 7, 9.8], ['mossling', 12, 11], ['dustnip', 9, 12.2], ['mossling', 12, 13.4], ['grumblestone', 5, 14.6], ['glumcap', 3, 15.6]] });
      const near = (z) => async () => (await f.run(`return game.entities.filter((e) => ['mossling','dustnip','grumblestone','glumcap'].includes(e.kind) && Math.hypot(e.pos[0] + 145, e.pos[2] - ${row}) < 26).map((e) => ({ id: e.id, kind: e.kind, pos: e.pos }))`)).filter((e) => Math.abs(e.pos[2] - row) < z);
      const all = near(14);
      const one = (await near(5)()).filter((e) => e.kind !== 'dustnip').sort((p, q) => q.pos[0] - p.pos[0])[0];
      await report(f, 'raid-rise');
      const side = one.pos[2] < row ? 1 : -1;
      let at = [...one.pos];
      let front = at[0];
      let mid = [...at];
      const c = (t) => {
        const e = glide(Math.max(0, (t - 1.4) / 5.2), 0.32);
        const face = [Math.max(at[0], front) + 2.1, at[1] + 0.9, at[2] + side * 2];
        return look(lerp(face, [mid[0] + 12, mid[1] + 9.5, mid[2] + 3], e), lerp([at[0], at[1] + 0.75, at[2]], [mid[0] - 1, mid[1], mid[2]], e), tall ? lerp(48, 66, e) : lerp(38, 52, e));
      };
      await shoot(f, 'raid-rise', 9, c, { each: async (t) => {
        await step();
        const list = await all();
        const s = t < 0.02 ? 1 : 0.12;
        const now = list.find((e) => e.id === one.id)?.pos;
        if (now) at = lerp(at, now, s);
        const close = list.filter((e) => Math.abs(e.pos[2] - at[2]) < 2.6);
        front = lerp([front], [Math.max(...close.map((e) => e.pos[0]), at[0])], s)[0];
        mid = lerp(mid, [0, 1, 2].map((i) => list.reduce((n, e) => n + e.pos[i], 0) / list.length), t < 0.02 ? 1 : 0.03);
      } });
      await f.close();
    },
    /** From the wall, over the archers, down on them. */
    async 'raid-top'() {
      const { f, step, row } = await march({ time: 0.787, lead: -123.5, stop: -121.5, pace: 0.4, spread: 0.8 });
      const way = spline([[-113.9, 45.6, row + 9], [-114.1, 45.2, row + 4], [-114.6, 45.4, row - 1]]);
      for (let i = 0; i < 80; i++) { await step(); await f.frame(look(way(0), [-126, 34.5, row], 54), { speed: 2 }); }
      await report(f, 'raid-top');
      await shoot(f, 'raid-top', 13, (t, k) => { const e = glide(k, 0.2); return look(way(e), [-125.5, 34.5, row + 2 - e * 2], tall ? 72 : 54); }, { each: step });
      await f.close();
    },
    /** They break the wall: from outside, and from the yard, where faces come through. */
    'raid-wall': () => breach('raid-wall', false),
    'raid-breach': () => breach('raid-breach', true),
    /** Over the garden before the gate, where the plants wait. */
    async 'raid-garden'() {
      const f = await siege({ time: 0.772 });
      const { Sam, Tess, Leo, Ana } = f.team;
      const [y] = await floor(f, [[-98, 149]]);
      Sam.at([-97, y, 149.5]).face([-97, y, 170]); Leo.at([-103, y, 149.5]).face([-103, y, 170]);
      Tess.at([-93.5, 42, 141.5]).face([-97, 36, 170]); Ana.at([-106.5, 42, 141.5]).face([-97, 36, 170]);
      const [g] = await floor(f, [[-84, 158]]);
      const way = spline([[-84.5, g + 1.9, 151.5], [-83.5, g + 1.7, 156], [-84, g + 2.4, 161]]);
      const c = (t, k) => { const e = glide(k, 0.2); return look(way(e), lerp([-102, g + 0.8, 159], [-103, g + 0.8, 156], e), tall ? 66 : 50); };
      await f.run('game.changeSettings({peaceful:false}); return startRaid(game)');
      await f.pass(4.7, c(0, 0));
      await f.run('const was = dice.roll; dice.roll = () => { dice.roll = was; return 0.25; };');
      await f.pass(0.6, c(0, 0));
      const spots = [];
      const kinds = ['mossling', 'dustnip', 'mossling', 'grumblestone', 'mossling'];
      for (let i = 0; i < 38; i++) spots.push([-117 + ((i * 0.618) % 1) * 36, 171.5 + (i % 4) * 1.7, kinds[i % 5]]);
      await f.callAt(spots, [-100, 0, -900]);
      let turn = 0;
      const each = async () => { const due = Math.floor(f.clock / 0.5); if (due !== turn) { turn = due; await volley(f, due % 2 ? Tess : Ana, 30); } };
      for (let i = 0; i < 45; i++) { await each(); await f.frame(c(0, 0), { speed: 2 }); }
      await report(f, 'raid-garden');
      await shoot(f, 'raid-garden', 14, c, { each });
      await f.close();
    },
    /** In the thick of it: four back to back, with their Pips. */
    async 'raid-fight'() {
      const f = await siege({ time: 0.784, raid: { attack: 50 } });
      const team = ['Sam', 'Tess', 'Leo', 'Ana'].map((n) => f.team[n]);
      const mid = [-138, 0, 126];
      const spots = team.map((_, i) => { const a = (i / 4) * Math.PI * 2 + 0.6; return [mid[0] + Math.cos(a) * 1.7, mid[2] + Math.sin(a) * 1.7]; });
      const h = await floor(f, spots);
      const [gy] = await floor(f, [[mid[0], mid[2]]]);
      team.forEach((a, i) => { const a0 = (i / 4) * Math.PI * 2 + 0.6; a.at([spots[i][0], h[i], spots[i][1]], Math.atan2(-Math.cos(a0), -Math.sin(a0)), 0); a.tell('pip:give', { from: 6, slot: 0 }); a.tell('pip:give', { from: 9, slot: 2 }); a.tell('pip:give', { from: 10, slot: 3 }); a.tell('survival:select', { slot: 0 }); });
      await f.pass(0.5, look([mid[0] + 9, gy + 4, mid[2]], [mid[0], gy + 1, mid[2]], 55));
      await f.run('game.changeSettings({peaceful:false}); return startRaid(game)');
      const c = (t, k) => { const a = 0.4 + t * 0.17; const r = 7.6 - 1.4 * glide(k, 0.3); return look([mid[0] + Math.cos(a) * r, gy + 2.9 - Math.sin(k * Math.PI) * 0.9, mid[2] + Math.sin(a) * r], [mid[0], gy + 1, mid[2]], tall ? 66 : 50); };
      await f.pass(5.3, c(0, 0));
      const calls = [];
      const kinds = ['mossling', 'mossling', 'grumblestone', 'dustnip', 'mossling', 'glumcap', 'mossling', 'dustnip'];
      for (let i = 0; i < 44; i++) { const a = i * 2.39996; const r = 6.5 + (i / 44) * 8; calls.push([mid[0] + Math.cos(a) * r - 6, mid[2] + Math.sin(a) * r, kinds[i % 8]]); }
      await f.callAt(calls, null);
      const next = [0, 0.18, 0.36, 0.54];
      const each = async () => {
        for (const [i, a] of team.entries()) {
          if (f.clock < next[i]) continue;
          const [foe] = await foes(f, a.pos, 5);
          if (!foe) { next[i] = f.clock + 0.1; continue; }
          a.face([foe.pos[0], foe.pos[1] + 0.5, foe.pos[2]]);
          a.send({ type: 'attack', id: foe.id });
          next[i] = f.clock + 0.66;
        }
      };
      for (let i = 0; i < 30; i++) { await each(); await f.frame(c(0, 0), { speed: 2 }); }
      await report(f, 'raid-fight');
      await shoot(f, 'raid-fight', 14, c, { each, speed: 0.75 });
      await report(f, 'raid-fight end');
      console.log(team.map((a) => [a.name, a.vitals?.hp]));
      await f.close();
    },
    /** Dawn: the hole in the wall, and "Repair everything". */
    async 'raid-end'() {
      const { f, step, row } = await march({ time: 0.785, wall: true, raid: { toughness: 2, hunt: false } });
      const c0 = look([-134, 41, row + 14], [-118, 38, row], 55);
      let n = 0;
      for (let i = 0; i < 60 * 45 && n < 90; i++) { await step(); await f.frame(c0, { speed: 3 }); if (i % 30 === 0) n = await f.run('return game.state.broken.size'); }
      console.log('broken', n);
      const hit = await f.run("return [...game.state.broken.keys()].map(k=>k.split(',').map(Number)).filter(p=>p[0]<-116&&p[2]>104&&p[2]<138)");
      // Before the biggest hole.
      const most = hit.map((p) => hit.filter((q) => Math.abs(p[2] - q[2]) < 4)).sort((p, q) => q.length - p.length)[0];
      console.log('the biggest hole', most.length);
      f.team.caller.tell('creatures:clear');
      f.team.caller.tell('raid:stop');
      await f.run('game.changeSettings({peaceful:true}); for (const e of game.entities) if (e.def.item) game.despawn(e)');
      await setTime(f, 0.249);
      const mid = [0, 1, 2].map((i) => most.reduce((a, p) => a + p[i] + 0.5, 0) / most.length);
      const team = ['Sam', 'Tess', 'Leo', 'Ana'].map((s) => f.team[s]);
      const x = mid[0] - 3.2;
      const h = await floor(f, team.map((_, i) => [x, mid[2] - 3 + i * 2]));
      let yaw = -Math.PI / 2;
      const place = (jump = () => 0) => team.forEach((a, i) => a.at([x, h[i] + jump(i), mid[2] - 3 + i * 2], yaw, 0.1));
      place();
      const way = spline([[mid[0] - 11.5, mid[1] + 1.6, mid[2] + 6], [mid[0] - 12, mid[1] + 1.8, mid[2] + 3], [mid[0] - 13.5, mid[1] + 3, mid[2] - 1]]);
      const c = (t, k) => look(way(glide(k, 0.25)), [mid[0], mid[1] + 1.2, mid[2]], tall ? 70 : 56);
      await f.pass(2.5, c(0, 0));
      await shoot(f, 'raid-end', 13, c, { each: (t, i) => {
        if (i === 270) f.team.caller.tell('raid:repair');
        if (t > 5.4) yaw = -Math.PI / 2 - (Math.PI + 0.25) * glide(Math.min(1, (t - 5.4) / 0.7), 0.3);
        if (t > 4.6 && t < 10.5) place((j) => Math.max(0, Math.sin((t - 4.6) * 5.6 + j * 0.9)) * 0.75);
      } });
      console.log('broken after the repair', await f.run('return game.state.broken.size'));
      await f.close();
    },
  };
  async function breach(id, inside) {
      const { f, step, row } = await march({ time: 0.785, wall: true, raid: { toughness: 6, hunt: false } });
      let broken = 0;
      let at;
      const c0 = look([-134, 41, row + 14], [-118, 38, row], 55);
      for (let i = 0; i < 60 * 40 && broken < 1; i++) {
        await step();
        await f.frame(c0, { speed: 2 });
        if (i % 6 === 0) { const s = await f.run("const r=game.scratch('raid').raid;return {broken:[...game.state.broken.keys()],cracks:[...r.cracks.keys()]}"); const west = (l) => l.map((k) => k.split(',').map(Number)).filter((p) => p[0] < -115 && p[2] > 106 && p[2] < 137); const gone = west(s.broken); broken = gone.length; at = gone.concat(west(s.cracks)); if (gone.length) at = at.filter((p) => Math.abs(p[2] - gone[0][2]) < 4); }
      }
      const mid = [0, 1, 2].map((i) => at.reduce((a, p) => a + p[i] + 0.5, 0) / at.length);
      console.log('wall is hit at', mid, broken);
      if (!broken) throw new Error('the wall held');
      await report(f, id);
      await shoot(f, id, 16, (t, k) => { const e = glide(k, 0.2); return inside ? look([mid[0] + 8.5 - e * 1.5, mid[1] + 1.6 + e * 0.4, mid[2] + 4 - e * 3], [mid[0], mid[1] + (tall ? 0.6 : 1), mid[2]], tall ? 44 : 48) : look([mid[0] - 8.5 + e * 1.2, mid[1] + 1.9, mid[2] + 6 - e * 4], [mid[0], mid[1] + 1, mid[2] - 1], tall ? 66 : 50); }, { each: step });
      console.log('broken', await f.run('return game.state.broken.size'));
      await f.close();
    }
}
