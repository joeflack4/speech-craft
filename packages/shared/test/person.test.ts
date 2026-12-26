import { describe, expect, it } from 'vitest';
import { LOOK_PARTS, PART_NAMES, STARTER, lookFor, parseClientMessage, randomLook, readLook, writeLook, type Look } from '../src';

const inLists = (look: Look) => PART_NAMES.every((part) => Number.isInteger(look[part]) && look[part] >= 0 && look[part] < LOOK_PARTS[part].length);

describe('how a player looks', () => {
  it('offers plenty of each, and every list fits in one letter', () => {
    const least = { skin: 8, hair: 8, hairColour: 10, eyes: 5, eyeColour: 5, mouth: 3, cheeks: 3, outfit: 6 } as const;
    for (const [part, n] of Object.entries(least)) expect(LOOK_PARTS[part as keyof typeof least].length).toBeGreaterThanOrEqual(n);
    for (const part of PART_NAMES) {
      expect(LOOK_PARTS[part].length).toBeLessThanOrEqual(36);
      expect(new Set(LOOK_PARTS[part].map((c) => c.name)).size).toBe(LOOK_PARTS[part].length);
    }
  });

  it('is written shortly and read back the same', () => {
    for (let i = 0; i < 200; i++) {
      const look = randomLook(Math.random);
      expect(inLists(look)).toBe(true);
      expect(writeLook(look)).toHaveLength(PART_NAMES.length);
      expect(readLook(writeLook(look))).toEqual(look);
    }
    expect(inLists(randomLook(() => 0.999999999)) && inLists(randomLook(() => 0))).toBe(true);
  });

  it('takes the starter for whatever is not known', () => {
    for (const bad of [undefined, null, 7, {}, [], '', '!!!!', 'zzzzzzzzzzzzzzzzzzzzz', '\u0000'.repeat(500)]) expect(readLook(bad)).toEqual(STARTER);
    expect(readLook('5z')).toEqual({ ...STARTER, skin: 5 });
  });

  it('reads what was saved before there was a body to choose as the even body', () => {
    const old = writeLook(STARTER).slice(0, -1);
    expect(old).toHaveLength(PART_NAMES.indexOf('body'));
    expect(readLook(old)).toEqual(STARTER);
    // Also where the rest is made up for somebody, and in somebody who has no look.
    expect(readLook(old, lookFor('p3')).body).toBe(0);
    for (let i = 0; i < 40; i++) expect(lookFor(`p${i}`).body).toBe(0);
    for (let body = 0; body < LOOK_PARTS.body.length; body++) expect(readLook(writeLook({ ...STARTER, body }))).toEqual({ ...STARTER, body });
    expect(readLook(`${old}z`).body).toBe(0);
  });

  it('may give any body to somebody who asks to be surprised', () => {
    expect(randomLook(() => 0).body).toBe(0);
    expect(randomLook(() => 0.999999999).body).toBe(LOOK_PARTS.body.length - 1);
  });

  it('is always the same for the same id, and differs between ids', () => {
    expect(lookFor('p7')).toEqual(lookFor('p7'));
    const all = Array.from({ length: 40 }, (_, i) => lookFor(`p${i}`));
    expect(all.every(inLists)).toBe(true);
    expect(new Set(all.map(writeLook)).size).toBeGreaterThan(35);
  });

  it('is checked in messages', () => {
    const look = writeLook(lookFor('p1'));
    const parse = (m: object) => parseClientMessage(JSON.stringify(m)) as any;
    expect(parse({ type: 'hello', name: 'Ada', look })).toEqual({ type: 'hello', name: 'Ada', look });
    expect(parse({ type: 'hello', name: 'Ada' })).toEqual({ type: 'hello', name: 'Ada' });
    expect(parse({ type: 'hello', name: 'Ada', look: { skin: 1 } })).toEqual({ type: 'hello', name: 'Ada' });
    expect(parse({ type: 'character', name: ' A\u0000 very long name for anybody ', look: `${look}<script>` })).toEqual({ type: 'character', name: 'A very long name for', look });
    expect(parse({ type: 'character', name: 'Ada', look: 9 })).toEqual({ type: 'character', name: 'Ada', look: writeLook(STARTER) });
    expect(parse({ type: 'character', look })).toBeNull();
  });
});
