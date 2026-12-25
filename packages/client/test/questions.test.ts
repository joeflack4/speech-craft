import { describe, expect, it } from 'vitest';
import { answerKey, ask, withdraw } from '../src/questions';

function question(id: string, keys: string, heard: string[]) {
  const shown = { waiting: false };
  const q = {
    id, card: { classList: { toggle: (_: string, on: boolean) => { shown.waiting = on; } } },
    key: (code: string) => { if (!keys.includes(code)) return false; heard.push(`${id}:${code}`); return true; },
  };
  return { q, shown };
}

describe('one question at a time', () => {
  it('lets Y answer the newest, and then the one that waited', () => {
    const heard: string[] = [];
    const bed = question('bed', 'Y', heard);
    const build = question('build', 'YNG', heard);
    ask(bed.q);
    ask(build.q);
    ask(bed.q);
    expect([bed.shown.waiting, build.shown.waiting]).toEqual([true, false]);
    expect(answerKey('Y')).toBe(true);
    withdraw('build');
    expect(bed.shown.waiting).toBe(false);
    answerKey('Y');
    withdraw('bed');
    expect(answerKey('Y')).toBe(false);
    expect(heard).toEqual(['build:Y', 'bed:Y']);
  });
});
