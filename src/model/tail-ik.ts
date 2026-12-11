import { clamp } from './geometry';

export const METASOMA_LENGTHS = [.60, .70, .79, .87, .97];
export const ACULEUS_OFFSET = { y: -.427, z: .758 };
export const ACULEUS_RADIUS = Math.hypot(ACULEUS_OFFSET.y, ACULEUS_OFFSET.z);
export const ACULEUS_BETA = Math.atan2(-ACULEUS_OFFSET.y, ACULEUS_OFFSET.z);
const LENGTHS = [...METASOMA_LENGTHS, ACULEUS_RADIUS];
/** Authoring bounds, not experimentally established biological limits. */
export const TAIL_JOINT_LIMITS = [[-2.96, -1.20], [.08, 1.34], [.015, 1.26], [.015, 1.27], [-.16, 1.00], [-.82 + ACULEUS_BETA, 1.10 + ACULEUS_BETA]];

export interface ChainState {
  points: { y: number; z: number }[];
  angles: number[];
  end: { y: number; z: number };
}
export function evaluateTail(rotations: readonly number[]): ChainState {
  let angle = 0, y = 0, z = 0;
  const points = [{ y, z }], angles: number[] = [];
  for (let i = 0; i < 6; i++) {
    angle += rotations[i] + (i === 5 ? ACULEUS_BETA : 0);
    angles.push(angle); y -= Math.sin(angle) * LENGTHS[i]; z += Math.cos(angle) * LENGTHS[i]; points.push({ y, z });
  }
  return { points, angles, end: { y, z } };
}

function linearSolve(a: number[][], b: number[]) {
  const n = b.length, matrix = a.map((row, i) => [...row, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(matrix[j][i]) > Math.abs(matrix[p][i])) p = j;
    [matrix[p], matrix[i]] = [matrix[i], matrix[p]];
    const pivot = matrix[i][i];
    if (Math.abs(pivot) < 1e-12) return Array(n).fill(0);
    for (let c = i; c <= n; c++) matrix[i][c] /= pivot;
    for (let r = 0; r < n; r++) if (r !== i) {
      const factor = matrix[r][i];
      for (let c = i; c <= n; c++) matrix[r][c] -= factor * matrix[i][c];
    }
  }
  return matrix.map(row => row[n]);
}

export type ClearanceConstraint = (y: number, z: number, segment: number) => { penetration: number; gradientY: number; gradientZ: number } | null;

/** Deterministic bounded damped-least-squares solve. Six rigid links retain their
 * exact length. The last link represents the real curved aculeus's endpoint,
 * not a fake straight mesh or a stretched tail. Orientation and body-clearance
 * rows keep the sting facing the target and the shaft above the dorsal plates. */
export function solveTailTarget(targetY: number, targetZ: number, telsonAngle: number, preferred: readonly number[], clearance?: ClearanceConstraint) {
  const pref = preferred.map((a, i) => a + (i === 5 ? ACULEUS_BETA : 0));
  const q = pref.map((a, i) => clamp(a, TAIL_JOINT_LIMITS[i][0], TAIL_JOINT_LIMITS[i][1]));
  const desiredAngle = telsonAngle + ACULEUS_BETA;
  const regularization = .000025;
  let error = Infinity;
  for (let iteration = 0; iteration < 34; iteration++) {
    const raw = q.map((a, i) => a - (i === 5 ? ACULEUS_BETA : 0));
    const state = evaluateTail(raw);
    const ey = targetY - state.end.y, ez = targetZ - state.end.z;
    error = Math.hypot(ey, ez);
    const a = Array.from({ length: 6 }, (_, r) => Array.from({ length: 6 }, (_, c) => r === c ? regularization : 0));
    const b = q.map((value, i) => regularization * (pref[i] - value));
    const add = (jac: number[], e: number, weight: number) => {
      for (let r = 0; r < 6; r++) {
        b[r] += jac[r] * e * weight;
        for (let c = 0; c < 6; c++) a[r][c] += jac[r] * jac[c] * weight;
      }
    };
    const pointJacobian = (index: number, fraction = 1) => {
      const jy = Array(6).fill(0), jz = Array(6).fill(0);
      for (let joint = 0; joint <= index; joint++) for (let part = joint; part <= index; part++) {
        const length = LENGTHS[part] * (part === index ? fraction : 1);
        jy[joint] -= Math.cos(state.angles[part]) * length;
        jz[joint] -= Math.sin(state.angles[part]) * length;
      }
      return { jy, jz };
    };
    const endJac = pointJacobian(5);
    add(endJac.jy, ey, 1); add(endJac.jz, ez, 1);
    add(Array(6).fill(1), desiredAngle - state.angles[5], .17);
    let maxPenetration = 0;
    if (clearance) for (let part = 1; part <= 4; part++) for (const fraction of [.45, 1]) {
      const y = state.points[part].y - Math.sin(state.angles[part]) * LENGTHS[part] * fraction;
      const z = state.points[part].z + Math.cos(state.angles[part]) * LENGTHS[part] * fraction;
      const constraint = clearance(y, z, part);
      if (!constraint || constraint.penetration <= 0) continue;
      maxPenetration = Math.max(maxPenetration, constraint.penetration);
      const { jy, jz } = pointJacobian(part, fraction);
      add(jy.map((v, i) => v * constraint.gradientY + jz[i] * constraint.gradientZ), constraint.penetration, 3.5);
    }
    if (error < .0008 && Math.abs(desiredAngle - state.angles[5]) < .004 && maxPenetration < .003) break;
    const delta = linearSolve(a, b);
    for (let i = 0; i < 6; i++) q[i] = clamp(q[i] + clamp(delta[i], -.24, .24), TAIL_JOINT_LIMITS[i][0], TAIL_JOINT_LIMITS[i][1]);
  }
  const rotations = q.map((a, i) => a - (i === 5 ? ACULEUS_BETA : 0));
  const end = evaluateTail(rotations).end;
  return { rotations, error: Math.hypot(targetY - end.y, targetZ - end.z) };
}
