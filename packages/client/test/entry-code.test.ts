import { describe, expect, it } from 'vitest';
import { codeFromHash } from '../src/entry-code';

describe('a join link', () => {
  it('carries the invite code after the #', () => {
    expect(codeFromHash('#code=ABCD')).toBe('ABCD');
    expect(codeFromHash('#code=ab%20cd&x=1')).toBe('ab cd');
    expect(codeFromHash('')).toBe('');
    expect(codeFromHash('#elsewhere')).toBe('');
    expect(codeFromHash(`#code=${'A'.repeat(50)}`)).toHaveLength(20);
  });
});
