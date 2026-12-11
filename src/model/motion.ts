import * as THREE from 'three';
import { clamp, smooth } from './geometry';
import type { ScorpionRig } from './scorpion';
import { poseLeg, posePalpFrame, applyTailFrame } from './kinematics';
export { solveKnee } from './kinematics';
import { GRIP_REST, TAIL_REST } from './action-curves';
import { createTargetPlan, poseTargetAction, DEFAULT_TARGET, targetPresets, TARGET_DURATION, pinchActuation, stingActuation, type TargetKind, type TargetPlan, type TargetSettings } from './targeting';

export type MotionName = 'idle' | 'walk' | 'pinch' | 'sting';
export const MOTIONS: Record<MotionName, { name: string; clip: string; duration: number; description: string; detail: string }> = {
  idle: { name: 'Idle', clip: 'Idle', duration: 6, description: 'A quiet, alert posture', detail: 'Subtle pedipalp and metasomal adjustments. No simulated mammalian breathing.' },
  walk: { name: 'Walk', clip: 'Walk_in_place', duration: 1.8, description: 'An eight-legged walking cycle', detail: 'Authored overlapping stance phases, low foot clearance and a 68% duty factor. In-place preview; an additional root-motion clip is included in the GLB.' },
  pinch: { name: 'Pincer attack', clip: 'Pincer_attack', duration: TARGET_DURATION.pinch, description: 'Close around a specific object', detail: 'Target-aware single-chela grasp. The movable finger stops at the target radius; real tooth landmarks verify contact. Use the Target tab to move the object or select a claw.' },
  sting: { name: 'Targeted sting', clip: 'Directed_sting', duration: TARGET_DURATION.sting, description: 'Place, drive the aculeus, withdraw', detail: 'A directed contact demonstration, not the old sweeping defensive loop. Metasoma positioning and telson rotation deliver the curved aculeus to an explicit surface point. Use Target for live aiming.' },
};
export const GAIT = { period: 1.8, duty: .68, stride: .57, lift: .135 };
export const WALK_SPEED = GAIT.stride / (GAIT.period * GAIT.duty);
export function footCycle(time: number, index: number, side: number) {
  // Tetrapod-like coordination with overlapping contacts; posterior phase lags are deliberate.
  const lag = [0, .51, .08, .59][index];
  const phase = ((time / GAIT.period + lag + (side < 0 ? .5 : 0)) % 1 + 1) % 1;
  const stance = phase < GAIT.duty;
  if (stance) return { z: GAIT.stride * (.5 - phase / GAIT.duty), y: 0, stance, phase };
  const swing = (phase - GAIT.duty) / (1 - GAIT.duty);
  return { z: GAIT.stride * (-.5 + smooth(swing)), y: GAIT.lift * Math.pow(Math.sin(Math.PI * swing), 1.5), stance, phase };
}

const defaultPlans = new WeakMap<ScorpionRig, Partial<Record<TargetKind, TargetPlan>>>();
export function defaultTargetSettings(kind: TargetKind): TargetSettings {
  return { ...DEFAULT_TARGET, position: [...targetPresets(kind).front], kind };
}

export function poseScorpion(rig: ScorpionRig, motion: MotionName, time: number, rootMotion = false) {
  const t = clamp(time, 0, MOTIONS[motion].duration);
  if (motion === 'pinch' || motion === 'sting') {
    let cache = defaultPlans.get(rig); if (!cache) { cache = {}; defaultPlans.set(rig, cache); }
    const plan = cache[motion] ?? (cache[motion] = createTargetPlan(rig, defaultTargetSettings(motion)));
    poseTargetAction(rig, plan, t); return;
  }
  const angle = t / MOTIONS[motion].duration * Math.PI * 2;
  rig.root.position.set(0, 0, rootMotion ? WALK_SPEED * t : 0);
  rig.body.position.set(0, motion === 'walk' ? Math.sin(angle * 2) * .011 : 0, 0);
  rig.body.rotation.set(0, 0, 0);
  rig.mesosoma.root.rotation.set(0, 0, 0);
  rig.mesosoma.segments.forEach(s => s.node.rotation.set(0, 0, 0));
  for (const leg of rig.legs) {
    const foot = leg.foot.clone();
    if (motion === 'walk') {
      const cycle = footCycle(t, leg.index, leg.side); foot.z += cycle.z; foot.y += cycle.y;
      if (!cycle.stance) foot.x += leg.side * .025 * Math.sin((cycle.phase - GAIT.duty) / (1 - GAIT.duty) * Math.PI);
    }
    poseLeg(leg, foot.sub(rig.body.position));
  }
  for (const p of rig.pedipalps) {
    const v = GRIP_REST.slice(), quiet = motion === 'idle' ? .014 : .023, wave = Math.sin(angle);
    v[0] += quiet * wave; v[1] += quiet * (Math.sin(angle + p.side * .24) - Math.sin(p.side * .24));
    posePalpFrame(p, rig, { contact: new THREE.Vector3(p.side * v[0], v[1], v[2]), yaw: v[3] + .010 * wave, pitch: v[4], roll: v[5], finger: v[6] + .012 * wave });
  }
  const amount = motion === 'walk' ? .023 : .007;
  const rotations = TAIL_REST.map((v, i) => v + amount * (Math.sin(angle - i * .32) + Math.sin(i * .32)) * (i % 2 ? -.55 : 1));
  applyTailFrame(rig, { rotations, yaw: .017 * Math.sin(angle) });
  rig.nodes.forEach(node => node.quaternion.normalize()); rig.root.updateMatrixWorld(true);
}

function bakeOne(rig: ScorpionRig, name: string, duration: number, fps: number, pose: (time: number) => void) {
  // Include constant channels as well: a targeted clip's armed/guard pose can
  // differ from the GLB's idle bind pose even on nodes that do not move in that take.
  const steps = Math.round(duration * fps), times: number[] = [];
  const positions = rig.nodes.map(() => [] as number[]), quaternions = rig.nodes.map(() => [] as number[]);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps * duration; times.push(t); pose(t);
    rig.nodes.forEach((node, j) => { positions[j].push(...node.position.toArray()); quaternions[j].push(...node.quaternion.toArray()); });
  }
  const tracks: THREE.KeyframeTrack[] = [];
  rig.nodes.forEach((node, i) => {
    tracks.push(new THREE.VectorKeyframeTrack(`${node.name}.position`, times, positions[i]));
    tracks.push(new THREE.QuaternionKeyframeTrack(`${node.name}.quaternion`, times, quaternions[i]));
  });
  return new THREE.AnimationClip(name, duration, tracks).optimize();
}

export function bakeTargetTake(rig: ScorpionRig, settings: TargetSettings, name = 'Targeted_take') {
  const plan = createTargetPlan(rig, settings);
  if (!plan.reachable) throw new Error(plan.reason);
  return bakeOne(rig, name, TARGET_DURATION[settings.kind], 120, time => poseTargetAction(rig, plan, time));
}

export function bakeClips(rig: ScorpionRig, fps = 60): THREE.AnimationClip[] {
  const clips = (['idle', 'walk', 'pinch', 'sting'] as MotionName[]).map(motion => bakeOne(rig, MOTIONS[motion].clip, MOTIONS[motion].duration, motion === 'pinch' || motion === 'sting' ? Math.max(120, fps) : fps, time => poseScorpion(rig, motion, time)));
  clips.push(bakeOne(rig, 'Walk_root_motion', MOTIONS.walk.duration, fps, time => poseScorpion(rig, 'walk', time, true)));
  for (const kind of ['pinch', 'sting'] as const) for (const side of ['left', 'right'] as const) {
    clips.push(bakeTargetTake(rig, { ...DEFAULT_TARGET, kind, position: [...targetPresets(kind)[side]], claw: kind === 'pinch' ? side : 'auto' }, `${kind === 'pinch' ? 'Pincer' : 'Sting'}_${side}_target`));
  }
  poseScorpion(rig, 'idle', 0); return clips;
}

export function motionPhase(motion: MotionName, time: number): string {
  if (motion === 'idle') return 'Alert posture';
  if (motion === 'walk') return 'In-place cycle';
  return motion === 'pinch' ? pinchActuation(time).phase : stingActuation(time).phase;
}
