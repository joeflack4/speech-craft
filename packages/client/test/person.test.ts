import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ARMOR_MATERIALS, ARMOR_SLOTS, LOOK_PARTS, PART_NAMES, STARTER, type Look } from '@speech-craft/shared';
import { BRIM, HEAD, HEAD_SIZE, PRESSED, makeShape, type Shape } from '../src/person-shape';
import { Person, shapesKept } from '../src/person';

const set = (material: string) => ARMOR_SLOTS.map((slot) => `${material}_${slot}`);
const size = (s: Shape) => new THREE.Box3().setFromArray(s.pos);
/** How far the hair stands out above the brim, where 1 is the skin of the head and hats begin outside `PRESSED`. */
const hairOut = (look: Look, worn: string[]): number => {
  const corners = (s: Shape) => Array.from({ length: s.count }, (_, i) => s.pos.slice(i * 3, i * 3 + 3));
  const bare = new Set(corners(makeShape({ ...look, hair: 14 }, worn).shape).map(String));
  let far = 0;
  for (const p of corners(makeShape(look, worn).shape)) {
    const up = p[1] - HEAD;
    if (up >= BRIM && !bare.has(String(p))) far = Math.max(far, Math.hypot(p[0] / HEAD_SIZE[0], up / HEAD_SIZE[1], p[2] / HEAD_SIZE[2]));
  }
  return far;
};

describe('the shape of a person', () => {
  it('is whole for every choice there is: about as tall as before, no wider than a doorway, and not too much to draw', () => {
    for (const part of PART_NAMES) {
      LOOK_PARTS[part].forEach((choice, i) => {
        const { shape } = makeShape({ ...STARTER, [part]: i });
        expect(shape.pos.every(Number.isFinite) && shape.normal.every(Number.isFinite) && shape.colour.every(Number.isFinite), `${part} ${choice.name}`).toBe(true);
        const box = size(shape);
        expect(box.min.y, choice.name).toBeGreaterThan(-0.01);
        expect(box.max.y, choice.name).toBeGreaterThan(1.6);
        expect(box.max.y, choice.name).toBeLessThan(2.0);
        expect(box.max.x - box.min.x, choice.name).toBeLessThan(1.4);
        expect(shape.index.length / 3, choice.name).toBeLessThan(26_000);
      });
    }
  });

  it('has a head of 40 to 50 parts in a hundred', () => {
    const { shape } = makeShape({ ...STARTER, hair: 14 });
    const head = new THREE.Box3();
    for (let i = 0; i < shape.count; i++) if (shape.bone[i] === 1) head.expandByPoint(new THREE.Vector3().fromArray(shape.pos, i * 3));
    const share = (head.max.y - head.min.y) / size(shape).max.y;
    expect(share).toBeGreaterThan(0.4);
    expect(share).toBeLessThan(0.5);
  });

  it('keeps all hair under every helmet and hat that covers it', () => {
    // Uncovered, it does stand out.
    expect(hairOut({ ...STARTER, hair: 10 }, [])).toBeGreaterThan(1.3);
    LOOK_PARTS.hair.forEach(({ name }, hair) => {
      for (const { id } of ARMOR_MATERIALS) expect(hairOut({ ...STARTER, hair }, [`${id}_helmet`]), `${name} under ${id}`).toBeLessThan(PRESSED + 0.001);
      for (const hat of [1, 2, 3, 4]) expect(hairOut({ ...STARTER, hair, hat }, []), `${name} under ${LOOK_PARTS.hat[hat].name}`).toBeLessThan(PRESSED + 0.001);
    });
  });

  it('wears each piece of each armor over any outfit', () => {
    LOOK_PARTS.outfit.forEach(({ name }, outfit) => {
      const plain = makeShape({ ...STARTER, outfit });
      for (const { id } of ARMOR_MATERIALS) {
        const { shape, glow } = makeShape({ ...STARTER, outfit }, set(id));
        expect(shape.count, name).toBeGreaterThan(plain.shape.count);
        // Only lanternstone shines by itself.
        expect(glow.count > 0).toBe(id === 'lanternstone');
      }
    });
    expect(makeShape(STARTER, ['', 'dirt', 'nothing']).shape.count).toBe(makeShape(STARTER).shape.count);
  });
});

describe('a body', () => {
  /** How far out the trunk comes between two heights. */
  const trunk = (s: Shape, low: number, top: number): number => Math.max(...Array.from({ length: s.count }, (_, i) => (s.bone[i] === 0 && s.pos[i * 3 + 1] >= low && s.pos[i * 3 + 1] <= top ? Math.abs(s.pos[i * 3]) : 0)));
  const [even, broad, round] = [0, 1, 2].map((body) => makeShape({ ...STARTER, outfit: 0, body }).shape);

  it('differs a little in width at the shoulders and hips', () => {
    const shoulders = (s: Shape) => trunk(s, 0.8, 0.88);
    const hips = (s: Shape) => trunk(s, 0.4, 0.5);
    expect(shoulders(broad) / shoulders(even)).toBeGreaterThan(1.05);
    expect(shoulders(round) / shoulders(even)).toBeLessThan(0.95);
    expect(hips(round) / hips(even)).toBeGreaterThan(1.05);
    expect(hips(broad) / hips(even)).toBeLessThan(0.97);
    for (const s of [broad, round]) expect(Math.abs(size(s).max.x - size(even).max.x)).toBeLessThan(0.04);
  });

  it('is the same in height, head and everything that is drawn', () => {
    for (const s of [broad, round]) {
      expect(s.count).toBe(even.count);
      s.pos.forEach((n, i) => { if (i % 3 || s.bone[Math.floor(i / 3)] === 1) expect(n).toBe(even.pos[i]); });
    }
  });

  it('wears every outfit and armor', () => {
    for (const body of [1, 2]) {
      LOOK_PARTS.outfit.forEach((_, outfit) => {
        for (const { id } of ARMOR_MATERIALS) {
          const { shape, glow } = makeShape({ ...STARTER, outfit, body }, set(id));
          expect([...shape.pos, ...shape.normal, ...glow.pos].every(Number.isFinite)).toBe(true);
        }
      });
    }
  });

  it('has its arms and hands as far out as its shoulders and hips need', () => {
    const people = [0, 1, 2].map((body) => new Person({ ...STARTER, body }));
    for (const p of people) p.live(0.05, { speed: 0 });
    const [a, b, c] = people.map((p) => p.hands[1].position.x);
    expect(b).toBeGreaterThan(a);
    expect(c).toBeGreaterThan(a);
    for (const p of people) p.dispose();
  });
});

describe('a person', () => {
  it('shares a shape with those who look the same, and lets go of it with the last of them', () => {
    const before = shapesKept();
    const [a, b] = [new Person(STARTER), new Person({ ...STARTER })];
    expect(shapesKept()).toBe(before + 1);
    a.wear(set('iron'));
    expect(shapesKept()).toBe(before + 2);
    a.wear([]);
    a.dispose();
    expect(shapesKept()).toBe(before + 1);
    b.dispose();
    b.dispose();
    expect(shapesKept()).toBe(before);
  });

  it('is drawn in one call, or two with lights', () => {
    const p = new Person(STARTER);
    const drawn = () => { let n = 0; p.root.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.visible) n++; }); return n; };
    expect(drawn()).toBe(1);
    p.wear(set('diamond'));
    expect(drawn()).toBe(1);
    p.wear(set('lanternstone'));
    expect(drawn()).toBe(2);
    p.dispose();
  });

  it('leaves a hand that a feature has placed, and swings it when free', () => {
    const p = new Person(STARTER);
    const [, right] = p.hands;
    right.userData.busy = true;
    right.position.set(0.1, 0.7, -0.3);
    for (let i = 0; i < 10; i++) p.live(0.05, { speed: 4 });
    expect(right.position.toArray()).toEqual([0.1, 0.7, -0.3]);
    right.userData.busy = false;
    const seen = Array.from({ length: 30 }, () => { p.live(0.05, { speed: 4 }); return right.position.z; });
    expect(Math.max(...seen) - Math.min(...seen)).toBeGreaterThan(0.2);
    p.dispose();
  });
});
