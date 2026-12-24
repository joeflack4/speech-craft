import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { B, GENERATOR } from '@speech-craft/shared';
import { GameState } from '../src/state';
import { Worlds } from '../src/worlds';

const folder = () => mkdtempSync(join(tmpdir(), 'sc-gen-'));
const saved = (dir: string) => JSON.parse(readFileSync(join(dir, 'world.json'), 'utf8'));

describe('the generator a world was made with', () => {
  it('is the newest for new worlds, and is saved with them', () => {
    const dir = folder();
    const worlds = new Worlds(dir, 1337);
    // The first world, before anything has been saved.
    expect(worlds.open('main').gen).toBe(GENERATOR);
    const made = worlds.create('Cavey', 7);
    expect(saved(join(dir, 'worlds', made.id)).generator).toBe(GENERATOR);
    expect(worlds.open(made.id).gen).toBe(GENERATOR);
  });

  it('stays 1 for a world saved before there were versions', () => {
    const dir = folder();
    writeFileSync(join(dir, 'world.json'), JSON.stringify({ version: 1, seed: 1337, edits: [[0, 40, 0, B.brick]] }));
    const old = new Worlds(dir, 1337).open('main');
    expect(old.gen).toBe(1);
    expect(old.get(0, 40, 0)).toBe(B.brick);
    old.save(dir);
    expect(saved(dir).generator).toBe(1);
    expect(GameState.load(dir, 1337).gen).toBe(1);
  });
});
