/** A map that can be held still for a save while others go on changing it. Holding it costs nothing, however large it is. */
export class HeldMap<V extends object | string | number> {
  /** While it is held: what has changed since. `undefined` is what was taken out. */
  private later?: Map<string, V | undefined>;

  constructor(private readonly base = new Map<string, V>()) {}

  get(key: string): V | undefined { return this.later?.has(key) ? this.later.get(key) : this.base.get(key); }
  has(key: string): boolean { return this.get(key) !== undefined; }
  set(key: string, value: V): void { (this.later ?? this.base).set(key, value); }
  delete(key: string): void { if (this.later) this.later.set(key, undefined); else this.base.delete(key); }

  *[Symbol.iterator](): Generator<[string, V]> {
    for (const [key, was] of this.base) {
      const value = this.later?.has(key) ? this.later.get(key) : was;
      if (value !== undefined) yield [key, value];
    }
    for (const [key, value] of this.later ?? []) if (value !== undefined && !this.base.has(key)) yield [key, value];
  }

  /** What is in it now. It stays so until `release`. */
  hold(): ReadonlyMap<string, V> {
    if (this.later) throw new Error('held already');
    this.later = new Map();
    return this.base;
  }

  release(): void {
    const { later } = this;
    this.later = undefined;
    for (const [key, value] of later ?? []) if (value === undefined) this.base.delete(key); else this.base.set(key, value);
  }
}
