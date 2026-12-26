/** The bag and chest windows as in Minecraft: what each click does, and that nothing is ever copied or lost. */
import { describe, expect, it } from 'vitest';
import { B, DROPPED_ITEM, freshVitals, type ServerMessage, type Stack, type Vec3 } from '@speech-craft/shared';
import '../src/features';
import { boxAt } from '../src/containers';
import { Game, type GamePlayer } from '../src/game';
import { recordOf } from '../src/inventory';
import { GameState } from '../src/state';

const FLOOR = 40;
const stand: Vec3 = [0.5, FLOOR + 1, 0.5];
const CHEST: Vec3 = [2, FLOOR + 1, 0];
const FURNACE: Vec3 = [0, FLOOR + 1, 2];

function world(mode: 'survival' | 'creative' = 'survival') {
  const state = new GameState(1337);
  for (let x = -30; x <= 30; x++) for (let z = -30; z <= 30; z++) state.set(x, FLOOR, z, B.grass);
  state.set(...CHEST, B.chest);
  state.set(...FURNACE, B.furnace);
  state.drainEdits();
  const sent: Record<string, ServerMessage[]> = { p1: [], p2: [] };
  const players = ['Ana', 'Ben'].map((name, i): GamePlayer => ({ id: `p${i + 1}`, name, pos: [...stand], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() }));
  const [ana, ben] = players;
  const game = new Game(state, stand, { players: () => players, send: (p, m) => sent[p.id].push(m), broadcast: (m) => { for (const l of Object.values(sent)) l.push(m); }, flushEdits: () => {} });
  game.changeSettings({ mode });
  for (const p of players) game.joined(p);
  const act = (data: Record<string, unknown>, who = ana) => game.message(who, 'cursor:act', data);
  const click = (area: string, index: number, button = 0, who = ana) => act({ do: 'click', area, index, button }, who);
  const open = (at: Vec3, who = ana) => game.interact(who, { block: at });
  const bag = (who = ana) => recordOf(game, who).bag;
  const hand = (who = ana) => recordOf(game, who).cursor;
  const chest = () => boxAt(state, 'chest', CHEST).slots;
  const oven = () => boxAt(state, 'furnace', FURNACE).slots;
  const lying = () => game.entities.filter((e) => e.kind === DROPPED_ITEM);
  const run = (seconds: number) => { for (let i = 0; i < Math.round(seconds * 15); i++) game.tick(); };
  /** Every item there is, wherever it is. */
  const total = () => {
    const have: Record<string, number> = {};
    const add = (item: string, count: number) => { have[item] = (have[item] ?? 0) + count; };
    for (const who of players) {
      const r = recordOf(game, who);
      for (const s of [...r.bag, ...(r.worn ?? []), ...(r.pip?.slots ?? []), r.cursor]) if (s) add(s.item, s.count);
    }
    for (const s of Object.values(state.containers).flatMap((b) => b.slots)) if (s) add(s.item, s.count);
    for (const e of lying()) add(e.state.item as string, e.state.count as number);
    return have;
  };
  return { game, state, sent, players, ana, ben, act, click, open, bag, hand, chest, oven, lying, run, total };
}
const dirt = (count: number): Stack => ({ item: 'dirt', count });

describe('one click', () => {
  it('takes and puts a whole stack, merges and swaps', () => {
    const { click, bag, hand } = world();
    bag()[0] = dirt(10);
    bag()[1] = dirt(60);
    bag()[2] = { item: 'stick', count: 2 };
    click('bag', 0);
    expect([bag()[0], hand()]).toEqual([null, dirt(10)]);
    click('bag', 1);
    expect([bag()[1], hand()]).toEqual([dirt(64), dirt(6)]);
    click('bag', 2);
    expect([bag()[2], hand()]).toEqual([dirt(6), { item: 'stick', count: 2 }]);
  });

  it('with the right button takes half, then puts one down', () => {
    const { click, bag, hand } = world();
    bag()[0] = dirt(7);
    click('bag', 0, 2);
    expect([bag()[0], hand()]).toEqual([dirt(3), dirt(4)]);
    click('bag', 5, 2);
    click('bag', 0, 2);
    expect([bag()[5], bag()[0], hand()]).toEqual([dirt(1), dirt(4), dirt(2)]);
  });
});

describe('a drag', () => {
  it('shares evenly with the left button and keeps the rest in hand', () => {
    const { act, bag, hand, click } = world();
    bag()[0] = dirt(10);
    click('bag', 0);
    act({ do: 'drag', button: 0, slots: [1, 2, 3, 3].map((index) => ({ area: 'bag', index })) });
    expect([bag()[1], bag()[2], bag()[3], hand()]).toEqual([dirt(3), dirt(3), dirt(3), dirt(1)]);
  });

  it('puts one in each with the right button, only where it fits', () => {
    const { act, bag, hand, click } = world();
    bag()[0] = dirt(2);
    bag()[1] = { item: 'stick', count: 1 };
    click('bag', 0);
    act({ do: 'drag', button: 2, slots: [1, 2, 3, 4].map((index) => ({ area: 'bag', index })) });
    expect([bag()[1]!.item, bag()[2], bag()[3], bag()[4], hand()]).toEqual(['stick', dirt(1), dirt(1), null, undefined]);
  });
});

describe('the other ways', () => {
  it('gathers the same item up to a full stack, part stacks first', () => {
    const { act, bag, hand, click, open, chest } = world();
    open(CHEST);
    bag()[0] = dirt(5);
    bag()[1] = dirt(64);
    bag()[2] = dirt(20);
    chest()[0] = dirt(30);
    click('bag', 0);
    act({ do: 'gather', area: 'bag', index: 0 });
    expect(hand()).toEqual(dirt(64));
    expect([chest()[0], bag()[1], bag()[2]]).toEqual([null, dirt(55), null]);
  });

  it('swaps a slot with a hotbar square', () => {
    const { act, bag } = world();
    bag()[20] = dirt(5);
    bag()[3] = { item: 'stick', count: 1 };
    act({ do: 'swap', area: 'bag', index: 20, hotbar: 3 });
    expect([bag()[3], bag()[20]!.item]).toEqual([dirt(5), 'stick']);
  });

  it('sends across with Shift: chest, furnace, armor and hotbar', () => {
    const { act, bag, open, chest, oven, game, ana } = world();
    const shift = (area: string, index: number) => act({ do: 'shift', area, index });
    bag()[0] = { item: 'iron_helmet', count: 1 };
    shift('bag', 0);
    expect(recordOf(game, ana).worn![0]!.item).toBe('iron_helmet');
    shift('armor', 0);
    expect(bag()[0]!.item).toBe('iron_helmet');
    bag()[1] = dirt(3);
    shift('bag', 1);
    expect(bag()[9]).toEqual(dirt(3));
    open(CHEST);
    shift('bag', 9);
    expect(chest()[0]).toEqual(dirt(3));
    open(FURNACE);
    bag()[2] = { item: 'raw_iron', count: 4 };
    shift('bag', 2);
    expect(oven()[0]).toEqual({ item: 'raw_iron', count: 4 });
  });

  it('takes only what fits into a furnace, and nothing into where things come out', () => {
    const { click, act, bag, hand, open, oven } = world();
    open(FURNACE);
    bag()[0] = { item: 'arrow', count: 5 };
    click('bag', 0);
    click('box', 0);
    click('box', 1);
    click('box', 2);
    act({ do: 'drag', button: 2, slots: [0, 1, 2].map((index) => ({ area: 'box', index })) });
    expect([hand(), oven()]).toEqual([{ item: 'arrow', count: 5 }, [null, null, null]]);
    click('bag', 7);
    oven()[2] = { item: 'iron', count: 3 };
    click('box', 2, 2);
    expect(hand()).toEqual({ item: 'iron', count: 2 });
  });

  it('wears armor put down by hand only in its own place', () => {
    const { click, bag, hand, game, ana } = world();
    bag()[0] = { item: 'iron_helmet', count: 1 };
    click('bag', 0);
    click('armor', 1);
    expect(hand()?.item).toBe('iron_helmet');
    click('armor', 0);
    expect([hand(), recordOf(game, ana).worn![0]?.item]).toEqual([undefined, 'iron_helmet']);
  });
});

describe('throwing down', () => {
  it('drops one or all with Q, or what is carried, and it isn’t picked up at once', () => {
    const { act, bag, click, lying, run, total, ana } = world();
    bag()[0] = dirt(10);
    act({ do: 'toss', slot: 0 });
    expect([bag()[0], lying().length]).toEqual([dirt(9), 1]);
    ana.pos = [...lying()[0].pos] as Vec3;
    run(1);
    expect(lying()).toHaveLength(1);
    run(2);
    ana.pos = [...(lying()[0]?.pos ?? ana.pos)] as Vec3;
    run(0.5);
    expect([lying().length, bag()[0]]).toEqual([0, dirt(10)]);
    ana.pos = [...stand];
    click('bag', 0);
    act({ do: 'outside', button: 2 });
    act({ do: 'outside', button: 0 });
    expect(total()).toEqual({ dirt: 10 });
    expect(lying().reduce((n, e) => n + (e.state.count as number), 0)).toBe(10);
  });

  it('works from a slot, one or the whole stack', () => {
    const { act, bag, total } = world();
    bag()[12] = dirt(10);
    act({ do: 'drop', area: 'bag', index: 12, all: false });
    act({ do: 'drop', area: 'bag', index: 12, all: true });
    expect([bag()[12], total()]).toEqual([null, { dirt: 10 }]);
  });
});

describe('leaving with a stack in hand', () => {
  const holding = () => {
    const w = world();
    w.bag()[0] = dirt(10);
    w.click('bag', 0);
    return w;
  };

  it('puts it back on closing the window, leaving, coming back, dying or a change of mode', () => {
    for (const go of [
      (w: ReturnType<typeof world>) => w.act({ do: 'close' }),
      (w: ReturnType<typeof world>) => w.game.left(w.ana),
      (w: ReturnType<typeof world>) => w.game.joined({ ...w.ana, gone: true }),
      (w: ReturnType<typeof world>) => w.game.damagePlayer(w.ana, 100, 'a test'),
      (w: ReturnType<typeof world>) => w.game.changeSettings({ mode: 'creative' }),
    ]) {
      const w = holding();
      go(w);
      expect([w.hand(), w.bag()[0], w.total()]).toEqual([undefined, dirt(10), { dirt: 10 }]);
    }
  });

  it('keeps it on the ground as theirs when the bag is full', () => {
    const w = holding();
    w.bag().forEach((_, i) => { w.bag()[i] = { item: 'stick', count: 64 }; });
    w.game.left(w.ana);
    expect([w.hand(), w.lying().map((e) => [e.state.item, e.state.count, e.state.owner])]).toEqual([undefined, [['dirt', 10, 'ana']]]);
  });

  it('loses nothing when the bag falls with the player', () => {
    const w = holding();
    w.game.changeSettings({ features: { survival: { keepBag: false } } });
    w.game.damagePlayer(w.ana, 100, 'a test');
    expect(w.total()).toEqual({ dirt: 10 });
  });

  it('is saved with the world meanwhile', () => {
    const w = holding();
    expect(JSON.stringify(w.game.data('survival', () => ({})))).toContain('"cursor":{"item":"dirt","count":10}');
  });
});

describe('who may', () => {
  it('nothing in creative without a chest, and nothing from nonsense', () => {
    const { act, bag, hand, total } = world('creative');
    bag()[0] = dirt(1);
    act({ do: 'click', area: 'bag', index: 0, button: 0 });
    act({ do: 'toss', slot: 0 });
    expect([hand(), total()]).toEqual([undefined, { dirt: 1 }]);
    const w = world();
    w.bag()[0] = dirt(1);
    for (const data of [null, 5, {}, { do: 'click' }, { do: 'click', area: 'box', index: 0 }, { do: 'click', area: 'bag', index: -1 },
      { do: 'click', area: '__proto__', index: 0 }, { do: 'drag', slots: 'x' }, { do: 'swap', area: 'bag', index: 0, hotbar: 40 }, { do: 'toss', slot: 'a' }]) {
      w.act(data as Record<string, unknown>);
    }
    expect([w.hand(), w.bag()[0]]).toEqual([undefined, dirt(1)]);
  });

  it('two in one chest never copy or lose a thing, whatever they press', () => {
    const w = world();
    // A creature that falls here would leave things of its own, which are not copies.
    w.game.changeSettings({ peaceful: true });
    let seed = 7;
    const pick = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    const things = ['dirt', 'dirt', 'stick', 'cobble', 'iron_helmet', 'iron_chest', 'iron_sword', 'bread'];
    for (let i = 0; i < 20; i++) {
      const item = things[pick(things.length)];
      const stack = { item, count: /iron_/.test(item) ? 1 : 1 + pick(64) };
      if (i < 8) w.bag(w.ana)[i] = stack;
      else if (i < 14) w.bag(w.ben)[i] = stack;
      else w.chest()[i] = stack;
    }
    const before = w.total();
    w.open(CHEST, w.ana);
    w.open(CHEST, w.ben);
    const sizes = { bag: 36, box: 27, armor: 4, pip: 6 };
    const slot = () => {
      const area = (['bag', 'bag', 'box', 'box', 'armor', 'pip'] as const)[pick(6)];
      return { area, index: pick(pick(2) ? Math.min(8, sizes[area]) : sizes[area]) };
    };
    for (let i = 0; i < 6000; i++) {
      const who = w.players[pick(2)];
      const button = pick(2) * 2;
      const data = [
        { do: 'click', button, ...slot() }, { do: 'click', button, ...slot() }, { do: 'click', button, ...slot() },
        { do: 'drag', button, slots: Array.from({ length: 1 + pick(9) }, slot) }, { do: 'shift', ...slot() }, { do: 'gather', ...slot() },
        { do: 'swap', hotbar: pick(9), ...slot() }, { do: 'drop', all: !pick(4), ...slot() }, { do: 'outside', button },
        { do: 'toss', slot: pick(9), all: !pick(5) }, { do: 'close' },
      ][pick(11)];
      w.act(data, who);
      if (data.do === 'close') w.open(CHEST, who);
      if (!pick(20)) w.run(1);
      if (!pick(500)) { w.game.left(who); w.game.joined(who); w.open(CHEST, who); }
      expect(w.total(), `after ${JSON.stringify(data)}`).toEqual(before);
    }
  }, 60_000);
});
