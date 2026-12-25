/** Which sound each thing that happens asks for: the sounds feature is fed what the server would send. */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { B, CREATURES, type ServerMessage, type Stack } from '@speech-craft/shared';
import { features, type ClientFeature, type ClientGame } from '../src/hooks';
import { asked } from '../src/sounds';

let feature: ClientFeature;
const entities = new Map<string, any>();
const world = new Map<string, number>();
const game = {
  me: { id: 'p1', vitals: { hunger: 20, dead: false } },
  player: { pos: [0, 40, 0], eye: [0, 41.6, 0], yaw: 0 },
  entities,
  world: { getBlock: (x: number, y: number, z: number) => world.get(`${x},${y},${z}`) ?? B.air },
  settings: { mode: 'survival', mods: {}, features: {} },
  panelOpen: false, menuOpen: false, selectedSlot: 0,
} as unknown as ClientGame;

beforeAll(async () => {
  vi.stubGlobal('addEventListener', () => {});
  vi.stubGlobal('window', {});
  await import('../src/features/sounds');
  feature = features.find((f) => f.id === 'sounds')!;
});
beforeEach(() => { feature.entered!(game); entities.clear(); world.clear(); asked.length = 0; });

const heard = () => asked.splice(0).map((a) => a.name);
const send = (msg: any) => { feature.message!(game, msg as ServerMessage); return heard(); };
const tell = (name: string, data: unknown) => send({ type: 'feature', name, data });
const put = (id: string, kind: string, state: Record<string, unknown> = {}, pos = [2, 40, 0]) => entities.set(id, { id, kind, pos, state });
const swing = (entity: unknown) => { feature.mouse!(game, 0, true, { entity: entity as never, block: null }); return heard(); };
const damage = (id: string, amount: number, hp = 5) => send({ type: 'entity_damage', id, amount, hp });

describe('fighting', () => {
  it('has a swing for a miss, and a hit that is heavier the harder it lands', () => {
    put('e1', 'mossling');
    expect(swing(null)).toEqual(['swing']);
    expect(damage('e1', 1)).toEqual(['hit_light', 'mossling_hurt']);
    expect(damage('e1', 4)).toEqual(['hit', 'mossling_hurt']);
    expect(damage('e1', 8)).toEqual(['hit_heavy', 'mossling_hurt']);
  });

  it('has a bow shot, its hit and its landing', () => {
    put('e1', 'mossling');
    expect(send({ type: 'entity_spawn', entities: [{ id: 'e2', kind: 'arrow', pos: [0, 41, 0], state: {} }] })).toEqual(['bow_shot']);
    put('e2', 'arrow', {}, [1, 41, 0]);
    expect(damage('e1', 8)).toEqual(['arrow_hit', 'mossling_hurt']);
    expect(send({ type: 'entity_update', changes: [{ id: 'e2', state: { stuck: true } }] })).toEqual(['arrow_land']);
  });

  it('has your own being hurt, running out of hearts and coming back', () => {
    expect(send({ type: 'player_damage', id: 'p1', amount: 3, cause: 'x' })).toEqual(['hurt']);
    expect(send({ type: 'player_damage', id: 'p2', amount: 3, cause: 'x' })).toEqual([]);
    expect(send({ type: 'player_death', id: 'p1' })).toEqual(['fainted']);
    expect(send({ type: 'player_respawn', id: 'p1' })).toEqual(['revive']);
  });

  it('has every creature\'s warning, attack, being hurt and being beaten', () => {
    for (const { kind } of CREATURES) {
      put('e1', kind);
      expect(send({ type: 'entity_update', changes: [{ id: 'e1', state: { act: 'wind' } }] })).toEqual([`${kind}_warn`]);
      put('e1', kind, { act: 'wind' });
      expect(send({ type: 'entity_update', changes: [{ id: 'e1', state: { act: 'strike' } }] })).toEqual([`${kind}_attack`]);
      expect(damage('e1', 2)).toEqual([`${kind}_hurt`]);
      expect(send({ type: 'entity_remove', ids: ['e1'], died: true })).toEqual([`${kind}_gone`]);
      expect(send({ type: 'entity_remove', ids: ['e1'], died: false })).toEqual([]);
    }
  });
});

describe('buildings in a raid', () => {
  const crack = (stage: number, block: number) => tell('raid:crack', { at: [3, 40, 0], stage, block });
  it('cracks with each blow and breaks by kind', () => {
    expect(tell('raid:crack', { at: [3, 40, 0], stage: 0.3, block: B.planks })).toEqual(['raid_crack']);
    expect(crack(0.6, B.planks)).toEqual(['raid_crack']);
    expect(crack(1, B.planks)).toEqual(['raid_break', 'break_wood']);
    expect(crack(1, B.stone)).toEqual(['raid_break', 'break_stone']);
    expect(crack(1, B.glass)).toEqual(['raid_break', 'break_glass']);
    expect(crack(1, B.door)).toEqual(['door_break']);
    expect(crack(1, B.gate)).toEqual(['door_break']);
    expect(crack(1, B.fence)).toEqual(['fence_break']);
    expect(crack(0, B.planks)).toEqual([]);
  });
  it('has the start, the end and the repair', () => {
    expect(send({ type: 'world_event', name: 'raid', active: true, elapsed: 0, payload: {} })).toEqual(['raid_start']);
    expect(tell('raid:result', { outcome: 'won' })).toEqual(['raid_won']);
    expect(tell('raid:result', { outcome: 'time' })).toEqual(['raid_over']);
    expect(tell('raid:hint', 'Put back 3 blocks.')).toEqual(['raid_repair']);
  });
});

describe('your bag', () => {
  const bag = (...slots: (Stack | null)[]) => tell('survival:bag', { slots, seen: [] });
  it('sounds for picking up, eating, crafting and a tool wearing out', () => {
    expect(bag({ item: 'apple', count: 2 })).toEqual([]);
    expect(bag({ item: 'apple', count: 3 })).toEqual(['pickup']);
    expect(bag({ item: 'apple', count: 2 })).toEqual(['eat']);
    Object.assign(game, { panelOpen: true });
    expect(bag({ item: 'apple', count: 2 }, { item: 'log', count: 1 })).toEqual(['pickup']);
    expect(bag({ item: 'apple', count: 2 }, { item: 'planks', count: 4 })).toEqual(['craft']);
    Object.assign(game, { panelOpen: false });
    // A wooden pickaxe has 60 uses.
    bag({ item: 'wooden_pickaxe', count: 1, used: 53 });
    expect(bag({ item: 'wooden_pickaxe', count: 1, used: 54 })).toEqual(['tool_worn']);
    bag({ item: 'wooden_pickaxe', count: 1, used: 59 });
    expect(bag(null)).toEqual(['tool_broke']);
  });
});

describe('blocks and Pip', () => {
  it('tells placing, breaking and doors apart, and keeps quiet when the server repeats your own edit', () => {
    feature.editing!(game, [1, 40, 0, B.planks]);
    expect(heard()).toEqual(['place_wood']);
    world.set('1,40,0', B.planks);
    expect(send({ type: 'edits', source: 'player', edits: [[1, 40, 0, B.planks]] })).toEqual([]);
    expect(send({ type: 'edits', source: 'player', edits: [[2, 40, 0, B.stone]] })).toEqual(['place_stone']);
    world.set('2,40,0', B.door);
    expect(send({ type: 'edits', source: 'player', edits: [[2, 40, 0, B.door + 8]] })).toEqual(['door_open']);
    expect(send({ type: 'edits', source: 'agent', edits: [[5, 40, 0, B.stone]] })).toEqual(['pip_build']);
  });
  it('chirps for Pip', () => {
    const pip = (stage: string, emote?: string) => send({ type: 'agent_event', requesterId: 'p1', stage, emote, results: [] });
    expect([...pip('thinking'), ...pip('result', 'happy'), ...pip('result', 'sorry'), ...pip('result', 'neutral')]).toEqual(['pip_think', 'pip_happy', 'pip_sad']);
  });
});
