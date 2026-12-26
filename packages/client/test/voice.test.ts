import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The browser's parts, pretended: a speech service that hears `words`, and a microphone as loud as `loud`. */
const world = { words: '', loud: 0.5, state: 'granted', refuse: '', started: [] as unknown[], opened: [] as unknown[], closed: 0 };
class Recognition {
  onresult?: (e: unknown) => void;
  onend?: () => void;
  start(track?: unknown) { world.started.push(track); }
  stop() {
    if (world.words) this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: world.words }], { isFinal: true })] });
    this.onend?.();
  }
}
class FakeContext {
  createAnalyser() { return { fftSize: 0, getFloatTimeDomainData: (a: Float32Array) => a.fill(world.loud) }; }
  createMediaStreamSource() { return { connect() {} }; }
  close() { return Promise.resolve(); }
}
const track = { label: 'Desk microphone', stop: () => { world.closed++; } };
vi.stubGlobal('window', { SpeechRecognition: Recognition });
vi.stubGlobal('AudioContext', FakeContext);
vi.stubGlobal('navigator', {
  userAgent: 'Chrome', language: 'en-US', permissions: { query: async () => ({ state: world.state }) },
  mediaDevices: { getUserMedia: async (want: { audio: unknown }) => {
    world.opened.push(want.audio);
    if (world.refuse) throw Object.assign(new Error('no'), { name: world.refuse });
    if (typeof want.audio === 'object' && JSON.stringify(want.audio).includes('gone')) throw Object.assign(new Error('no'), { name: 'OverconstrainedError' });
    return { getAudioTracks: () => [track], getTracks: () => [track] };
  } },
});
vi.mock('../src/say', () => ({ micOpen() {} }));
const { VoiceInput } = await import('../src/voice');

const settle = () => vi.advanceTimersByTimeAsync(200);
function make(device = '') {
  const got = { final: [] as string[], problem: [] as string[], listening: [] as boolean[], asked: 0 };
  const voice = new VoiceInput({ listening: (on) => got.listening.push(on), interim() {}, final: (t) => got.final.push(t), problem: (m) => got.problem.push(m), asking: () => { got.asked++; } }, () => 'browser', () => device);
  return { voice, got };
}

describe('talking through the browser', () => {
  beforeEach(() => { vi.useFakeTimers(); Object.assign(world, { words: '', loud: 0.5, state: 'granted', refuse: '', started: [], opened: [], closed: 0 }); });
  afterEach(() => vi.useRealTimers());

  it('hands the speech service the microphone it opened, and closes it after', async () => {
    world.words = 'build a house';
    const { voice, got } = make('desk');
    voice.start();
    await settle();
    voice.stop();
    expect(got).toMatchObject({ final: ['build a house'], problem: [], listening: [true, false] });
    expect(world.started).toEqual([track]);
    expect(world.opened).toEqual([{ deviceId: { exact: 'desk' } }]);
    expect(world.closed).toBe(1);
  });

  it('never ends without a word: it says when the microphone is silent, and when nothing was understood', async () => {
    for (const [loud, says] of [[0, /heard nothing from "Desk microphone"/], [0.5, /didn't catch the words/]] as const) {
      world.loud = loud;
      const { voice, got } = make();
      voice.start();
      await settle();
      voice.stop();
      expect(got.final).toEqual([]);
      expect(got.problem).toHaveLength(1);
      expect(got.problem[0]).toMatch(says);
    }
  });

  it('frees the mouse when the browser asks, and says when it is ready if the key was let go meanwhile', async () => {
    world.state = 'prompt';
    const { voice, got } = make();
    voice.start();
    voice.stop();
    await settle();
    expect(got).toMatchObject({ asked: 1, listening: [true, false], problem: ['The microphone is on now. Hold V (or Talk) and speak.'] });
    expect(world.closed).toBe(1);
  });

  it('says how to allow a blocked microphone, and can be used again', async () => {
    world.refuse = 'NotAllowedError';
    const { voice, got } = make();
    voice.start();
    await settle();
    expect(got.problem[0]).toMatch(/left of the web address/);
    expect(got.listening).toEqual([true, false]);
    world.refuse = '';
    world.words = 'hello';
    voice.start();
    await settle();
    voice.stop();
    expect(got.final).toEqual(['hello']);
  });

  it('takes the usual microphone when the picked one is gone', async () => {
    world.words = 'hello';
    const { voice, got } = make('gone');
    voice.start();
    await settle();
    voice.stop();
    expect(got.final).toEqual(['hello']);
    expect(world.opened).toHaveLength(2);
  });
});
