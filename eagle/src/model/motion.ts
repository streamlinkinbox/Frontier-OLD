import * as THREE from 'three';
import { clamp, lerp, smooth } from './util';
import type { EagleRig, LegRig, WingRig } from './eagle';

export type ClipName = 'idle' | 'walk' | 'flap' | 'glide' | 'takeoff' | 'landing' | 'screech' | 'headTurn';
export interface ClipInfo { name: string; clip: string; duration: number; loop: boolean; description: string; detail: string; }
export const CLIPS: Record<ClipName, ClipInfo> = {
  idle: { name: 'Idle', clip: 'Idle', duration: 8, loop: true, description: 'Alert and scanning', detail: 'Slow weight shifts, head scans, one feather ruffle. Standing on the ground.' },
  walk: { name: 'Walk', clip: 'Walk_in_place', duration: 1.05, loop: true, description: 'Grounded striding', detail: 'Rolling alternate gait with counter-balancing tail and a steady, stabilized head.' },
  flap: { name: 'Wing flap', clip: 'Flap', duration: 10 / 13, loop: true, description: 'Powered flight cycle', detail: 'Two beats at 2.6 Hz — inside the 2.2–2.8 Hz measured for wild golden eagles. Deep strokes, flexed upstroke, feathered primaries.' },
  glide: { name: 'Glide', clip: 'Glide', duration: 6, loop: true, description: 'Soaring glide', detail: 'Slight dihedral, splayed outer primaries (slotting), slow turbulence sway, tucked legs.' },
  takeoff: { name: 'Takeoff', clip: 'Take_off', duration: 2.8, loop: false, description: 'Ground launch', detail: 'Crouch, leap, first deep beats while the legs swing from dangling to tucked. Ends matching the flap cycle.' },
  landing: { name: 'Landing', clip: 'Landing', duration: 3.2, loop: false, description: 'Flare and touchdown', detail: 'Cupped approach, fanned tail, feet reaching forward, absorb, then the wings fold overhead. Ends in the idle pose.' },
  screech: { name: 'Screech', clip: 'Screech', duration: 3.5, loop: false, description: 'Defensive cry', detail: 'Two gapes with the head thrown up, chest lifted and tail dipped.' },
  headTurn: { name: 'Head turn', clip: 'Head_turn', duration: 4, loop: true, description: 'Look behind', detail: 'A ~150° scan with the neck S-curve travelling down the cervical joints, then a shorter glance the other way.' },
};
export const FLAP_HZ = 2.6;

const neckWeights = [.27, .23, .19, .15, .10, .06];
const bindPose = new WeakMap<EagleRig, { p: THREE.Vector3[]; q: THREE.Quaternion[] }>();

export function standingHeight(rig: EagleRig) {
  if (bindPose.has(rig)) resetRig(rig);
  rig.root.position.set(0, 0, 0);
  rig.root.updateMatrixWorld(true);
  let lowest = 0;
  for (const leg of rig.legs) for (const toe of leg.toes) {
    toe.updateMatrixWorld(true);
    toe.traverse(o => if3(o, p => lowest = Math.min(lowest, p.y)));
  }
  return -lowest + .003;
}
function if3(o: THREE.Object3D, fn: (p: THREE.Vector3) => void) {
  if (o instanceof THREE.Mesh && o.name.startsWith('Talon') === false && o.geometry?.getAttribute('position')) {
    const p = new THREE.Vector3();
    for (let i = 0; i < o.geometry.getAttribute('position').count; i += 7) fn(p.fromBufferAttribute(o.geometry.getAttribute('position') as THREE.BufferAttribute, i).applyMatrix4(o.matrixWorld));
  }
  o.children.forEach(c => if3(c, fn));
}

interface WingParams { extension?: number; flap?: number; dihedral?: number; cup?: number; elbowFlex?: number; handFlex?: number; primarySpread?: number; primaryTwist?: number; secondaryTwist?: number; alula?: number; }
function applyWing(wing: WingRig, p: WingParams) {
  const side = wing.side, e = p.extension ?? 1, fold = 1 - e;
  wing.shoulder.rotation.set(
    fold * -.22 + (p.cup ?? 0) * .10,
    side * (fold * 1.80 - (p.cup ?? 0) * .38),
    side * ((p.flap ?? 0) + (p.dihedral ?? 0) * e + fold * .16));
  wing.elbow.rotation.set(fold * .10, side * (-fold * 1.62 + (p.elbowFlex ?? 0) * e), side * (p.elbowFlex ?? 0) * .25 * e);
  wing.hand.rotation.set(0, side * (fold * 2.05 - (p.handFlex ?? 0) * e), 0);
  wing.primaries.forEach((f, i) => {
    const u = i / 9;
    f.root.rotation.y = side * (Math.PI / 2 + f.baseSweep + (p.primarySpread ?? 0) * (.04 + u * .38) + fold * (-.18 - u * .10));
    f.twist.rotation.z = side * ((p.primaryTwist ?? 0) * (.4 + u * .8));
  });
  wing.secondaries.forEach((f, i) => {
    f.twist.rotation.z = side * (p.secondaryTwist ?? 0) * (.5 + i / 13 * .5);
    f.root.rotation.y = side * (Math.PI / 2 + f.baseSweep + fold * -.10);
  });
  wing.alula.forEach((f, i) => {
    f.root.rotation.y = side * (Math.PI / 2 + f.baseSweep - (p.alula ?? 0) * .85 - fold * .3);
    f.twist.rotation.z = side * (p.alula ?? 0) * (.35 - i * .12);
  });
}

interface LegParams { crouch?: number; tuck?: number; reach?: number; trail?: number; swing?: number; knee?: number; curl?: number; spread?: number; }
function applyLeg(leg: LegRig, p: LegParams) {
  const crouch = p.crouch ?? 0, tuck = p.tuck ?? 0, reach = p.reach ?? 0, trail = p.trail ?? 0, swing = p.swing ?? 0;
  leg.hip.rotation.x = -crouch * .30 - tuck * .62 - reach * .82 + trail * .40 + swing;
  leg.knee.rotation.x = crouch * .48 + tuck * .35 - reach * .18 + trail * .22 + (p.knee ?? 0);
  leg.tarsus.rotation.x = -crouch * .52 - tuck * 1.05 - reach * .25 - trail * .55 - swing * .35;
  const curl = p.curl ?? (tuck * .85 + crouch * .25 - reach * .2);
  leg.toes.forEach((toe, i) => {
    toe.rotation.x = curl * (i === 3 ? .8 : 1) - (p.spread ?? 0) * .12;
  });
  leg.toeSegs.forEach(seg => { seg.rotation.x = curl * .45; });
}

function applyNeck(rig: EagleRig, yaw: number, pitch: number, roll: number, lag = 0) {
  rig.neck.forEach((node, i) => {
    const w = neckWeights[i];
    const phase = clamp(lag === 0 ? 1 : 1 + lag);
    node.rotation.set(pitch * w, yaw * w * phase, roll * w);
  });
  rig.head.rotation.set(pitch * .32, yaw * .30, roll * .22);
}

function applyTail(rig: EagleRig, fan: number, pitch: number, swing: number, curl = 0) {
  rig.tailRoot.rotation.set(pitch, swing, 0);
  rig.rectrices.forEach(r => {
    const t = Math.abs(r.root.position.x) / .099;
    const sign = Math.sign(r.root.position.x) || 1;
    r.root.rotation.y = Math.PI - sign * t * (.14 + fan * .62);
    r.twist.rotation.z = -sign * curl * t * .5;
  });
}

/** Keep the stance foot planted: lift the root so the lower ankle stays at its
 * bind height while the legs swing (cheap ground-constraint for FK legs). */
function plantRoot(rig: EagleRig, standY: number) {
  // Hold the lower ankle at its bind height: folding legs lowers the body,
  // extending them lifts it — the feet themselves never sink through the ground.
  const y = Math.min(rig.legs[0].toes[1].getWorldPosition(new THREE.Vector3()).y, rig.legs[1].toes[1].getWorldPosition(new THREE.Vector3()).y);
  rig.root.position.y += (standY - .438) - y;
  rig.root.updateMatrixWorld(true);
}

function resetRig(rig: EagleRig) {
  const bind = bindPose.get(rig);
  if (!bind) return;
  rig.nodes.forEach((node, i) => { node.position.copy(bind.p[i]); node.quaternion.copy(bind.q[i]); });
};
const captureBind = (rig: EagleRig) => bindPose.set(rig, { p: rig.nodes.map(n => n.position.clone()), q: rig.nodes.map(n => n.quaternion.clone()) });

const flapAngle = (phase: number, depth = 1) => {
  const warped = phase - .22 * Math.sin(phase); // faster downstroke
  const s = .5 - .5 * Math.cos(warped);
  return (0.82 - 1.78 * s) * depth;
};
const windowed = (t: number, a: number, b: number, c: number, d: number) => smooth((t - a) / (b - a)) * (1 - smooth((t - c) / (d - c)));

/** Deterministic, time-absolute pose — scrub-safe and bakeable. */
export function poseEagle(rig: EagleRig, clip: ClipName, time: number, rootMotion = false) {
  if (!bindPose.has(rig)) captureBind(rig);
  const info = CLIPS[clip];
  const t = clamp(time, 0, info.duration);
  resetRig(rig);
  const standY = standingHeight(rig);
  const phi = t * FLAP_HZ * Math.PI * 2;

  if (clip === 'flap' || clip === 'glide') {
    rig.root.position.y = 1.92;
    if (clip === 'flap') {
      const flap = flapAngle(phi);
      const up = Math.max(0, -Math.sin(phi - .22 * Math.sin(phi)));
      const down = Math.max(0, Math.sin(phi - .22 * Math.sin(phi)));
      rig.root.position.y += .052 * Math.sin(phi * 2 - 2.2);
      rig.root.position.z = .018 * Math.sin(phi - 1.1);
      rig.body.rotation.set(.055 * Math.sin(phi + 2.5), 0, .02 * Math.sin(phi));
      for (const wing of rig.wings) applyWing(wing, { extension: 1, flap, elbowFlex: .24 * up, handFlex: .12 * up, primarySpread: .18 + .30 * down, primaryTwist: -.42 * up, secondaryTwist: -.24 * up });
      applyTail(rig, .26, -.05 + .045 * Math.sin(phi + 1.3), .02 * Math.sin(phi));
      applyNeck(rig, .03 * Math.sin(phi + 1), -.06 - .045 * Math.sin(phi + 2.5), -.02 * Math.sin(phi));
      for (const leg of rig.legs) applyLeg(leg, { tuck: 1 });
    } else {
      const drift = Math.sin(2 * Math.PI * t / 6);
      const g = (k: number) => 2 * Math.PI * k * t / 6;
      rig.root.position.y += .07 * Math.sin(g(1) + 2);
      rig.body.rotation.set(-.03 + .02 * drift, .05 * Math.sin(g(1) + 1), .07 * drift);
      for (const wing of rig.wings) applyWing(wing, {
        extension: 1, dihedral: .13, cup: .10 + .04 * drift, flap: .045 * Math.sin(g(8)),
        primarySpread: .40 + .07 * Math.sin(g(13)),
        primaryTwist: .04 * Math.sin(g(13)),
      });
      applyTail(rig, .14, .02 - .03 * drift, .06 * drift, .05 * drift);
      applyNeck(rig, .45 * Math.sin(g(1) + 3), .02, -.04 * drift);
      for (const leg of rig.legs) applyLeg(leg, { tuck: 1 });
    }
  } else if (clip === 'walk') {
    const p = (t / info.duration) % 1;
    const stride = .52;
    rig.root.position.y = standY;
    rig.root.position.z = rootMotion ? .60 * t : 0;
    const roll = .055 * Math.sin(2 * Math.PI * p);
    rig.body.rotation.set(.06, .05 * Math.sin(2 * Math.PI * p + Math.PI / 2), roll);
    rig.legs[0].side; // legs[0] = right
    applyLeg(rig.legs[0], { swing: stride * Math.sin(2 * Math.PI * p), knee: .5 * Math.max(0, Math.sin(2 * Math.PI * p + .5)), curl: .25 * Math.max(0, Math.sin(2 * Math.PI * p + .5)) + .08, crouch: .06 });
    applyLeg(rig.legs[1], { swing: stride * Math.sin(2 * Math.PI * p + Math.PI), knee: .5 * Math.max(0, Math.sin(2 * Math.PI * p + Math.PI + .5)), curl: .25 * Math.max(0, Math.sin(2 * Math.PI * p + Math.PI + .5)) + .08, crouch: .06 });
    rig.root.updateMatrixWorld(true); plantRoot(rig, standY);
    for (const wing of rig.wings) applyWing(wing, { extension: .04, flap: .035 * Math.sin(2 * Math.PI * p), primarySpread: .05 });
    applyTail(rig, .16, .04, -.14 * Math.sin(2 * Math.PI * p), .05);
    // Head steady: counter the body's roll and yaw so the eyes hold still.
    applyNeck(rig, -.045 * Math.sin(2 * Math.PI * p + Math.PI / 2), -.05, -roll * .92);
  } else if (clip === 'takeoff') {
    const crouch = windowed(t, .05, .30, .42, .60);
    const leap = windowed(t, .42, .58, .70, 1.00);
    const rise = smooth((t - .52) / 1.78);
    const airPhase = (t - 2.8) * FLAP_HZ * Math.PI * 2; // ends exactly on Flap t=0
    const depth = lerp(1.14, 1, rise);
    const flap = t < .52 ? .30 * leap : flapAngle(airPhase, depth);
    const extension = lerp(.10 + .25 * crouch, 1, smooth((t - .40) / .55));
    // Ground phase plants the feet; the climb then rises monotonically to the
    // flap clip's cruising height so the two clips cut together seamlessly.
    if (t < .58) rig.root.position.y = standY;
    else rig.root.position.y = lerp(standY + .12, 1.878, smooth((t - .58) / 1.72)); // 1.878 = Flap t=0 height
    rig.root.position.z = .10 * leap * (1 - rise) - .016 * rise; // matches Flap t=0 z offset
    const flapPitch = .055 * Math.sin(airPhase + 2.5);
    rig.body.rotation.set((1 - rise) * (-.10 * crouch + .16 * leap) + rise * flapPitch, 0, rise * .02 * Math.sin(airPhase));
    for (const wing of rig.wings) applyWing(wing, {
      extension, flap, elbowFlex: .22 * Math.max(0, -Math.sin(airPhase)) * rise, primarySpread: .2 + .3 * Math.max(0, Math.sin(airPhase)) * rise,
      primaryTwist: -.4 * Math.max(0, -Math.sin(airPhase)) * rise,
    });
    const tuck = smooth((t - 1.15) / .75);
    const dangle = smooth((t - .45) / .35) * (1 - tuck);
    for (const leg of rig.legs) applyLeg(leg, { crouch, trail: dangle, curl: .1 * dangle + .9 * tuck, tuck });
    if (t < .58) { rig.root.updateMatrixWorld(true); plantRoot(rig, standY); }
    applyTail(rig, lerp(.22, .26, rise), (1 - rise) * .10 + rise * (-.05 + .045 * Math.sin(airPhase + 1.3)), 0);
    applyNeck(rig, 0, (1 - rise) * .10 - rise * .045 * Math.sin(airPhase + 2.5), 0);
  } else if (clip === 'landing') {
    const approach = smooth((t - .18) / 1.02);
    const flare = windowed(t, .92, 1.12, 1.34, 1.54);
    const touch = smooth((t - 1.16) / .2);
    const absorb = windowed(t, 1.26, 1.40, 1.52, 1.78);
    const fold = smooth((t - 1.55) / .95);
    const settle = smooth((t - 2.55) / .55);
    const airborne = 1 - touch;
    rig.root.position.y = lerp(2.15, standY + .06, approach);
    rig.root.position.z = -.25 * approach * airborne;
    const pitch = lerp(.14, .20, flare) - .05 * absorb;
    // Final second: settle every channel onto the Idle clip's exact first frame.
    const mix = (landing: number, idle: number) => lerp(landing, idle, settle);
    rig.body.rotation.set(mix(pitch, .03), 0, mix(.03 * Math.sin(2 * Math.PI * t / 2.4) * airborne, .022 * Math.sin(1)));
    const flap = lerp(.05, .85, flare) * (1 - fold) + .15 * fold + .05 * Math.sin(2 * Math.PI * 1.2 * t) * airborne;
    for (const wing of rig.wings) applyWing(wing, {
      extension: mix(1 - fold * .96, .03), flap: mix(flap, .015 * Math.sin(2)),
      dihedral: mix(.10 + .18 * flare + .35 * absorb * (1 - fold), 0), cup: mix(.45 + .35 * flare, 0),
      elbowFlex: mix(.30 * flare + .12, 0), handFlex: mix(.35 * flare, 0),
      primarySpread: mix(.45 + .45 * flare - .3 * fold, .04), alula: mix(flare, 0),
    });
    const reach = approach * (1 - absorb) + .15 * absorb;
    for (const leg of rig.legs) applyLeg(leg, {
      reach: mix(reach * .9, 0), spread: mix(flare, 0),
      curl: mix(-.15 * flare + .2 * absorb, .10), crouch: mix(.5 * absorb, .05),
    });
    if (t > 1.16) { rig.root.updateMatrixWorld(true); plantRoot(rig, standY); }
    applyTail(rig, mix(lerp(.5, .88, flare) - .7 * fold, .10), mix(lerp(.10, .16, flare), .05), mix(.04 * Math.sin(2 * Math.PI * t / 2.4) * airborne, .05 * Math.sin(2)));
    applyNeck(rig, mix(.12 * Math.sin(2 * Math.PI * t / 2.0) * airborne, 0), mix(-pitch * .75, -.04), 0);
  } else if (clip === 'screech') {
    const call1 = windowed(t, .55, .72, 1.16, 1.42);
    const call2 = windowed(t, 1.95, 2.10, 2.42, 2.62);
    const gape = Math.max(call1, .75 * call2) * (1 + .12 * Math.sin(2 * Math.PI * 9 * t) * call1);
    rig.root.position.y = standY + .018 * (call1 + .7 * call2);
    rig.body.rotation.set(-.05 * (call1 + .6 * call2), 0, .015 * Math.sin(2 * Math.PI * t / 3.5));
    rig.jaw.rotation.x = .52 * gape;
    applyNeck(rig, .10 * Math.sin(2 * Math.PI * t / 3.5), -.34 * (call1 + .65 * call2) + .04 * Math.sin(2 * Math.PI * t / 3.5 + 1), 0);
    for (const wing of rig.wings) applyWing(wing, { extension: .03, flap: .02 * Math.sin(2 * Math.PI * t / 3.1), primarySpread: .04 });
    applyTail(rig, .10 + .30 * (call1 + .6 * call2), -.16 * (call1 + .6 * call2), .03 * Math.sin(2 * Math.PI * t / 3.5 + 2));
    for (const leg of rig.legs) applyLeg(leg, { crouch: .10 * (call1 + .5 * call2), curl: .12 });
  } else if (clip === 'headTurn') {
    const turn = smooth((t - .30) / 1.15) * (1 - smooth((t - 2.30) / .95));
    const glance = windowed(t, 3.05, 3.30, 3.55, 3.85) * .35;
    const yaw = turn * 2.62 + glance;
    const jitter = .015 * Math.sin(2 * Math.PI * 6 * t) * turn;
    rig.root.position.y = standY;
    rig.body.rotation.set(.04, .05 * Math.sin(2 * Math.PI * t / 4), .02 * Math.sin(2 * Math.PI * t / 4 + 1));
    applyNeck(rig, yaw + jitter, -.05 + .06 * turn, -.04 * Math.sin(2 * Math.PI * t / 4 + 1), -turn * .55);
    rig.jaw.rotation.x = .02 * windowed(t, 1.0, 1.2, 1.35, 1.55);
    for (const wing of rig.wings) applyWing(wing, { extension: .03, primarySpread: .04 });
    applyTail(rig, .12, .04, .05 * Math.sin(2 * Math.PI * t / 4 + 1), .04);
    for (const leg of rig.legs) applyLeg(leg, { crouch: .05, curl: .10 });
  } else { // idle
    const ruffle = windowed(t, 4.55, 4.72, 4.95, 5.25);
    const shake = Math.sin(2 * Math.PI * 8 * t) * ruffle;
    const w = (k: number) => 2 * Math.PI * k * t / 8;
    rig.root.position.y = standY + .004 * Math.sin(w(1));
    rig.body.rotation.set(.03 + .012 * Math.sin(w(2)), .035 * Math.sin(w(1)), .022 * Math.sin(w(2) + 1) + .045 * shake);
    applyNeck(rig, .5 * Math.sin(w(1)) + .28 * Math.sin(w(3)), -.04 + .05 * Math.sin(w(2) + .5), -.02 * Math.sin(w(2) + 1));
    rig.jaw.rotation.x = .03 * windowed(t, 2.2, 2.35, 2.5, 2.7);
    for (const wing of rig.wings) applyWing(wing, { extension: .03 + .04 * ruffle, flap: .015 * Math.sin(w(2) + 2) + .05 * shake, primarySpread: .04 + .25 * ruffle });
    applyTail(rig, .10 + .38 * ruffle, .05 - .06 * ruffle, .05 * Math.sin(w(1) + 2) + .06 * shake, .04);
    for (const leg of rig.legs) applyLeg(leg, { crouch: .05 + .01 * Math.sin(w(1)), curl: .10 });
  }
  rig.nodes.forEach(n => n.quaternion.normalize());
  rig.root.updateMatrixWorld(true);
}

/** Bake every animated node (constant channels included) into portable clips. */
export function bakeClips(rig: EagleRig, fps = 60): THREE.AnimationClip[] {
  const configs: { clip: ClipName; name: string; rootMotion?: boolean; rate?: number }[] = [
    { clip: 'idle', name: 'Idle' }, { clip: 'walk', name: 'Walk_in_place' },
    { clip: 'flap', name: 'Flap', rate: 120 }, { clip: 'glide', name: 'Glide' },
    { clip: 'takeoff', name: 'Take_off', rate: 120 }, { clip: 'landing', name: 'Landing', rate: 120 },
    { clip: 'screech', name: 'Screech' }, { clip: 'headTurn', name: 'Head_turn' },
    { clip: 'walk', name: 'Walk_root_motion', rootMotion: true },
  ];
  const clips: THREE.AnimationClip[] = [];
  for (const config of configs) {
    const duration = CLIPS[config.clip].duration;
    const steps = Math.round(duration * (config.rate ?? fps));
    const times: number[] = [];
    const positions = rig.nodes.map(() => [] as number[]), quaternions = rig.nodes.map(() => [] as number[]);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps * duration; times.push(t);
      poseEagle(rig, config.clip, t, config.rootMotion);
      rig.nodes.forEach((node, j) => { positions[j].push(...node.position.toArray()); quaternions[j].push(...node.quaternion.toArray()); });
    }
    const tracks: THREE.KeyframeTrack[] = [];
    rig.nodes.forEach((node, i) => {
      tracks.push(new THREE.VectorKeyframeTrack(`${node.name}.position`, times, positions[i]));
      tracks.push(new THREE.QuaternionKeyframeTrack(`${node.name}.quaternion`, times, quaternions[i]));
    });
    clips.push(new THREE.AnimationClip(config.name, duration, tracks).optimize());
  }
  poseEagle(rig, 'idle', 0);
  return clips;
}

export function clipPhase(clip: ClipName, time: number): string {
  if (clip === 'flap') return Math.sin(time * FLAP_HZ * Math.PI * 2 - .22) > 0 ? 'Downstroke' : 'Upstroke';
  if (clip === 'takeoff') return time < .42 ? 'Crouch' : time < .82 ? 'Leap & unfold' : time < 2.0 ? 'First beats' : 'Climb';
  if (clip === 'landing') return time < .8 ? 'Approach' : time < 1.2 ? 'Flare' : time < 1.6 ? 'Touch & absorb' : time < 2.6 ? 'Fold wings' : 'Settle';
  if (clip === 'walk') return Math.sin(time / CLIPS.walk.duration * Math.PI * 2) > 0 ? 'Right step' : 'Left step';
  if (clip === 'screech') return time < .55 ? 'Inhale' : time < 1.42 ? 'First cry' : time < 1.95 ? 'Recover' : time < 2.62 ? 'Second cry' : 'Settle';
  if (clip === 'headTurn') return time < .3 ? 'Alert' : time < 2.3 ? 'Look back' : time < 3.05 ? 'Return' : 'Glance';
  return 'Scanning';
}
