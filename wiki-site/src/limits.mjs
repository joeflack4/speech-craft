/** How often something may happen. Kept in memory: there is one copy of the server, and it starts afresh when it wakes. */
export function createLimiter(now = Date.now) {
  const seen = new Map(); // key -> times, oldest first
  const HOUR = 3_600_000;
  const recent = (key, ms) => (seen.get(key) ?? []).filter((t) => now() - t < ms).length;
  function record(key) {
    // An address that made up thousands of others can't fill the memory: forget them all and start over.
    if (seen.size > 20_000) seen.clear();
    seen.set(key, [...(seen.get(key) ?? []).filter((t) => now() - t < HOUR), now()]);
  }
  return {
    record,
    full: (key, max, ms) => recent(key, ms) >= max,
    /** True, and counted, when none of the rules is full: each is [key, how many, in how long]. */
    take(...rules) {
      if (rules.some(([key, max, ms]) => recent(key, ms) >= max)) return false;
      for (const key of new Set(rules.map(([key]) => key))) record(key);
      return true;
    },
  };
}

/** How many of something one day (UTC) may have. */
export function createDaily(max, now = Date.now) {
  let day = '';
  let count = 0;
  return {
    take() {
      const today = new Date(now()).toISOString().slice(0, 10);
      if (today !== day) { day = today; count = 0; }
      if (count >= max) return false;
      count++;
      return true;
    },
  };
}
