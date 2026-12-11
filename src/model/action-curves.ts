/** Time-aware, shape-preserving cubic Hermite curves. No overshoot at a closed jaw,
 * no linear velocity discontinuities between phases, and no frame-history dependence. */
export type ActionKey = readonly [number, ...number[]];
export class ActionCurve {
  private times: number[];
  private values: number[][];
  private tangents: number[][];
  readonly dimensions: number;
  constructor(keys: readonly ActionKey[]) {
    if (keys.length < 2) throw new Error('An action curve needs at least two keys.');
    this.dimensions = keys[0].length - 1;
    this.times = keys.map(k => k[0]);
    if (keys.some((key, i) => key.length !== this.dimensions + 1 || key.some(x => !Number.isFinite(x)) || (i > 0 && key[0] <= keys[i - 1][0]))) throw new Error('Invalid action keys.');
    this.values = keys.map(k => k.slice(1));
    this.tangents = keys.map(() => Array(this.dimensions).fill(0));
    for (let i = 1; i < keys.length - 1; i++) for (let c = 0; c < this.dimensions; c++) {
      const left = this.times[i] - this.times[i - 1], right = this.times[i + 1] - this.times[i];
      const a = (this.values[i][c] - this.values[i - 1][c]) / left;
      const b = (this.values[i + 1][c] - this.values[i][c]) / right;
      if (a * b <= 0) continue;
      const w1 = 2 * right + left, w2 = right + 2 * left;
      this.tangents[i][c] = (w1 + w2) / (w1 / a + w2 / b);
    }
  }
  sample(time: number): number[] {
    if (time <= this.times[0]) return this.values[0].slice();
    if (time >= this.times.at(-1)!) return this.values.at(-1)!.slice();
    let i = 0; while (this.times[i + 1] < time) i++;
    const h = this.times[i + 1] - this.times[i], u = (time - this.times[i]) / h;
    const u2 = u * u, u3 = u2 * u;
    return this.values[i].map((value, c) => (2 * u3 - 3 * u2 + 1) * value + (u3 - 2 * u2 + u) * h * this.tangents[i][c] + (-2 * u3 + 3 * u2) * this.values[i + 1][c] + (u3 - u2) * h * this.tangents[i + 1][c]);
  }
}

// Shared neutral appendage posture. Attack trajectories are now generated from
// the live target in targeting.ts, not a canned sweep through empty space.
export const GRIP_REST = [1.20, .71, 3.55, -.28, .07, .035, -.29];
export const TAIL_REST = [-2.56, .48, .61, .62, .54, .54];
