import { beforeEach, describe, expect, it } from 'vitest';
import { capture, LookFilter, resetCapture, type CaptureMode } from '../src/pointer';

const settle = () => new Promise((r) => setTimeout(r, 0));
const named = (name: string) => Object.assign(new Error(name), { name });

/** A canvas that answers each capture request with the next entry of `answers`. */
function fakeCanvas(answers: Array<'ok' | 'none' | 'throw' | Error>) {
  const asked: Array<boolean | undefined> = [];
  return {
    asked,
    requestPointerLock(options?: { unadjustedMovement?: boolean }) {
      asked.push(options?.unadjustedMovement);
      const answer = answers.shift() ?? 'ok';
      if (answer === 'throw') throw new TypeError('no options here');
      if (answer === 'none') return undefined;
      return answer === 'ok' ? Promise.resolve() : Promise.reject(answer);
    },
  };
}

async function modes(canvas: ReturnType<typeof fakeCanvas>): Promise<CaptureMode[]> {
  const seen: CaptureMode[] = [];
  capture(canvas, (mode) => seen.push(mode));
  await settle();
  return seen;
}

describe('capturing the mouse', () => {
  beforeEach(resetCapture);

  it('asks for raw movement first', async () => {
    const canvas = fakeCanvas(['ok']);
    expect(await modes(canvas)).toEqual(['raw']);
    expect(canvas.asked).toEqual([true]);
  });

  it('falls back to plain where raw is not offered, and does not ask for raw again', async () => {
    const canvas = fakeCanvas([named('NotSupportedError'), 'ok', 'ok']);
    expect(await modes(canvas)).toEqual(['plain']);
    expect(canvas.asked).toEqual([true, undefined]);
    expect(await modes(canvas)).toEqual(['plain']);
    expect(canvas.asked).toEqual([true, undefined, undefined]);
  });

  it('does not try again when the browser refuses for another reason', async () => {
    const canvas = fakeCanvas([named('NotAllowedError')]);
    expect(await modes(canvas)).toEqual([]);
    expect(canvas.asked).toEqual([true]);
  });

  it('counts an old browser that returns nothing as plain', async () => {
    expect(await modes(fakeCanvas(['none']))).toEqual(['plain']);
  });

  it('falls back when the option itself throws', async () => {
    const canvas = fakeCanvas(['throw', 'ok']);
    expect(await modes(canvas)).toEqual(['plain']);
  });
});

describe('filtering movement', () => {
  it('passes raw movement through, however large', () => {
    const look = new LookFilter();
    look.start('raw');
    expect(look.take(900, -700, 1000, 800)).toEqual([900, -700]);
    expect(look.take(3, 4, 1000, 800)).toEqual([3, 4]);
  });

  it('drops the first plain movement, which is the cursor going to the middle', () => {
    const look = new LookFilter();
    look.start('plain');
    expect(look.take(-959, 321, 1920, 1080)).toEqual([0, 0]);
    expect(look.take(5, 6, 1920, 1080)).toEqual([5, 6]);
  });

  it('drops plain jumps too large to be the hand', () => {
    const look = new LookFilter();
    look.start('plain');
    look.take(0, 0, 1920, 1080);
    expect(look.take(-599, 0, 1920, 1080)).toEqual([0, 0]);
    expect(look.take(40, -1197, 1264, 761)).toEqual([0, 0]);
    expect(look.take(120, 80, 1920, 1080)).toEqual([120, 80]);
  });

  it('ignores movement that is not a number', () => {
    const look = new LookFilter();
    look.start('raw');
    expect(look.take(Number.NaN, 1, 100, 100)).toEqual([0, 0]);
  });
});
