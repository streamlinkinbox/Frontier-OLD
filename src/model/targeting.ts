import * as THREE from 'three';
import type { ScorpionRig } from './scorpion';
import { clamp, smooth, type V3 } from './geometry';
import { GRIP_REST, TAIL_REST } from './action-curves';
import { applyTailFrame, dorsalEnvelope, poseLeg, posePalpFrame, solveTailWorld, type PalpFrame, type TailFrame } from './kinematics';
import { FIXED_CONTACT, MOVING_CONTACT, NEEDLE_TANGENT, jawAngleForRadius, jawContacts } from './contact-landmarks';

export type TargetKind = 'sting' | 'pinch';
export type ClawChoice = 'auto' | 'left' | 'right';
export interface TargetSettings { position: V3; radius: number; kind: TargetKind; claw: ClawChoice; }
export const TARGET_PRESETS: Record<'left' | 'front' | 'right', V3> = { left: [-1.45, 1.35, 1.95], front: [0, 1.35, 2.0], right: [1.45, 1.35, 1.95] };
export const PINCER_PRESETS: Record<'left' | 'front' | 'right', V3> = { left: [-1.45, .85, 3.15], front: [0, .85, 3.20], right: [1.45, .85, 3.15] };
export const targetPresets = (kind: TargetKind) => kind === 'pinch' ? PINCER_PRESETS : TARGET_PRESETS;
export const DEFAULT_TARGET: TargetSettings = { position: [...TARGET_PRESETS.right], radius: .16, kind: 'sting', claw: 'auto' };
// Preserve the accepted poses and contact locations; shorten the physical
// timeline itself so the live controller AND baked exports respond twice as fast.
export const TARGET_ACTION_RATE = 2;
export const TARGET_DURATION = { pinch: 2.1 / TARGET_ACTION_RATE, sting: 2.0 / TARGET_ACTION_RATE };
export const TARGET_CONTACT_TIME = { pinch: .72 / TARGET_ACTION_RATE, sting: .82 / TARGET_ACTION_RATE };
export const TARGET_COMMIT_TIME = { pinch: .40 / TARGET_ACTION_RATE, sting: .74 / TARGET_ACTION_RATE };
export const CONTACT_TOLERANCE = .012; // 0.24 mm in the nominal exported scene scale.

export interface TargetPlan {
  settings: TargetSettings;
  side: number;
  contact: THREE.Vector3;
  direction: THREE.Vector3;
  reachable: boolean;
  error: number;
  reason: string;
  hand?: { yaw: number; pitch: number; roll: number; angle: number; localCentre: THREE.Vector3; open: number; };
  tail?: { hit: TailFrame; ready: TailFrame; angle: number; };
}
export interface TargetMeasurement { error: number; hit: boolean; points: V3[]; alignment: number; }

export function targetSide(settings: TargetSettings) {
  if (settings.kind === 'sting') return settings.position[0] < 0 ? -1 : 1;
  return settings.claw === 'left' ? -1 : settings.claw === 'right' ? 1 : settings.position[0] < 0 ? -1 : 1;
}

/** Planted support stance. Moving a controller rotates the torso slightly, but
 * never drags the feet or stretches appendages to manufacture reach. */
export function poseTargetBase(rig: ScorpionRig, settings: TargetSettings) {
  const [x, , z] = settings.position;
  rig.root.position.set(0, 0, 0);
  rig.body.position.set(0, -.035, .07);
  rig.body.rotation.set(.018, clamp(Math.atan2(x, Math.max(1, z)), -.8, .8) * .14, -clamp(x, -2, 2) * .006, 'YXZ');
  rig.mesosoma.root.rotation.set(.012, 0, 0);
  rig.mesosoma.segments.forEach((s, i) => s.node.rotation.set(.0015 + i * .00014, 0, 0));
  const inverse = rig.body.quaternion.clone().invert();
  for (const leg of rig.legs) {
    const foot = leg.foot.clone();
    if (leg.index < 2) { foot.x += leg.side * .065; foot.z += .035; }
    poseLeg(leg, foot.sub(rig.body.position).applyQuaternion(inverse));
  }
  for (const p of rig.pedipalps) posePalpFrame(p, rig, {
    contact: new THREE.Vector3(p.side * GRIP_REST[0], GRIP_REST[1], GRIP_REST[2]),
    yaw: GRIP_REST[3], pitch: GRIP_REST[4], roll: GRIP_REST[5], finger: GRIP_REST[6],
  });
  applyTailFrame(rig, { rotations: TAIL_REST, yaw: clamp(Math.atan2(x, z + 2.13), -.65, .65) * .55 });
  rig.root.updateMatrixWorld(true);
}

function handQuaternion(yaw: number, pitch: number, roll: number) {
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));
}
function worldOffset(local: THREE.Vector3, side: number, yaw: number, pitch: number, roll: number) {
  const offset = local.clone().applyQuaternion(handQuaternion(yaw, pitch, roll)); offset.x *= side; return offset;
}

function chooseHandYaw(rig: ScorpionRig, settings: TargetSettings, side: number, localCentre: THREE.Vector3, pitch: number, roll: number) {
  const goal = new THREE.Vector3(...settings.position), inverse = rig.body.quaternion.clone().invert();
  const p = rig.pedipalps.find(p => p.side === side)!;
  const ideal = clamp(Math.atan2(side * goal.x - 1.65, goal.z - 1.1) * .65 - .10, -1.35, .95);
  const score = (yaw: number) => {
    const wrist = goal.clone().sub(worldOffset(localCentre, side, yaw, pitch, roll));
    const local = wrist.sub(rig.body.position).applyQuaternion(inverse).sub(p.base.position);
    const d = local.length();
    return (yaw - ideal) ** 2 * .55 + (d - 1.20) ** 2 * .20 + Math.max(0, d - 1.61) ** 2 * 160 + Math.max(0, .48 - d) ** 2 * 30;
  };
  let best = ideal, value = Infinity;
  for (let i = 0; i <= 48; i++) { const yaw = -1.5 + i * 2.75 / 48, v = score(yaw); if (v < value) { best = yaw; value = v; } }
  let a = Math.max(-1.5, best - .07), b = Math.min(1.25, best + .07);
  for (let i = 0; i < 28; i++) {
    const c = a + (b - a) / 3, d = b - (b - a) / 3;
    if (score(c) < score(d)) b = d; else a = c;
  }
  return (a + b) * .5;
}

export function createTargetPlan(rig: ScorpionRig, input: TargetSettings): TargetPlan {
  if (!Number.isFinite(input.radius) || input.radius <= 0) throw new Error('The target radius must be positive and finite.');
  const settings: TargetSettings = { ...input, radius: clamp(input.radius, .045, .25), position: [...input.position] };
  if (settings.position.some(x => !Number.isFinite(x))) throw new Error('The target must have finite coordinates.');
  poseTargetBase(rig, settings);
  const centre = new THREE.Vector3(...settings.position), side = targetSide(settings);
  const plan: TargetPlan = { settings, side, contact: centre.clone(), direction: new THREE.Vector3(0, 0, 1), reachable: false, error: Infinity, reason: '' };
  let safeJoints = true;
  const local = rig.body.worldToLocal(centre.clone());
  const overlapsBody = Math.abs(local.x) < .83 + settings.radius && local.z > -2.12 - settings.radius && local.z < 1.40 + settings.radius && local.y < dorsalEnvelope(local.z) + settings.radius + .035;
  if (settings.kind === 'pinch') {
    const angle = jawAngleForRadius(settings.radius), localCentre = jawContacts(angle).midpoint;
    const pitch = .13, roll = .025;
    const yaw = chooseHandYaw(rig, settings, side, localCentre, pitch, roll);
    const direction = worldOffset(new THREE.Vector3(0, 0, 1), side, yaw, pitch, roll).normalize();
    plan.direction.copy(direction);
    plan.hand = { yaw, pitch, roll, angle, localCentre, open: Math.max(-.82, angle - .25) };
    poseTargetAction(rig, plan, TARGET_CONTACT_TIME.pinch);
    safeJoints = pincerJointSafety(rig, side).safe;
    const measured = measureTargetContact(rig, plan, settings.position);
    const midpoint = new THREE.Vector3(...measured.points[0]).add(new THREE.Vector3(...measured.points[1])).multiplyScalar(.5);
    plan.error = Math.max(measured.error, midpoint.distanceTo(centre));
    poseTargetAction(rig, plan, null);
    const p = rig.pedipalps.find(p => p.side === side)!;
    const actualReady = p.hand.localToWorld(localCentre.clone());
    safeJoints = safeJoints && pincerJointSafety(rig, side).safe;
    const readyError = actualReady.distanceTo(centre.clone().addScaledVector(direction, -.22));
    plan.error = Math.max(plan.error, readyError);
  } else {
    const socket = rig.mesosoma.socket.getWorldPosition(new THREE.Vector3());
    const horizontal = centre.clone().sub(socket).setY(0).normalize();
    // The aculeus is not an arrow. Orient its actual curved tip toward the
    // surface; the terminal joint then rotates while the shaft advances a short distance.
    const angle = -.335;
    const needleAngle = Math.atan2(-NEEDLE_TANGENT.y, NEEDLE_TANGENT.z) + angle;
    const direction = new THREE.Vector3(horizontal.x * Math.cos(needleAngle), -Math.sin(needleAngle), horizontal.z * Math.cos(needleAngle)).normalize();
    plan.direction.copy(direction); plan.contact.copy(centre).addScaledVector(direction, -settings.radius);
    const preferred = [-1.65, .98, .38, .31, .12, -.50];
    const hit = solveTailWorld(rig, plan.contact, angle, preferred);
    const readyPoint = plan.contact.clone().addScaledVector(direction, -.30);
    const ready = solveTailWorld(rig, readyPoint, angle - .20, hit.rotations);
    plan.tail = { hit, ready, angle }; plan.error = Math.max(hit.error, ready.error);
    poseTargetAction(rig, plan, null);
  }
  const crossBody = settings.kind === 'pinch' && side * settings.position[0] < -.65;
  plan.reachable = plan.error < CONTACT_TOLERANCE && !overlapsBody && !crossBody && safeJoints;
  plan.reason = !safeJoints && settings.kind === 'pinch' ? 'This would fold the wrist back. Move the object forward or use a pincer preset.' : crossBody ? 'This target lies across the body. Select the nearer pincer.' : overlapsBody ? 'Target overlaps the body — move it outward or higher.' : plan.reachable ? '' : settings.kind === 'sting' ? 'Beyond safe stinger reach. Move the target closer or higher.' : `${side < 0 ? 'Left' : 'Right'} pincer cannot reach this position. Try the other claw or move closer.`;
  return plan;
}


/** Conservative authoring limits; positional IK alone is not sufficient. */
export function pincerJointSafety(rig: ScorpionRig, side: number) {
  const p = rig.pedipalps.find(p => p.side === side)!;
  const shoulder = p.femur.getWorldPosition(new THREE.Vector3()), elbow = p.patella.getWorldPosition(new THREE.Vector3()), wrist = p.hand.getWorldPosition(new THREE.Vector3());
  const d1 = elbow.clone().sub(shoulder).normalize(), d2 = wrist.clone().sub(elbow).normalize();
  const forward = p.hand.localToWorld(new THREE.Vector3(0, 0, 1)).sub(wrist).normalize();
  const bend = Math.acos(clamp(d2.dot(forward), -1, 1));
  const elbowBend = Math.acos(clamp(d1.dot(d2), -1, 1));
  const localElbow = p.base.worldToLocal(elbow.clone());
  return { safe: bend < 1.49 && elbowBend < 2.45 && localElbow.z > -.24 && localElbow.x > .045, wristBend: bend, elbowBend, localElbow };
}

/** At ready, the stinger is already directed at the object. The contact motion
 * is short: position the vesicle, rotate/drive the aculeus, then withdraw along
 * the entry axis. There is no large prescribed overhead circle or high recoil. */
export function stingActuation(time: number | null) {
  if (time === null) return { distance: .30, angleOffset: -.20, phase: 'Tracking' };
  const t = clamp(time, 0, TARGET_DURATION.sting) * TARGET_ACTION_RATE;
  if (t < .30) { const u = smooth(t / .30); return { distance: .30 + .025 * u, angleOffset: -.20 - .03 * u, phase: 'Set telson' }; }
  if (t < .74) { const u = smooth((t - .30) / .44); return { distance: .325 + (.12 - .325) * u, angleOffset: -.23 + .10 * u, phase: 'Position' }; }
  if (t < .82) { const u = smooth((t - .74) / .08); return { distance: .12 * (1 - u), angleOffset: -.13 * (1 - u), phase: 'Drive aculeus' }; }
  if (t < .88) return { distance: 0, angleOffset: 0, phase: 'Contact' };
  if (t < 1.22) { const u = smooth((t - .88) / .34); return { distance: .30 * u, angleOffset: -.20 * u, phase: 'Withdraw' }; }
  return { distance: .30, angleOffset: -.20, phase: 'Ready' };
}
export function pinchActuation(time: number | null) {
  if (time === null) return { distance: .22, closure: 0, phase: 'Tracking' };
  const t = clamp(time, 0, TARGET_DURATION.pinch) * TARGET_ACTION_RATE;
  if (t < .40) return { distance: .22 * (1 - smooth(t / .40)), closure: 0, phase: 'Approach' };
  if (t < .68) return { distance: 0, closure: smooth((t - .40) / .28), phase: 'Close on object' };
  if (t < 1.12) return { distance: 0, closure: 1, phase: 'Hold' };
  if (t < 1.42) return { distance: 0, closure: 1 - smooth((t - 1.12) / .30), phase: 'Release' };
  return { distance: .22 * smooth((t - 1.42) / .42), closure: 0, phase: 'Withdraw' };
}

export function poseTargetAction(rig: ScorpionRig, plan: TargetPlan, time: number | null) {
  poseTargetBase(rig, plan.settings);
  if (plan.settings.kind === 'pinch' && plan.hand) {
    const h = plan.hand, a = pinchActuation(time);
    const frame: PalpFrame = {
      contact: new THREE.Vector3(...plan.settings.position).addScaledVector(plan.direction, -a.distance),
      targeted: true, yaw: h.yaw, pitch: h.pitch, roll: h.roll, finger: THREE.MathUtils.lerp(h.open, h.angle, a.closure),
    };
    posePalpFrame(rig.pedipalps.find(p => p.side === plan.side)!, rig, frame, h.localCentre);
  } else if (plan.tail) {
    const a = stingActuation(time), tail = plan.tail;
    const goal = plan.contact.clone().addScaledVector(plan.direction, -a.distance);
    const blend = clamp(1 - a.distance / .30);
    const preferred = tail.ready.rotations.map((q, i) => THREE.MathUtils.lerp(q, tail.hit.rotations[i], blend));
    const result = solveTailWorld(rig, goal, tail.angle + a.angleOffset, preferred);
    applyTailFrame(rig, result);
  }
  rig.nodes.forEach(n => n.quaternion.normalize());
  rig.root.updateMatrixWorld(true);
}

/** Measure material-point contact against the CURRENT object, never the stored
 * aiming point. Moving the object after commitment therefore produces a miss. */
export function measureTargetContact(rig: ScorpionRig, plan: TargetPlan, actualPosition: V3): TargetMeasurement {
  const centre = new THREE.Vector3(...actualPosition), radius = plan.settings.radius;
  if (plan.settings.kind === 'pinch') {
    const p = rig.pedipalps.find(p => p.side === plan.side)!;
    const fixed = p.hand.localToWorld(FIXED_CONTACT.clone()), moving = p.finger.localToWorld(MOVING_CONTACT.clone());
    const error = Math.max(Math.abs(fixed.distanceTo(centre) - radius), Math.abs(moving.distanceTo(centre) - radius), fixed.clone().add(moving).multiplyScalar(.5).distanceTo(centre));
    return { error, hit: error < CONTACT_TOLERANCE, points: [fixed.toArray() as V3, moving.toArray() as V3], alignment: 1 };
  }
  const tip = rig.stingTip.getWorldPosition(new THREE.Vector3());
  const needle = NEEDLE_TANGENT.clone().applyQuaternion(rig.telson.getWorldQuaternion(new THREE.Quaternion()));
  const expected = centre.clone().addScaledVector(plan.direction, -radius);
  const error = tip.distanceTo(expected), alignment = needle.dot(plan.direction);
  const surfaceGap = tip.distanceTo(centre) - radius;
  // A slightly moved object may still be physically hit; retain the entry-point
  // error separately rather than falsely reporting perfect aim.
  const inward = centre.clone().sub(tip).normalize().dot(needle);
  return { error, hit: surfaceGap < CONTACT_TOLERANCE && inward > .35 && alignment > .94, points: [tip.toArray() as V3], alignment };
}
