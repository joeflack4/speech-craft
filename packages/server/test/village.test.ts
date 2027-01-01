/** The cat village of the villager room: what everybody does all day. No model, no graphics card. */
import { describe, expect, it } from 'vitest';
import { B, BASKET_KIND, BLOCKS, BUTTERFLY_KIND, CATS, CAT_POSES, FOLK_KIND, type CatId, type Vec3 } from '@speech-craft/shared';
import '../src/features';
import { QUIET, ROUTINES, SHOW, doing, engage, live, makeVillage, toVillage, type Village } from '../src/features/villager-routines';
import { FIRE_SLOTS, SEATS, STORE_SLOTS, buildVillage, groundOf, pathTo } from '../src/features/villager-village';
import { Game, type GamePlayer } from '../src/game';
import { GameState } from '../src/state';

const DT = 0.1;

function make() {
  const state = new GameState(1337);
  const players: GamePlayer[] = [];
  const game = new Game(state, [0.5, 40, 0.5], { players: () => players, send: () => {}, broadcast: () => {}, flushEdits: () => {} });
  buildVillage(game);
  const village = makeVillage(game, 'ink');
  const run = (seconds: number, each?: () => void) => { for (let i = 0; i < Math.round(seconds / DT); i++) { live(village, game, DT); each?.(); } };
  /** A visitor, at a place in the village's blocks. */
  const visit = (x: number, z: number) => {
    const pos: Vec3 = [village.ground.base[0] + 0.5 + x, village.ground.base[1], village.ground.base[2] + 0.5 + z];
    players[0] = { id: 'p1', name: 'Ana', pos, yaw: 0, pitch: 0, guest: false } as GamePlayer;
  };
  return { game, state, village, run, visit };
}
const actor = (v: Village, id: CatId) => v.actors.find((a) => a.id === id)!;
const at = (v: Village, id: CatId) => toVillage(v.ground, actor(v, id).entity.pos);
const poseOf = (v: Village, id: CatId) => actor(v, id).entity.state.pose as string;

describe('the cat village', () => {
  it('has the four of them, three baskets and a butterfly', () => {
    const { game } = make();
    expect(game.entities.filter((e) => e.kind === FOLK_KIND).map((e) => e.state.who).sort()).toEqual(CATS.map((c) => c.id).sort());
    expect(game.entities.filter((e) => e.kind === BASKET_KIND)).toHaveLength(3);
    expect(game.entities.filter((e) => e.kind === BUTTERFLY_KIND)).toHaveLength(1);
  });

  it('runs twenty minutes: nobody stuck, wet or inside a block, routines repeat, and baskets are moved but never lost or doubled', () => {
    const { game, state, village, run } = make();
    const by = village.ground.base[1];
    const bad: string[] = [];
    const still = new Map(village.actors.map((a) => [a.id, { since: 0, what: '' }]));
    const poses = new Set<string>();
    const trips = new Set<string>();
    let time = 0;
    run(1200, () => {
      time += DT;
      for (const a of village.actors) {
        const [x, y, z] = a.entity.pos;
        const feet = state.wet(Math.floor(x), Math.floor(y + 0.01), Math.floor(z));
        const head = state.wet(Math.floor(x), Math.floor(y + 1.2), Math.floor(z));
        const under = state.wet(Math.floor(x), Math.floor(y - 0.01), Math.floor(z));
        if (BLOCKS[feet]?.kind === 'cube' || BLOCKS[head]?.kind === 'cube') bad.push(`${a.id} in a block at ${toVillage(village.ground, a.entity.pos)} ${time.toFixed(0)}`);
        if ([feet, under].includes(B.water) || (y < by - 0.01)) bad.push(`${a.id} wet at ${toVillage(village.ground, a.entity.pos)} ${time.toFixed(0)}`);
        // Walking, but getting nowhere.
        const s = still.get(a.id)!;
        const what = `${a.step} ${a.entity.pos.map((n) => n.toFixed(2))} ${a.entity.state.pose}`;
        if (what !== s.what) { s.what = what; s.since = time; } else if (['walk', 'carry', 'stalk'].includes(a.entity.state.pose as string) && time - s.since > 3) bad.push(`${a.id} stuck ${what}`);
        poses.add(a.entity.state.pose as string);
      }
      const held = village.actors.filter((a) => a.basket);
      const baskets = game.entities.filter((e) => e.kind === BASKET_KIND);
      if (baskets.length !== 3 || baskets.filter((b) => b.state.held).length !== held.length || new Set(held.map((a) => a.basket!.id)).size !== held.length) bad.push(`baskets at ${time.toFixed(0)}`);
      for (const b of baskets) {
        if (b.state.held) continue;
        const [x, z] = toVillage(village.ground, b.pos);
        const slot = [...STORE_SLOTS, ...FIRE_SLOTS].find(([sx, sz]) => Math.hypot(sx - x, sz - z) < 0.2);
        if (!slot) bad.push(`basket adrift at ${x} ${z}`);
        else trips.add(`${b.id} ${slot[1] === FIRE_SLOTS[0]![1] ? 'fire' : 'store'}`);
      }
      if (new Set(baskets.filter((b) => !b.state.held).map((b) => b.pos.join())).size !== baskets.filter((b) => !b.state.held).length) bad.push('two baskets in one place');
      if (bad.length > 20) throw new Error(bad.join('\n'));
    });
    expect(bad).toEqual([]);
    for (const a of village.actors) expect(a.rounds, a.id).toBeGreaterThanOrEqual(4);
    // Every basket has been to both places, and every pose has been struck.
    for (const b of game.entities.filter((e) => e.kind === BASKET_KIND)) expect([...trips].filter((t) => t.startsWith(`${b.id} `)).length).toBeGreaterThan(0);
    expect(new Set([...trips].map((t) => t.split(' ')[1]))).toEqual(new Set(['fire', 'store']));
    expect([...poses].sort()).toEqual(Object.keys(CAT_POSES).sort());
  });

  it("takes two to four minutes for each one's own day", () => {
    const { village, run } = make();
    village.next = Infinity;
    const began = new Map<string, number[]>();
    let time = 0;
    run(900, () => {
      time += DT;
      for (const a of village.actors) { const list = began.get(a.id) ?? [0]; if (a.rounds >= list.length) began.set(a.id, [...list, time]); }
    });
    for (const [id, times] of began) {
      const day = times[2]! - times[1]!;
      expect(day, `${id} ${day.toFixed(0)} s`).toBeGreaterThan(100);
      expect(day, `${id} ${day.toFixed(0)} s`).toBeLessThan(250);
    }
  });

  it('goes the same way every time', () => {
    const one = make();
    const two = make();
    one.run(300);
    two.run(300);
    expect(one.village.actors.map((a) => a.entity.pos)).toEqual(two.village.actors.map((a) => a.entity.pos));
  });

  it('has a flute at the fire that brings the others to dance, the two grown-ups taking turns', () => {
    const { village, run } = make();
    const heard: string[] = [];
    run(SHOW.first + SHOW.every * 2, () => {
      const show = village.show;
      if (!show?.playing || heard.at(-1) === `${show.who} ${village.shows}`) return;
      const others = village.actors.filter((a) => a.id !== show.who);
      if (others.filter((a) => a.entity.state.pose === 'dance').length === 3) heard.push(`${show.who} ${village.shows}`);
    });
    expect(heard).toEqual(['cat-woman 1', 'cat-man 2']);
  });

  it('gets back on track when somebody is put somewhere else', () => {
    const { village, run } = make();
    village.next = Infinity;
    run(3);
    const girl = actor(village, 'cat-girl');
    const [bx, by, bz] = village.ground.base;
    // Into the pond.
    girl.entity.pos = [bx + 10, by, bz - 17];
    run(30);
    expect(Math.hypot(at(village, 'cat-girl')[0] - ROUTINES['cat-girl'][girl.step]!.at[0], at(village, 'cat-girl')[1] - ROUTINES['cat-girl'][girl.step]!.at[1])).toBeLessThan(25);
    run(200);
    expect(girl.rounds).toBeGreaterThan(0);
  });

  it('finds a way round the water', () => {
    const { game } = make();
    const ground = groundOf(game);
    let from: [number, number] = [6, -25];
    for (const corner of pathTo(ground, from, [13, -10])) {
      for (let i = 0; i <= 20; i++) {
        const [x, z] = [from[0] + (corner[0] - from[0]) * (i / 20), from[1] + (corner[1] - from[1]) * (i / 20)];
        expect(ground.height(Math.round(x), Math.round(z)), `${x} ${z}`).toBeDefined();
      }
      from = [corner[0], corner[1]];
    }
    expect(from).toEqual([13, -10]);
  });

  it('stops for the visitor, turns to them, and goes on after a quiet while or when they walk away', () => {
    const { village, run, visit } = make();
    village.next = Infinity;
    run(2);
    const woman = actor(village, 'cat-woman');
    const [x, z] = at(village, 'cat-woman');
    visit(x, z + 3);
    const step = woman.step;
    engage(village, 'cat-woman', 2);
    const stood = [...woman.entity.pos];
    run(QUIET + 1.5);
    expect(woman.entity.pos).toEqual(stood);
    expect(['stand', 'carry']).toContain(poseOf(village, 'cat-woman'));
    // Facing south, toward the visitor.
    expect(Math.cos(woman.entity.yaw)).toBeCloseTo(-1, 1);
    expect(woman.step).toBe(step);
    run(2);
    expect(woman.entity.pos).not.toEqual(stood);

    engage(village, 'cat-woman');
    run(1);
    const again = [...woman.entity.pos];
    visit(x, z + 30);
    run(1);
    expect(woman.entity.pos).not.toEqual(again);
  });

  it('wakes a sleeper, leaves the seated sitting, and keeps a basket in hand', () => {
    const { village, run, visit } = make();
    village.next = Infinity;
    const until = (id: CatId, pose: string) => { for (let i = 0; i < 6000 && poseOf(village, id) !== pose; i++) run(DT); expect(poseOf(village, id)).toBe(pose); };
    const speak = (id: CatId) => { const [x, z] = at(village, id); visit(x, z + 2); engage(village, id); };
    until('cat-man', 'nap');
    speak('cat-man');
    run(0.5);
    expect(poseOf(village, 'cat-man')).toBe('yawn');
    // One whole yawn before anything else.
    run(5);
    expect(poseOf(village, 'cat-man')).toBe('stand');
    until('cat-girl', 'sit');
    speak('cat-girl');
    run(2);
    expect(poseOf(village, 'cat-girl')).toBe('sit');
    expect(SEATS).toContainEqual(at(village, 'cat-girl').map(Math.round));
    until('cat-woman', 'carry');
    speak('cat-woman');
    const basket = actor(village, 'cat-woman').basket;
    run(3);
    expect(actor(village, 'cat-woman').basket).toBe(basket);
    expect(actor(village, 'cat-woman').entity.state.holds).toBe('basket');
    expect(doing(village, 'cat-woman')).toMatch(/basket/);
  });
});
