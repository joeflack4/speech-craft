// Pictures of the land from many places, to choose from: node scout.mjs
import { Film, buildServer, look, scout, TMP } from './film.mjs';
buildServer();
const f = await Film.open({ world: {} });
const P = (x, y, z, dx, dz, dy = -6, fov = 55) => look([x, y, z], [x + dx, y + dy, z + dz], fov);
const list = [
  [P(20, 42, 85, -40, 10), .27, 'lake->valley sunrise E'], [P(-10, 44, 40, 40, 40), .27, 'lake sunrise'],
  [P(-240, 50, 10, 40, -40, 2), .27, 'W mountain'], [P(-300, 44, 0, 60, -20, 4), .27, 'W lake to mtn'],
  [P(150, 48, 0, 60, 10), .73, 'coast sunset'], [P(90, 44, 40, 40, -20), .73, 'coast 2'],
  [P(-120, 48, -60, -40, 0), .4, 'lake -190'], [P(-20, 48, -90, 40, -10), .4, 'jungle'],
  [P(60, 46, -100, 40, 0), .4, 'swamp'], [P(330, 50, 40, 30, 30), .4, 'autumn'],
  [P(-60, 50, 90, -40, 38), .4, 'valley'], [P(-46, 50, 105, 0, 28, -14), .4, 'village'],
  [P(260, 60, -350, 40, 20, -4), .4, 'far mtn NE'], [P(-280, 64, -200, 40, 0, -6), .4, 'mtn NW'],
  [P(0, 60, -10, 30, -30, -12), .4, 'desert'], [P(-60, 50, 310, 20, 20), .4, 'snow S'],
  [P(170, 70, -240, 30, 20, -10), .4, 'mtn NE2'], [P(-340, 44, 130, 40, 40), .4, 'swamp W'],
];
await scout(f, list, `${TMP}/places.jpg`);
await f.close();
