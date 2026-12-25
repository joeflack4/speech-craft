import { describe, expect, it } from 'vitest';
import { LOOK_PARTS, PART_NAMES, STARTER, readLook, writeLook } from '@speech-craft/shared';
import { Characters, MOST_CHARACTERS } from '../src/characters';

const KEY = 'speech-craft-characters';
const store = (first?: string) => {
  let text = first ?? null;
  return { getItem: (key: string) => (key === KEY ? text : null), setItem: (_key: string, value: string) => { text = value; }, get text() { return text; } };
};
const good = (c: Characters) => c.list.length > 0 && !!c.current && c.list.every(({ name, look }) => name && PART_NAMES.every((p) => look[p] < LOOK_PARTS[p].length));

describe('saved characters', () => {
  it('begin with one, called what an older version saved', () => {
    const kept = store();
    expect(new Characters(kept, ' Ada ').list.map((c) => c.name)).toEqual(['Ada']);
    // Only the first time.
    expect(new Characters(kept, 'Somebody else').current.name).toBe('Ada');
    // Without a name the server said Builder, so the bag is under that.
    expect(new Characters(store()).current.name).toBe('Builder');
  });

  it('are at most five, and the one picked last is remembered', () => {
    const kept = store();
    const c = new Characters(kept, 'Ada');
    for (let i = 2; i <= MOST_CHARACTERS; i++) expect(c.add(`N${i}`, STARTER)).toBe(true);
    expect(c.full).toBe(true);
    expect(c.add('One too many', STARTER)).toBe(false);
    c.pick(2);
    const again = new Characters(kept);
    expect(again.list).toHaveLength(MOST_CHARACTERS);
    expect(again.current.name).toBe('N3');
  });

  it('can be edited and deleted, but the last one stays', () => {
    const c = new Characters(store(), 'Ada');
    let told = 0;
    c.changed = () => { told++; };
    c.add('Ben', STARTER);
    c.edit(1, 'Bea', { ...STARTER, hair: 4 });
    expect(c.current).toEqual({ name: 'Bea', look: { ...STARTER, hair: 4 } });
    c.pick(0);
    expect(c.remove(0)).toBe(true);
    expect(c.current.name).toBe('Bea');
    expect(c.remove(0)).toBe(false);
    expect(told).toBe(4);
  });

  it('never share a name, as their bags would be one', () => {
    const c = new Characters(store(), 'Ada');
    c.add('ada', STARTER);
    expect(c.current.name).toBe('ada 2');
    c.edit(1, 'ADA 2', STARTER);
    expect(c.current.name).toBe('ADA 2');
    c.add('A name of twenty let', STARTER);
    c.add('A name of twenty let', STARTER);
    expect(c.current.name).toBe('A name of twenty l 2');
    c.edit(3, '   ', STARTER);
    expect(c.current.name).toBe('Builder');
  });

  it('open whatever has happened to what was saved', () => {
    const look = writeLook(STARTER);
    for (const text of ['', '{', 'null', '7', '[]', '{}', '{"list":7}', '{"list":[]}', '{"list":[null,3,"x"]}', '{"picked":9,"list":[{}]}', '{"picked":-1,"list":[{"name":5,"look":[]}]}', `{"picked":"1","list":[{"name":"A","look":"${look}"},{"name":"\\u0000","look":"~"}]}`]) {
      expect(good(new Characters(store(text), 'Ada')), text).toBe(true);
    }
    const many = JSON.stringify({ picked: 7, list: Array.from({ length: 9 }, () => ({ name: 'Ada', look: 'zz' })) });
    const c = new Characters(store(many));
    expect(c.list.map((x) => x.name)).toEqual(['Ada', 'Ada 2', 'Ada 3', 'Ada 4', 'Ada 5']);
    expect(c.look).toEqual(readLook('zz'));
    const broken = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('full'); } };
    expect(good(new Characters(broken, 'Ada'))).toBe(true);
  });
});
