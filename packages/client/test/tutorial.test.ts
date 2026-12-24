import { describe, expect, it } from 'vitest';
import { CATALOGUE } from '@speech-craft/shared';
import { PARTS, STEPS, TOTAL, freshTutorial, partOf, readTutorial, type Look } from '../src/tutorial-steps';

const still: Look = { pos: [0, 30, 0], yaw: 3, onGround: true, flying: false, heldBlock: 1, survival: false, logs: 0, planks: 0, bagOpen: false };
const step = (id: string) => STEPS.find((s) => s.id === id)!;

describe('tutorial', () => {
  it('has tasks that can each be finished, and not by standing still', () => {
    expect(new Set(STEPS.map((s) => s.id)).size).toBe(TOTAL);
    for (const s of STEPS) {
      expect(!!s.see !== !!s.hear, s.id).toBe(true);
      if (s.id !== 'creative') expect(s.see?.(still, still) ?? false, s.id).toBe(false);
    }
  });

  it('notices what the player does', () => {
    const see = (id: string, change: Partial<Look>) => step(id).see!({ ...still, ...change }, still);
    expect(see('look', { yaw: -2.5 })).toBe(false); // 3 and -2.5 are close together, the short way round
    expect(see('look', { yaw: 2 })).toBe(true);
    expect(see('walk', { pos: [5, 30, 5] })).toBe(true);
    expect(see('jump', { pos: [0, 31, 0], onGround: false })).toBe(true);
    expect(see('jump', { pos: [0, 31, 0] })).toBe(false); // walked up a step
    expect(see('pick', { heldBlock: 3 })).toBe(true);
    expect(see('fly', { flying: true })).toBe(true);
    expect(see('survival', { survival: true })).toBe(true);
    expect(step('break').hear!({ edit: [1, 2, 3, 0] })).toBe(true);
    expect(step('place').hear!({ edit: [1, 2, 3, 0] })).toBe(false);
    expect(step('place').hear!({ edit: [1, 2, 3, 4] })).toBe(true);
    expect(step('house').hear!({ pip: [{ action: 'build_structure', ok: false, message: '' }] })).toBe(false);
    expect(step('house').hear!({ pip: [{ action: 'build_structure', ok: true, message: '' }] })).toBe(true);
  });

  it('only waits for things Pip can do', () => {
    for (const id of ['house', 'bigger', 'move', 'pond', 'night', 'undo']) {
      expect(CATALOGUE.some((a) => step(id).hear!({ pip: [{ action: a.id, ok: true, message: '' }] })), id).toBe(true);
    }
  });

  it('asks whether to go on at the start of each later part', () => {
    const starts = STEPS.flatMap((_, i) => (partOf(i).starts ? [i] : []));
    expect(starts).toEqual([PARTS[0].steps.length, PARTS[0].steps.length + PARTS[1].steps.length]);
    expect(partOf(0)).toMatchObject({ index: 0, starts: false });
    expect(partOf(TOTAL).starts).toBe(false);
  });

  it('survives a damaged save', () => {
    for (const bad of [null, '', '{', '4', '{"at":"x"}', '{"at":-3,"running":1}']) expect(readTutorial(bad)).toEqual(freshTutorial());
    expect(readTutorial('{"at":999}').at).toBe(TOTAL - 1);
  });
});
