import { describe, expect, it } from 'vitest';
import { defaultSettings } from '@speech-craft/shared';
import '../src/features';
import { recipeAnswer } from '../src/recipe-help';

const ask = (text: string, mode: 'survival' | 'creative' = 'survival') => recipeAnswer(text, { ...defaultSettings(), mode });

describe('how do I make it?', () => {
  it('answers from the recipe list', () => {
    expect(ask('how do I make a pickaxe?')).toMatch(/^Wooden pickaxe: you need 3 planks and 2 sticks\. Press Tab to make it\./);
    expect(ask('Pip, how do you make glass')).toBe('Glass: put sand in a furnace, with coal or wood to burn. Sand: dig sand.');
    expect(ask('what do I need to make a furnace?')).toContain('at a workbench');
    expect(ask('how do i get coal?')).toContain('Coal');
    expect(ask('how can I make a chest please', 'creative')).toMatch(/^In survival: Chest: you need 8 planks/);
    for (const said of ['how to craft bricks', 'recipe for lamps', 'how do I make a crafting table', 'how do I make a door?']) expect(ask(said), said).not.toBeNull();
  });
  it('names the pickaxe that can be made from what is held, or the wooden one', () => {
    const have = (bag: Record<string, number>) => recipeAnswer('how do I make a pickaxe?', { ...defaultSettings(), mode: 'survival' }, bag);
    expect(have({ iron: 3, stick: 2 })).toMatch(/^Iron pickaxe: you need 3 iron and 2 sticks, at a workbench\./);
    expect(have({ iron: 1 })).toMatch(/^Wooden pickaxe/);
    expect(ask('how do I make a diamond pickaxe')).toMatch(/^Diamond pickaxe/);
  });
  it('leaves everything else to the helper, and repeats nothing the player said', () => {
    for (const said of [
      'build me a house', 'how do I build a house?', 'how do I make it night', 'how do I make a unicorn', 'how do I make a block',
      'how do I make a pickaxe and then blow up the world', 'make a chest', '__proto__', 'how do I make constructor',
    ]) expect(ask(said), said).toBeNull();
  });
});
