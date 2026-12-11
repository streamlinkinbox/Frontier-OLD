import * as THREE from 'three';
import { clamp, profile } from './geometry';
import { solveTailTarget, evaluateTail } from './tail-ik';
import type { Leg, Pedipalp, ScorpionRig } from './scorpion';

export interface PalpFrame { contact: THREE.Vector3; yaw: number; pitch: number; roll: number; finger: number; targeted?: boolean; }

const axisZ = new THREE.Vector3(0, 0, 1);
/** Analytic two-bone IK. The femur and patella retain their exact lengths. */
export function solveKnee(start: THREE.Vector3, end: THREE.Vector3, l1: number, l2: number) {
  const delta = end.clone().sub(start), rawDistance = delta.length();
  const distance = clamp(rawDistance, Math.abs(l1 - l2) + .0001, l1 + l2 - .0001);
  const direction = delta.normalize();
  const a = (l1 * l1 - l2 * l2 + distance * distance) / (2 * distance);
  const height = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const pole = new THREE.Vector3(0, 1, 0).addScaledVector(direction, -direction.y).normalize();
  return start.clone().addScaledVector(direction, a).addScaledVector(pole, height);
}

export function poseLeg(leg: Leg, foot: THREE.Vector3) {
  const { hip, lengths } = leg;
  const horizontal = foot.clone().sub(hip).setY(0).normalize();
  const proximal = horizontal.clone().multiplyScalar(.993).setY(.115).normalize();
  const p0 = hip.clone();
  const p1 = p0.clone().addScaledVector(proximal, lengths[0]);
  const p2 = p1.clone().addScaledVector(proximal, lengths[1]);
  const tibiaDir = horizontal.clone().multiplyScalar(.74).setY(-.67).normalize();
  const basiDir = horizontal.clone().multiplyScalar(.96).setY(-.28).normalize();
  const teloDir = horizontal.clone().multiplyScalar(.995).setY(-.10).normalize();
  const p6 = foot.clone().addScaledVector(teloDir, -lengths[6]);
  const p5 = p6.clone().addScaledVector(basiDir, -lengths[5]);
  const p4 = p5.clone().addScaledVector(tibiaDir, -lengths[4]);
  const p3 = solveKnee(p2, p4, lengths[2], lengths[3]);
  const points = [p0, p1, p2, p3, p4, p5, p6, foot];
  let prev = new THREE.Quaternion();
  for (let i = 0; i < leg.links.length; i++) {
    const direction = points[i + 1].clone().sub(points[i]).normalize();
    const world = new THREE.Quaternion().setFromUnitVectors(axisZ, direction);
    leg.links[i].quaternion.copy(prev.clone().invert().multiply(world)).normalize();
    prev = world;
  }
}

export function frameQuaternion(forward: THREE.Vector3, up = new THREE.Vector3(0, 1, 0)) {
  const z = forward.clone().normalize();
  const x = up.clone().cross(z).normalize();
  const y = z.clone().cross(x).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)).normalize();
}

/** Rigid two-link pedipalp IK with an outward elbow pole and explicit wrist aim. */
export function posePalpFrame(p: Pedipalp, rig: ScorpionRig, frame: PalpFrame, localContact = new THREE.Vector3(-.012, -.020, 1.79)) {
  const handFrame = new THREE.Quaternion().setFromEuler(new THREE.Euler(frame.pitch, frame.yaw, frame.roll, 'YXZ'));
  const offset = localContact.clone().applyQuaternion(handFrame); offset.x *= p.side;
  const wrist = frame.contact.clone().sub(offset);
  const inverseBody = rig.body.quaternion.clone().invert();
  const end = wrist.sub(rig.body.position).applyQuaternion(inverseBody).sub(p.base.position); end.x *= p.side;
  // Transform the desired hand frame into the mirrored shoulder's coordinates.
  // Reflecting both basis vectors, then rebuilding a right-handed frame, avoids
  // Euler flips and keeps the chela's hinge axis correctly oriented on both sides.
  const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(handFrame); forward.x *= p.side;
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(handFrame); up.x *= p.side;
  forward.applyQuaternion(inverseBody); up.applyQuaternion(inverseBody);
  forward.x *= p.side; up.x *= p.side;
  const desired = frameQuaternion(forward, up);
  const l1 = .86, l2 = .84;
  const distance = clamp(end.length(), .15, l1 + l2 - .00005);
  if (end.length() > distance) end.setLength(distance);
  const direction = end.clone().normalize();
  const a = (l1 * l1 - l2 * l2 + distance * distance) / (2 * distance);
  const pole = new THREE.Vector3(1, .11, -.55).addScaledVector(direction, -new THREE.Vector3(1, .11, -.55).dot(direction)).normalize();
  const height = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  let elbow = direction.clone().multiplyScalar(a).addScaledVector(pole, height);
  if (frame.targeted) {
    const other = direction.clone().cross(pole).normalize();
    const point = (theta: number) => direction.clone().multiplyScalar(a).addScaledVector(pole, Math.cos(theta) * height).addScaledVector(other, Math.sin(theta) * height);
    const cost = (theta: number) => {
      const e = point(theta), distal = end.clone().sub(e).normalize();
      const wristDot = distal.dot(forward);
      return .035 * (1 - Math.cos(theta)) + Math.max(0, .18 - wristDot) ** 2 * 80 + Math.max(0, -.20 - e.z) ** 2 * 90 + Math.max(0, e.y - .38) ** 2 * 8 + Math.max(0, .09 - e.x) ** 2 * 35 + Math.max(0, -.06 - e.y) ** 2 * 30;
    };
    let best = 0, value = Infinity;
    for (let i = 0; i < 64; i++) { const angle = -Math.PI + i / 64 * 2 * Math.PI, c = cost(angle); if (c < value) { value = c; best = angle; } }
    let lo = best - .11, hi = best + .11;
    for (let i = 0; i < 22; i++) { const a = lo + (hi - lo) / 3, b = hi - (hi - lo) / 3; if (cost(a) < cost(b)) hi = b; else lo = a; }
    elbow = point((lo + hi) * .5);
  }
  const femurWorld = frameQuaternion(elbow);
  const patellaWorld = frameQuaternion(end.clone().sub(elbow));
  p.femur.quaternion.copy(femurWorld);
  p.patella.quaternion.copy(femurWorld.clone().invert().multiply(patellaWorld)).normalize();


  p.hand.quaternion.copy(patellaWorld.clone().invert().multiply(desired)).normalize();
  p.finger.rotation.set(0, frame.finger, 0);
}

export function dorsalEnvelope(z: number) {
  if (z >= -.20) {
    const u = clamp((z + .20) / 1.58);
    return .77 + profile([.19, .30, .36, .31, .16], u) + profile([0, .015, .035, .02, 0], u);
  }
  return profile([.978, 1.037, 1.090, 1.111, 1.093, 1.065, .990, .875], clamp((-z - .17) / 1.98));
}

export interface TailFrame { rotations: number[]; yaw: number; error: number; point: THREE.Vector3; }

/** World-space endpoint and telson orientation solve, shared by the controller and export. */
export function solveTailWorld(rig: ScorpionRig, target: THREE.Vector3, telsonAngle: number, preferred: readonly number[]): TailFrame {
  const socket = rig.mesosoma.socket;
  const origin = socket.getWorldPosition(new THREE.Vector3());
  const local = socket.worldToLocal(target.clone());
  const requestedYaw = Math.atan2(local.x, local.z);
  const yaw = clamp(requestedYaw, -.78, .78);
  const socketQ = socket.getWorldQuaternion(new THREE.Quaternion());
  const horizontal = target.clone().sub(origin).setY(0).normalize();
  const forward = new THREE.Vector3(horizontal.x * Math.cos(telsonAngle), -Math.sin(telsonAngle), horizontal.z * Math.cos(telsonAngle));
  forward.applyQuaternion(socketQ.clone().invert()).applyAxisAngle(new THREE.Vector3(0, 1, 0), -yaw);
  const angle = Math.atan2(-forward.y, forward.z);
  const relative = rig.body.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(socketQ);
  const originBody = rig.body.worldToLocal(origin.clone());
  const yAxis = new THREE.Vector3(0, 1, 0).applyQuaternion(relative);
  const zAxis = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)).applyQuaternion(relative);
  const solved = solveTailTarget(local.y, Math.hypot(local.x, local.z), angle, preferred, (y, z, part) => {
    const p = originBody.clone().addScaledVector(yAxis, y).addScaledVector(zAxis, z);
    if (p.z < -1.94 || p.z > 1.32 || Math.abs(p.x) > .78) return null;
    const r = [.245, .26, .252, .235, .204][part] * .90;
    return { penetration: dorsalEnvelope(p.z) + r + .025 - p.y, gradientY: yAxis.y, gradientZ: zAxis.y };
  });
  const end = evaluateTail(solved.rotations).end;
  const point = socket.localToWorld(new THREE.Vector3(Math.sin(yaw) * end.z, end.y, Math.cos(yaw) * end.z));
  return { rotations: solved.rotations, yaw, point, error: point.distanceTo(target) };
}

export function applyTailFrame(rig: ScorpionRig, frame: Pick<TailFrame, 'rotations' | 'yaw'>) {
  rig.tail.forEach((node, i) => node.rotation.set(frame.rotations[i], i === 0 ? frame.yaw : 0, 0, 'YXZ'));
  rig.telson.rotation.set(frame.rotations[5], 0, 0);
}
