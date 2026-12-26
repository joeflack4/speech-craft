/** The creative list of blocks: its groups, and what a search finds. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { allItems } from '@speech-craft/shared';
import { OTHER, Pause, blockGroups, matches } from '../src/block-groups';

const groups = blockGroups(allItems());
const inGroup = (title: string) => groups.find((g) => g.title === title)?.items.map((i) => i.name) ?? [];

describe('the groups', () => {
  it('hold every block once', () => {
    const listed = groups.flatMap((g) => g.items.map((i) => i.id));
    expect(listed.sort()).toEqual(allItems().filter((i) => i.block !== undefined).map((i) => i.id).sort());
  });
  it('have a place for each: sort a new block in block-groups.ts', () => expect(inGroup(OTHER)).toEqual([]));
  it('are what a player would look under', () => {
    expect(inGroup('Wood and leaves')).toEqual(expect.arrayContaining(['Wood Log', 'Planks', 'Pine Needles']));
    expect(inGroup('Building')).toEqual(expect.arrayContaining(['Glass', 'Door', 'Stone Stairs']));
    expect(inGroup('Furniture')).toEqual(expect.arrayContaining(['Red Bed', 'Chair']));
    expect(inGroup('Lights')).toEqual(expect.arrayContaining(['Torch', 'Glow Lamp', 'Reading Lamp']));
    expect(inGroup('Ground and water')).toContain('Bucket of water');
    expect(inGroup('Defense plants')).toHaveLength(6);
  });
});

describe('the search', () => {
  const find = (typed: string) => groups.flatMap((g) => g.items).filter((i) => matches(i.name, typed)).map((i) => i.name);
  it('finds part of a name, whatever its capitals and spaces', () => {
    expect(find('  STAIRS ')).toEqual(['Wood Stairs', 'Stone Stairs']);
    expect(find('stairs wo')).toEqual(['Wood Stairs']);
    expect(find('zebra')).toEqual([]);
    expect(find('')).toHaveLength(groups.flatMap((g) => g.items).length);
  });
});

describe('when it searches', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  it('waits for half a second without typing, and not at all for Enter', () => {
    const search = vi.fn();
    const pause = new Pause(search);
    pause.typed();
    vi.advanceTimersByTime(400);
    pause.typed();
    vi.advanceTimersByTime(499);
    expect(search).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(search).toHaveBeenCalledTimes(1);
    pause.typed();
    pause.now();
    expect(search).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(1000);
    expect(search).toHaveBeenCalledTimes(2);
  });
});
