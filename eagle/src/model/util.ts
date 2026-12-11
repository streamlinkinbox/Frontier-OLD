export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const smooth = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); };
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Deterministic seeded PRNG; identical builds produce identical plumage. */
export function random(seed: number) {
  let a = seed;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const hash = (x: number, y: number, z: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return n - Math.floor(n);
};
export function noise(x: number, y: number, z = 0): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = smooth(x - ix), fy = smooth(y - iy), fz = smooth(z - iz);
  const m = lerp;
  return m(m(m(hash(ix, iy, iz), hash(ix + 1, iy, iz), fx), m(hash(ix, iy + 1, iz), hash(ix + 1, iy + 1, iz), fx), fy), m(m(hash(ix, iy, iz + 1), hash(ix + 1, iy, iz + 1), fx), m(hash(ix, iy + 1, iz + 1), hash(ix + 1, iy + 1, iz + 1), fx), fy), fz);
}
/** Smooth Catmull-Rom-ish profile lookup used for organic width curves. */
export function profile(values: number[], t: number): number {
  const p = clamp(t) * (values.length - 1), i = Math.floor(p), f = p - i;
  const a = values[Math.max(0, i - 1)], b = values[i], c = values[Math.min(values.length - 1, i + 1)], d = values[Math.min(values.length - 1, i + 2)];
  return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
}
