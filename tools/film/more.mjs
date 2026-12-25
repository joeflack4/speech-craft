// More shots: what Pip is asked, the lands, the weather and the places.
import * as F from './film.mjs';
const { look, glide, lerp, spline, skim, pilot, setTime, lastBuild, around } = F;

export function landShots({ open, shoot, floor, answered, tall }) {
  const TORCH = 21;
  /** A camera that starts over a player's shoulder and drifts round and up, always with what is built in view. */
  const shoulder = (me, goal, { side = 1, back = 5.2, up = 2.5, away = 9, rise = 5, fov = 56, seconds = 9, at = 0.55, delay = 1 } = {}) => {
    const d = [goal[0] - me[0], goal[2] - me[2]];
    const n = Math.hypot(...d);
    const [fx, fz] = [d[0] / n, d[1] / n];
    const [rx, rz] = [-fz * side, fx * side];
    const p = (b, s, h) => [me[0] - fx * b + rx * s, me[1] + h, me[2] - fz * b + rz * s];
    const way = spline([p(back, 2.4, up), p(back + 1.5, away * 0.55, up + rise * 0.45), p(back - 0.5, away, up + rise)]);
    const head = [me[0], me[1] + 1.6, me[2]];
    const eye = spline([lerp(head, goal, at), lerp(head, goal, 0.8), goal]);
    return (t) => { const k = glide((t - delay) / (seconds - delay), 0.35); return look(way(k), eye(k), tall ? fov + 16 : fov); };
  };
  const ask = (f, a, asks, t, text, hit) => { const q = a.ask(text, hit); q.film = t; asks.push(q); };
  const top = async (f, x, z) => (await floor(f, [[x, z]]))[0];

  const lands = {
    'land-coast': [[[118, -2], [150, 6], [190, -4], [232, 10], [268, 26]], 0.735, 3],
    'land-swamp': [[[-44, -112], [-10, -120], [26, -112], [62, -126], [92, -118]], 0.29, 3.5],
    'land-jungle': [[[-92, -82], [-62, -72], [-28, -78], [6, -66], [30, -74]], 0.31, 3],
    'land-mountains': [[[128, -196], [160, -212], [192, -232], [226, -238], [262, -226]], 0.285, 4],
    'land-autumn': [[[262, 64], [296, 50], [328, 58], [362, 62], [396, 48]], 0.72, 3],
    'land-valley': [[[-176, 104], [-146, 122], [-112, 132], [-82, 118], [-46, 108]], 0.28, 3],
    'land-snow': [[[-46, 342], [-16, 330], [12, 338], [40, 326], [72, 340]], 0.29, 4],
  };
  const shots = {};
  for (const [id, [points, time, over]] of Object.entries(lands)) shots[id] = async () => {
    const f = await open({ world: { time }, name: 'Cam' });
    await f.frame(look([points[0][0], 60, points[0][1]], [points[1][0], 50, points[1][1]]));
    const way = await skim(f, points, over, { least: 32, ahead: 9, soft: 12 });
    await f.pass(1, pilot(way, 0));
    await shoot(f, id, 10, (t, k) => pilot(way, glide(k, 0.1), { fov: tall ? 74 : 60, down: 3.5 }));
    await f.close();
  };

  return Object.assign(shots, {
    async 'open-castle'() {
      const f = await open({ world: { time: 0.272 }, name: 'Cam' });
      const a = await f.actor('Sam');
      a.at([-100, await top(f, -100, 172), 172.5]).face([-100, 36, 128]);
      a.tell('pip:options', { fights: true, shown: false, look: 'lantern' });
      await f.park([-100, 70, 175]);
      // The small trees that stood right before the camera are dug up.
      await f.run('for (let x=-106;x<=-82;x++) for (let z=146;z<=170;z++) for (let y=34;y<48;y++) { const b=game.getBlock(x,y,z); if (shared.isLeaves(b)||shared.isLog(b)) game.setBlock(x,y,z,0); }');
      const y = await top(f, -90, 163);
      const way = spline([[-90, y + 1.3, 166], [-91, y + 1.6, 162], [-94, y + 3.4, 157]]);
      const to = spline([[-101, y + 6, 135], [-101, y + 8, 132], [-100, y + 9.5, 126]]);
      const c = (t, k) => look(way(glide(k, 0.3)), to(glide(k, 0.3)), tall ? 88 : 72);
      await f.pass(3, c(0, 0));
      const asks = [];
      await shoot(f, 'open-castle', 12, c, { speed: (t) => (t < 1.6 ? 1 : 0.42), each: (t, i) => { if (i === 24) ask(f, a, asks, t, 'build a huge castle here', [-100, 34, 122]); answered(f, asks); } });
      await f.close();
    },

    async 'ask-house'() {
      const f = await open({ world: { time: 0.285 }, name: 'Cam' });
      const a = await f.actor('Sam');
      const me = [-100, await top(f, -100, 142), 142.5];
      a.at(me).face([-100, 36, 128]);
      await f.park([-100, 70, 150]);
      const c = shoulder(me, [-100, 37.5, 128], { seconds: 10 });
      await f.pass(3, c(0));
      const asks = [];
      const hit = [-100, (await top(f, -100, 128)) - 1, 128];
      await shoot(f, 'ask-house', 10, c, { speed: (t) => (t < 1.7 ? 1 : t < 5 ? 0.6 : 1), each: (t, i) => { if (i === 60) ask(f, a, asks, t, 'build me a big house here', hit); answered(f, asks); } });
      console.log(JSON.stringify(await lastBuild(f)));
      const c2 = shoulder(me, [-94, 36, 128], { side: 1, seconds: 9, away: 11, rise: 6 });
      await f.pass(1, c2(0));
      await shoot(f, 'ask-pond', 9, c2, { each: (t, i) => { if (i === 60) ask(f, a, asks, t, 'add a pond beside it', hit); answered(f, asks); } });
      await f.pass(1, c2(9));
      await shoot(f, 'ask-red', 7, (t) => c2(9 - t * 0.6), { each: (t, i) => { if (i === 60) ask(f, a, asks, t, 'make the house red', hit); answered(f, asks); } });
      await f.close();
    },

    async 'ask-dragon'() {
      const f = await open({ world: { time: 0.72 }, name: 'Cam' });
      const a = await f.actor('Sam');
      const me = [-100, await top(f, -100, 148), 148.5];
      a.at(me).face([-100, 38, 126]);
      await f.park([-100, 70, 150]);
      const c = shoulder(me, [-100, 42, 125], { side: -1, seconds: 11, away: 12, rise: 5, back: 6 });
      await f.pass(3, c(0));
      const asks = [];
      const hit = [-100, (await top(f, -100, 125)) - 1, 125];
      await shoot(f, 'ask-dragon', 11, c, { speed: (t) => (t < 1.7 ? 1 : t < 5 ? 0.5 : 1), each: (t, i) => { if (i === 60) ask(f, a, asks, t, 'make a huge dragon', hit); answered(f, asks); } });
      const o = await lastBuild(f);
      console.log(JSON.stringify(o));
      if (!tall) {
        await f.pass(1, c(11));
        await shoot(f, 'ask-turn', 8, (t) => c(11 - t * 0.35), { each: (t, i) => { if (i === 60) ask(f, a, asks, t, 'turn the dragon around', hit); answered(f, asks); } });
        await f.pass(1, c(8));
        await shoot(f, 'ask-night', 8, (t) => c(8.2 - t * 0.5), { each: (t, i) => { if (i === 60) ask(f, a, asks, t, 'make it night', hit); answered(f, asks); } });
      }
      const w = await around(f, o, { fov: tall ? 62 : 46, sweep: 95, rise: [0.1, 0.75], close: 0.95 });
      await setTime(f, 0.735);
      await f.pass(1, w(0));
      await shoot(f, 'dragon', 9, (t, k) => w(glide(k, 0.15)));
      await f.close();
    },

    async 'weather-rain'() {
      const f = await open({ world: { time: 0.745, weather: 'rain' }, name: 'Cam' });
      const way = spline([[-46, 46, 104], [-52, 42.5, 109], [-60, 40, 116], [-63, 39.5, 126]]);
      const c = (t, k) => look(way(glide(k, 0.2)), lerp([-46, 38, 134], [-44, 37, 134], k), tall ? 74 : 58);
      await f.pass(12, c(0, 0));
      await shoot(f, 'weather-rain', 9, c);
      await f.close();
    },
    async 'weather-snow'() {
      const f = await open({ world: { time: 0.3, weather: 'rain' }, name: 'Cam' });
      await f.frame(look([-14, 60, 330], [-28, 42, 314]));
      const at = await top(f, -14, 330);
      const way = spline([[-4, at + 10, 338], [-8, at + 8.5, 335], [-13, at + 7.5, 331]]);
      const c = (t, k) => look(way(glide(k, 0.2)), [-28, 43, 314], tall ? 74 : 58);
      await f.pass(12, c(0, 0));
      await shoot(f, 'weather-snow', 9, c);
      await f.close();
    },
    async 'weather-storm'() {
      const f = await open({ world: { time: 0.755, weather: 'clear' }, name: 'Cam' });
      // The soft flashes are a switch in the menu, off unless asked for.
      await f.ev("localStorage.setItem('speech-craft-flashes','on')");
      const a = await f.actor('Sam');
      a.at([168, 36, 42]).face([168, 33, 14]);
      await f.frame(look([168, 50, 40], [168, 33, 14]));
      await f.answer(a.ask('build a huge pirate ship', [168, 32, 14]), undefined);
      await f.pass(4);
      a.at([150, 60, 90]);
      a.tell('pip:options', { fights: true, shown: false, look: 'lantern' });
      await f.run("game.state.setWeather('storm'); game.state.weather.left = 1e9");
      const o = await lastBuild(f);
      const m = [(o.min[0] + o.max[0]) / 2, 42, (o.min[2] + o.max[2]) / 2];
      const way = spline([[m[0] + 30, 34.2, m[2] + 26], [m[0] + 14, 34.6, m[2] + 31], [m[0] - 8, 36.5, m[2] + 30], [m[0] - 24, 40, m[2] + 22]]);
      const c = (t, k) => look(way(glide(k, 0.2)), [m[0], 41, m[2]], tall ? 70 : 58, Math.sin(t * 0.9) * 0.02);
      await f.pass(13, c(0, 0));
      const lines = [];
      await shoot(f, 'weather-storm', 14, c, { each: async (t, i) => { if (i === 150 || i === 480) { await f.run("game.tell('weather:thunder', {})"); lines.push(t.toFixed(1)); } } });
      console.log('thunder at', lines);
      await f.close();
    },

    async cave() {
      const f = await open({ world: { time: 0.4 }, name: 'Cam' });
      await f.frame(look([3, 8, 3], [8, 8, 3], 70));
      // A straight way over a cave's floor, 20 blocks long and high enough, past as many glowing crystals as there are.
      const best = await f.run(`const g=(x,y,z)=>game.getBlock(x,y,z), solid=(x,y,z)=>shared.isSolid(g(x,y,z)), ore=[];
        for(let x=-64;x<70;x++)for(let z=-64;z<70;z++)for(let y=3;y<20;y++)if(g(x,y,z)===33&&[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]].some(d=>!g(x+d[0],y+d[1],z+d[2])))ore.push([x,y,z]);
        const foot=new Map(), at=(x,z,y)=>{for(const d of [0,1,-1])if(solid(x,y-1+d,z)&&[0,1,2,3,4].every(u=>!g(x,y+d+u,z)))return y+d;};
        let best=[-1];
        for(let x=-60;x<66;x+=2)for(let z=-60;z<66;z+=2)for(let y=4;y<14;y++){ if(!solid(x,y-1,z)||g(x,y,z))continue;
          for(let i=0;i<8;i++){const a=i*Math.PI/4,c=Math.cos(a),q=Math.sin(a);let h=y,ok=true;const way=[];for(let d=0;d<=20&&ok;d++){const X=Math.round(x+c*d),Z=Math.round(z+q*d);const n=at(X,Z,h);if(n===undefined||at(Math.round(x+c*d-q),Math.round(z+q*d+c),n)===undefined||at(Math.round(x+c*d+q),Math.round(z+q*d-c),n)===undefined)ok=false;else{h=n;way.push([X,h,Z]);}}
            if(!ok)continue;let s=0;for(const o of ore){const d=(o[0]-x)*c+(o[2]-z)*q,e=Math.abs((o[0]-x)*-q+(o[2]-z)*c);if(d>7&&d<30&&e<9&&e>1.5&&Math.abs(o[1]-y-2)<6)s+=1/(1+e*0.15);}if(s>best[0])best=[s,a,way];}}
        return [ore.length,...best]`);
      const [ores, score, a, line] = best;
      console.log('crystals', ores, 'score', score, 'from', line?.[0], a);
      const y = (d) => { const u = Math.min(19, Math.max(0, d)); const i = Math.floor(u); return line[i][1] + (line[i + 1][1] - line[i][1]) * (u - i); };
      const soft = (d) => [-2, -1, 0, 1, 2].reduce((n, e) => n + y(d + e), 0) / 5;
      const p = (d, side = 0, up = 0) => [line[0][0] + 0.5 + Math.cos(a) * d - Math.sin(a) * side, soft(d) + up, line[0][2] + 0.5 + Math.sin(a) * d + Math.cos(a) * side];
      // Torches along the way, as anybody down there would put them.
      await f.run(`for (const [d, e] of [[5,2],[8,-2],[12,2],[15,-2],[19,2],[22,-2]]) { const x=Math.floor(${line[0][0]}+0.5+Math.cos(${a})*d-Math.sin(${a})*e), z=Math.floor(${line[0][2]}+0.5+Math.sin(${a})*d+Math.cos(${a})*e); let y=${line[10][1]}+3; while(y>2&&!shared.isSolid(game.getBlock(x,y,z)))y--; if(!game.getBlock(x,y+1,z))game.setBlock(x,y+1,z,${TORCH}); }`);
      const s = await f.actor('Sam');
      const walk = (t) => { const d = Math.min(18, 5 + t * 1.25); s.at([p(d)[0], Math.ceil(y(d) - 0.01), p(d)[2]], Math.atan2(-Math.cos(a), -Math.sin(a)), 0); };
      walk(0);
      const c = (t) => { const d = Math.min(18, 5 + t * 1.25); return look(p(d - 4.2, 0.7, 2.1), p(d + 5, -0.4, 1.5), tall ? 74 : 60); };
      await f.pass(3, c(0));
      await shoot(f, 'cave', 10, c, { each: (t) => walk(t) });
      await f.close();
    },
    async village() {
      const f = await open({ world: { time: 0.725 }, name: 'Cam' });
      const way = spline([[-30, 50, 98], [-40, 46, 104], [-52, 42, 110], [-66, 40.5, 122]]);
      const c = (t, k) => look(way(glide(k, 0.2)), [-46, 37, 133], tall ? 74 : 56);
      await f.pass(2, c(0, 0));
      await shoot(f, 'village', 10, c);
      await f.close();
    },
    async ruin() {
      const f = await open({ world: { time: 0.715 }, name: 'Cam' });
      await f.frame(look([57, 60, 140], [57, 40, 126]));
      const w = await around(f, { min: [52, 36, 121], max: [62, 42, 131] }, { fov: tall ? 64 : 48, sweep: 60, rise: [0.9, 0.5], close: 0.85 });
      await f.pass(1, w(0));
      await shoot(f, 'ruin', 8, (t, k) => w(glide(k, 0.2)));
      const chest = await f.run('for(let x=50;x<64;x++)for(let y=34;y<42;y++)for(let z=119;z<134;z++)if(shared.unturned(game.getBlock(x,y,z))===53)return [x,y,z,shared.BLOCKS[game.getBlock(x,y,z)].box.front]');
      console.log('chest', chest);
      if (chest) {
        // From above its front, down to it.
        const spots = [];
        for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; spots.push([chest[0] + 0.5 + Math.cos(a) * 4.5, chest[1] + 3.6, chest[2] + 0.5 + Math.sin(a) * 4.5]); }
        const ok = await f.run(`const to=[${chest[0] + 0.5},${chest[1] + 1.05},${chest[2] + 0.5}];return ${JSON.stringify(spots)}.map(p=>{for(let i=0;i<40;i++){const q=p.map((v,j)=>v+(to[j]-v)*i/40);for(const d of [0,.5,-.5])if(game.getBlock(Math.floor(q[0]+d),Math.floor(q[1]),Math.floor(q[2]+d)))return false}return true})`);
        const [dx, dz] = [[0, -1], [1, 0], [0, 1], [-1, 0]][chest[3]];
        const best = spots.filter((_, i) => ok[i]).sort((p, q) => ((q[0] - chest[0]) * dx + (q[2] - chest[2]) * dz) - ((p[0] - chest[0]) * dx + (p[2] - chest[2]) * dz))[0];
        if (best) {
          const mid = [chest[0] + 0.5, chest[1] + 0.5, chest[2] + 0.5];
          await f.pass(0.5, look(best, mid, 50));
          await shoot(f, 'ruin-chest', 6, (t, k) => look(lerp(best, mid, 0.5 * glide(k, 0.35)), mid, 50));
        }
      }
      await f.close();
    },

    async boat() {
      const f = await open({ world: { time: 0.735 }, name: 'Cam' });
      const [sam, tess] = [await f.actor('Sam'), await f.actor('Tess')];
      const from = [150, 32, 22];
      await f.frame(look([140, 40, 30], from));
      sam.at([152, 33, 22], -Math.PI / 2, 0); tess.at([152, 33, 23.5], -Math.PI / 2, 0);
      await f.pass(0.3);
      sam.tell('boats:place', { block: from });
      await f.pass(0.4);
      const boat = await f.run("return game.entities.find(e=>e.kind==='boat')?.id");
      sam.send({ type: 'interact', id: boat });
      await f.pass(0.3);
      tess.send({ type: 'interact', id: boat });
      await f.pass(0.3);
      const t0 = f.clock;
      const line = spline([[150.5, 22.5], [172, 20], [196, 10], [222, 14], [250, 26]]);
      const at = () => { const k = ((f.clock - t0) * 4.2) / 106; const [p, q] = [line(k), line(Math.min(1, k + 0.01))]; return [p, Math.atan2(q[1] - p[1], q[0] - p[0])]; };
      const row = () => {
        const [p, a] = at();
        const yaw = Math.atan2(-Math.cos(a), -Math.sin(a));
        sam.tell('boats:move', { x: p[0], z: p[1], yaw });
        for (const s of [sam, tess]) s.send({ type: 'state', pos: [p[0], 32.9, p[1]], yaw, pitch: 0 });
      };
      const cam = (k) => { const [p, a] = at(); const g = glide(k, 0.2); const turn = a + 2.5 - g * 1.5; const d = 7.5 - g * 1.2; return look([p[0] + Math.cos(turn) * d, 34.6 + g * 0.8, p[1] + Math.sin(turn) * d], [p[0], 33.7, p[1]], tall ? 70 : 52); };
      for (let i = 0; i < 90; i++) { row(); await f.frame(cam(0)); }
      await shoot(f, 'boat', 11, (t, k) => cam(k), { each: row });
      console.log(await f.run("return game.entities.find(e=>e.kind==='boat').state"));
      await f.close();
    },
  });
}
