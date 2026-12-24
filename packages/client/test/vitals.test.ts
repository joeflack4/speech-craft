import { describe, expect, it } from 'vitest';
import { freshVitals } from '@speech-craft/shared';
import { icons, vitalsMatter } from '../src/vitals';

describe('hearts', () => {
  it('fill in halves, and never look empty while something is left', () => {
    expect(icons(20, 20)).toEqual(Array(10).fill(1));
    expect(icons(5, 20).slice(0, 4)).toEqual([1, 1, 0.5, 0]);
    expect(icons(0.2, 20)[0]).toBe(0.5);
    expect(icons(0, 20)).toEqual(Array(10).fill(0));
  });
  it('only show when they matter', () => {
    const v = freshVitals();
    expect(vitalsMatter('creative', v, Infinity)).toBe(false);
    expect(vitalsMatter('survival', v, Infinity)).toBe(true);
    expect(vitalsMatter('creative', { ...v, hp: 12 }, Infinity)).toBe(true);
    expect(vitalsMatter('creative', v, 1)).toBe(true);
  });
});
