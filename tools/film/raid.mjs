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
      const { f, step, lead, row } = await march({ time: 0.7755, pace: 2 });
      const way = await ground(f, [[lead - 25, row + 4], [lead - 16, row + 4], [lead - 4, row + 7]]);
      await report(f, 'raid-wide');
      await shoot(f, 'raid-wide', 15, (t, k) => { const e = glide(k, 0.3); return look(up(way(e), 2 + e * e * 5.5), lerp([-119, 40, 121], [-119, 36.5, 122], e), tall ? 66 : 46); }, { each: step });
      await report(f, 'raid-wide end');
      if (!tall) console.log('live', await f.ev('film.bench(180)'));
      await f.close();
    },
    /** Face to face: the camera falls back before the front row. */
    async 'raid-front'() {
      const { f, step, lead, row } = await march({ time: 0.777, pace: 2.5 });
      const way = await ground(f, [[lead - 1.6, row], [lead + 12, row], [lead + 27, row]]);
      await report(f, 'raid-front');
      await shoot(f, 'raid-front', 10, (t) => { const e = Math.min(1, (t * 2.35) / 28.6); const p = way(e); return look(up(p, 1.15 + t * 0.06), [p[0] - 9, p[1] + 0.85, row - 0.5], tall ? 56 : 40); }, { each: step });
      await f.close();
    },
    /** Beside them, at their height, as they march. */
    async 'raid-side'() {
      const { f, step, lead, row } = await march({ time: 0.783, pace: 2.2, spread: 0.8 });
      const way = await ground(f, [[lead - 17, row + 14], [lead - 6, row + 11.5], [lead + 9, row + 9]]);
      await report(f, 'raid-side');
      await shoot(f, 'raid-side', 11, (t, k) => { const e = glide(k, 0.12); const p = way(e); return look(up(p, 1.45), [p[0] + 4.5, p[1] + 1.1, row - 3], tall ? 64 : 48); }, { each: step });
      await f.close();
    },
    /** One face, and then all of them. */
    async 'raid-rise'() {
      const { f, step, lead, row } = await march({ time: 0.779, pace: 1.5 });
      const near = (await foes(f, [lead - 6, 36, row])).filter((e) => e.kind === 'mossling')[0];
      await report(f, 'raid-rise');
      let at = [...near.pos];
      const c = (t) => {
        const e = glide(Math.max(0, (t - 2.4) / 9), 0.3);
        const low = [at[0] + 2.3, at[1] + 0.95, at[2] + 0.5];
        return look(lerp(low, [lead + 9, 49, row + 5], e), lerp([at[0], at[1] + 0.72, at[2]], [lead - 9, 35.5, row], glide(Math.max(0, (t - 2.2) / 6), 0.3)), tall ? lerp(50, 72, e) : lerp(38, 56, e));
      };
      await shoot(f, 'raid-rise', 13, c, { each: async (t) => {
        await step();
        const now = await f.run(`return game.entity('${near.id}')?.pos`);
        if (now) at = lerp(at, now, t < 0.1 ? 1 : 0.12);
      } });
      await f.close();
    },
    /** From the wall, over the archers, down on them. */
    async 'raid-top'() {
      const { f, step, row } = await march({ time: 0.787, wall: true, spread: 0.85 });
      const way = spline([[-113.6, 45.4, row + 11], [-113.8, 45.2, row + 5], [-114.4, 45.6, row - 1]]);
      await report(f, 'raid-top');
      await shoot(f, 'raid-top', 13, (t, k) => { const e = glide(k, 0.2); return look(way(e), [-131, 34.5, row + 2 - e * 2], tall ? 76 : 60); }, { each: step });
      await f.close();
    },
    /** They break the wall. */
    async 'raid-wall'() {
      const { f, step, row } = await march({ time: 0.785, wall: true, raid: { toughness: 6 } });
      let broken = 0;
      let at;
      const c0 = look([-134, 41, row + 14], [-118, 38, row], 55);
      for (let i = 0; i < 60 * 40 && broken < 1; i++) {
        await step();
        await f.frame(c0, { speed: 2 });
        if (i % 6 === 0) { const s = await f.run("const r=game.scratch('raid').raid;return {broken:[...game.state.broken.keys()],cracks:[...r.cracks.keys()]}"); broken = s.broken.length; at = s.cracks.concat(s.broken).map((k) => k.split(',').map(Number)).filter((p) => p[0] < -115); }
      }
      const mid = [0, 1, 2].map((i) => at.reduce((a, p) => a + p[i] + 0.5, 0) / at.length);
      console.log('wall is hit at', mid, broken);
      await report(f, 'raid-wall');
      await shoot(f, 'raid-wall', 16, (t, k) => { const e = glide(k, 0.2); return look([mid[0] - 7.5 + e * 1.5, mid[1] + 3 - e * 0.4, mid[2] + 7 - e * 5], [mid[0], mid[1] + 0.2, mid[2]], tall ? 66 : 50); }, { each: step });
      console.log('broken', await f.run('return game.state.broken.size'));
      await f.close();
    },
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
      const { f, step, row } = await march({ time: 0.785, wall: true, raid: { toughness: 2 } });
      const c0 = look([-134, 41, row + 14], [-118, 38, row], 55);
      let n = 0;
      for (let i = 0; i < 60 * 45 && n < 90; i++) { await step(); await f.frame(c0, { speed: 3 }); if (i % 30 === 0) n = await f.run('return game.state.broken.size'); }
      console.log('broken', n);
      const hit = await f.run("return [...game.state.broken.keys()].map(k=>k.split(',').map(Number)).filter(p=>p[0]<-114)");
      f.team.caller.tell('creatures:clear');
      f.team.caller.tell('raid:stop');
      await f.run('game.changeSettings({peaceful:true}); for (const e of game.entities) if (e.def.item) game.despawn(e)');
      await setTime(f, 0.249);
      const mid = [0, 1, 2].map((i) => hit.reduce((a, p) => a + p[i] + 0.5, 0) / hit.length);
      const team = ['Sam', 'Tess', 'Leo', 'Ana'].map((s) => f.team[s]);
      const x = mid[0] - 5;
      const h = await floor(f, team.map((_, i) => [x, mid[2] - 3 + i * 2]));
      const place = (jump = () => 0) => team.forEach((a, i) => a.at([x, h[i] + jump(i), mid[2] - 3 + i * 2], -Math.PI / 2, 0.15));
      place();
      const way = spline([[mid[0] - 14, mid[1] + 1.5, mid[2] + 7], [mid[0] - 15, mid[1] + 2.5, mid[2] + 3], [mid[0] - 17, mid[1] + 5, mid[2] - 2]]);
      const c = (t, k) => look(way(glide(k, 0.25)), [mid[0], mid[1] + 1.2, mid[2]], tall ? 70 : 56);
      await f.pass(2.5, c(0, 0));
      await shoot(f, 'raid-end', 13, c, { each: (t, i) => {
        if (i === 270) f.team.caller.tell('raid:repair');
        if (t > 4.6 && t < 9) place((j) => Math.max(0, Math.sin((t - 4.6) * 5.6 + j * 0.9)) * 0.75);
      } });
      console.log('broken after the repair', await f.run('return game.state.broken.size'));
      await f.close();
    },
  };
}
