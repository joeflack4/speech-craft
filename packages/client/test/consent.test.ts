import { describe, expect, it } from 'vitest';
import { onlineHelper, owed, pickVoice, readAgreed, SumGate, type VoiceState } from '../src/consent';

describe('what a grown-up agreed to', () => {
  it('asks once, and again when somebody new gets the words', () => {
    expect(onlineHelper({}, [])).toBe('no');
    expect(onlineHelper({}, ['A'])).toBe('ask');
    expect(onlineHelper({ helper: { yes: true, to: 'A' } }, ['A'])).toBe('yes');
    expect(onlineHelper({ helper: { yes: true, to: 'A' } }, ['A', 'B'])).toBe('ask');
    expect(onlineHelper({ helper: { yes: false, to: 'A' } }, ['A', 'B'])).toBe('no');
  });
  it('tells the server what it has not heard, and a no above all', () => {
    const [yes, no] = [{ yes: true, to: 'A' }, { yes: false, to: 'A' }];
    expect([owed(undefined, yes), owed(yes), owed(yes, { yes: true, to: 'B' }), owed(no, yes)]).toEqual([false, true, true, true]);
    // A yes in an older page doesn't undo a no given since.
    expect([owed(yes, yes), owed(no, no), owed(yes, no)]).toEqual([false, false, false]);
  });
  it('takes a broken note for no answer', () => {
    for (const raw of [null, '{', 'null', '{"helper":"yes","speech":1}']) expect(readAgreed(raw)).toEqual({});
  });
  it('listens on this computer first, and never through the browser without a yes', () => {
    const pick = (more: Partial<VoiceState>) => pickVoice({ mode: 'auto', on: true, local: true, browser: true, agreed: {}, ...more });
    expect(pick({})).toBe('local');
    expect(pick({ on: false })).toBe('off');
    expect(pick({ local: false })).toBe('ask');
    expect(pick({ mode: 'browser' })).toBe('ask');
    expect(pick({ local: false, agreed: { speech: true } })).toBe('browser');
    expect(pick({ local: false, agreed: { speech: false } })).toBe('none');
    expect(pick({ mode: 'browser', agreed: { speech: false } })).toBe('local');
    expect(pick({ mode: 'local', local: false, agreed: { speech: true } })).toBe('none');
    expect(pick({ local: false, browser: false })).toBe('none');
  });
});

describe('the sum', () => {
  it('waits longer after each wrong answer, up to half a minute, until a right one', () => {
    const gate = new SumGate();
    let now = 1000;
    const waits = [1, 2, 3, 4, 5].map(() => { gate.wrong(now); const left = gate.left(now); now += left; return left; });
    expect(waits).toEqual([2000, 5000, 10000, 30000, 30000]);
    expect(gate.left(now)).toBe(0);
    gate.right();
    gate.wrong(now);
    expect([gate.left(now), gate.left(now + 1500), gate.left(now + 3000)]).toEqual([2000, 500, 0]);
  });
});
