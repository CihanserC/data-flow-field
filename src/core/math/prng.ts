/**
 * Mulberry32 — a tiny, fast, seedable 32-bit PRNG.
 * Returns a function producing floats in [0, 1).
 */
export type RNG = () => number;

export function mulberry32(seed: number): RNG {
  let a = seed >>> 0;
  return function next(): number {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a 32-bit string hash → unsigned 32-bit integer. */
export function hashString(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Stable seed from a floating-point number (fixed precision avoids float noise). */
export function seedFromNumber(value: number, precision = 6): number {
  const safe = Number.isFinite(value) ? value : 0;
  return hashString(safe.toFixed(precision));
}

/** Derives an independent sub-seed (e.g. for particle placement vs. noise). */
export function deriveSeed(seed: number, salt: string): number {
  return hashString(`${seed >>> 0}:${salt}`);
}
