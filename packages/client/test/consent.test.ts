import { describe, expect, it } from 'vitest';
import { onlineHelper, pickVoice, readAgreed, type VoiceState } from '../src/consent';

describe('what a grown-up agreed to', () => {
  it('asks once, and again when somebody new gets the words', () => {
    expect(onlineHelper({}, [])).toBe('no');
    expect(onlineHelper({}, ['A'])).toBe('ask');
    expect(onlineHelper({ helper: { yes: true, to: 'A' } }, ['A'])).toBe('yes');
    expect(onlineHelper({ helper: { yes: true, to: 'A' } }, ['A', 'B'])).toBe('ask');
    expect(onlineHelper({ helper: { yes: false, to: 'A' } }, ['A', 'B'])).toBe('no');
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
