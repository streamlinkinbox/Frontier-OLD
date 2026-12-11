import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createScorpion } from '../src/model/scorpion';
import { TargetController } from '../src/model/TargetController';
import { createTargetPlan, poseTargetAction, measureTargetContact, DEFAULT_TARGET, TARGET_PRESETS, TARGET_CONTACT_TIME, TARGET_DURATION, TARGET_COMMIT_TIME, TARGET_ACTION_RATE, targetPresets, pincerJointSafety, type TargetKind } from '../src/model/targeting';
import { FIXED_CONTACT, MOVING_CONTACT, jawAngleForRadius, jawContacts } from '../src/model/contact-landmarks';
import type { V3 } from '../src/model/geometry';

const rig = createScorpion();
const near = (a: number, b: number, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, `${a} differs from ${b}`);

test('jaw contact landmarks are the actual fixed and moving tooth locations', () => {
  for (const p of rig.pedipalps) {
    const suffix = p.side < 0 ? 'L' : 'R';
    const a = rig.root.getObjectByName(`Fixed_contact_${suffix}`)!, b = rig.root.getObjectByName(`Moving_contact_${suffix}`)!;
    assert.equal(a.parent, p.hand); assert.equal(b.parent, p.finger);
    near(a.position.distanceTo(FIXED_CONTACT), 0); near(b.position.distanceTo(MOVING_CONTACT), 0);
  }
});

test('closure adapts to target diameter rather than clipping through the object', () => {
  let previous = 1;
  for (const radius of [.05, .10, .16, .21, .25]) {
    const angle = jawAngleForRadius(radius); assert.ok(angle >= -.82 && angle <= 0);
    near(jawContacts(angle).gap, radius * 2); assert.ok(angle < previous); previous = angle;
  }
});

test('both tools hit left, front and right objects using their real material points', () => {
  for (const kind of ['pinch', 'sting'] as TargetKind[]) for (const position of Object.values(targetPresets(kind))) {
    const plan = createTargetPlan(rig, { ...DEFAULT_TARGET, kind, position: [...position] });
    assert.ok(plan.reachable, `${kind} ${position}: ${plan.reason}`);
    poseTargetAction(rig, plan, TARGET_CONTACT_TIME[kind]);
    const measured = measureTargetContact(rig, plan, position);
    assert.ok(measured.hit); assert.ok(measured.error * 20 < .05, `contact error ${measured.error * 20} mm`);
    if (kind === 'sting') assert.ok(measured.alignment > .995);
  }
});

test('pincer choice is explicit; auto selects the target side and the other finger stays open', () => {
  for (const side of ['left', 'right'] as const) {
    const plan = createTargetPlan(rig, { ...DEFAULT_TARGET, kind: 'pinch', position: [...targetPresets('pinch')[side]], claw: side });
    assert.equal(plan.side, side === 'left' ? -1 : 1); poseTargetAction(rig, plan, TARGET_CONTACT_TIME.pinch + .025);
    const active = rig.pedipalps.find(p => p.side === plan.side)!, passive = rig.pedipalps.find(p => p.side !== plan.side)!;
    near(active.finger.rotation.y, jawAngleForRadius(DEFAULT_TARGET.radius)); near(passive.finger.rotation.y, -.29);
  }
});

test('a grid of reachable target locations is solved, not just three canned presets', () => {
  let count = 0;
  for (const kind of ['pinch', 'sting'] as TargetKind[]) for (const x of [-1.6, -.75, 0, .8, 1.6]) for (const y of (kind === 'pinch' ? [.75, 1.0] : [1.30, 1.65])) for (const z of (kind === 'pinch' ? [3.05, 3.35] : [1.8, 2.1])) {
    const position: V3 = [x, y, z];
    const plan = createTargetPlan(rig, { ...DEFAULT_TARGET, kind, position });
    if (!plan.reachable) continue;
    count++; poseTargetAction(rig, plan, TARGET_CONTACT_TIME[kind]);
    const contact = measureTargetContact(rig, plan, position);
    assert.ok(contact.hit, `${kind} ${position} failed contact`);
    assert.ok(contact.error < .012);
  }
  assert.ok(count >= 32, `${count} of the 40 grid cases reachable`);
});

test('the shaft clears the actual dorsal surfaces during left and right directed stings', () => {
  const surfaces: THREE.Mesh[] = [];
  rig.root.traverse(o => { if (o instanceof THREE.Mesh && (o.material === rig.materials.tergite || (o.parent?.name === 'Prosoma' && o.material === rig.materials.shell))) surfaces.push(o); });
  const ray = new THREE.Raycaster();
  for (const position of Object.values(TARGET_PRESETS)) {
    const plan = createTargetPlan(rig, { ...DEFAULT_TARGET, kind: 'sting', position: [...position] });
    for (let f = 0; f <= 120; f += 4) {
      poseTargetAction(rig, plan, f / (60 * TARGET_ACTION_RATE));
      for (let i = 1; i <= 4; i++) for (const fraction of [.35, .7]) {
        const p = rig.tail[i].localToWorld(new THREE.Vector3(0, 0, [.60, .70, .79, .87, .97][i] * fraction));
        if (rig.body.worldToLocal(p.clone()).z < -1.96) continue;
        ray.set(new THREE.Vector3(p.x, 6, p.z), new THREE.Vector3(0, -1, 0));
        const hit = ray.intersectObjects(surfaces, false)[0]; if (!hit) continue;
        assert.ok(p.y - [.245, .26, .252, .235, .204][i] * .90 > hit.point.y + .01, `torso clearance at ${position}, t=${f / 60}, part ${i}`);
      }
    }
  }
});

test('live aiming preserves feet, link lengths and the telson joint instead of stretching the rig', () => {
  for (const kind of ['pinch', 'sting'] as TargetKind[]) for (const position of Object.values(targetPresets(kind))) {
    const plan = createTargetPlan(rig, { ...DEFAULT_TARGET, kind, position: [...position] });
    for (const time of [0, .45, .72, .82, 1.15, 1.9]) {
      poseTargetAction(rig, plan, time / TARGET_ACTION_RATE);
      for (const leg of rig.legs) {
        const target = leg.foot.clone(); if (leg.index < 2) { target.x += leg.side * .065; target.z += .035; }
        near(target.distanceTo(leg.tip.getWorldPosition(new THREE.Vector3())), 0);
      }
      if (kind === 'pinch') assert.ok(pincerJointSafety(rig, plan.side).safe, 'pincer joint limits throughout the action');
      for (const p of rig.pedipalps) {
        near(p.femur.getWorldPosition(new THREE.Vector3()).distanceTo(p.patella.getWorldPosition(new THREE.Vector3())), .86);
        near(p.patella.getWorldPosition(new THREE.Vector3()).distanceTo(p.hand.getWorldPosition(new THREE.Vector3())), .84);
      }
      for (let i = 0; i < 4; i++) near(rig.tail[i].getWorldPosition(new THREE.Vector3()).distanceTo(rig.tail[i + 1].getWorldPosition(new THREE.Vector3())), [.60, .70, .79, .87][i]);
      rig.nodes.forEach(n => { near(Math.abs(n.scale.x), 1); near(n.scale.y, 1); near(n.scale.z, 1); near(n.quaternion.length(), 1); });
    }
  }
});

test('the sting is a short directed stroke with terminal rotation, not a large recovery loop', () => {
  const plan = createTargetPlan(rig, { ...DEFAULT_TARGET, kind: 'sting' });
  poseTargetAction(rig, plan, 0);
  const ready = rig.stingTip.getWorldPosition(new THREE.Vector3()), q = rig.telson.quaternion.clone();
  poseTargetAction(rig, plan, TARGET_CONTACT_TIME.sting); const contact = rig.stingTip.getWorldPosition(new THREE.Vector3());
  assert.ok(ready.distanceTo(contact) > .25 && ready.distanceTo(contact) < .34);
  assert.ok(q.angleTo(rig.telson.quaternion) > .10, 'the telson joint must rotate');
  poseTargetAction(rig, plan, 1.22 / TARGET_ACTION_RATE); near(ready.distanceTo(rig.stingTip.getWorldPosition(new THREE.Vector3())), 0, .001);
  for (let f = 0; f <= 120; f++) { poseTargetAction(rig, plan, f / (60 * TARGET_ACTION_RATE)); assert.ok(rig.stingTip.getWorldPosition(new THREE.Vector3()).distanceTo(contact) < .34); }
});

test('a close target cannot force an accurate but retroflexed pincer wrist', () => {
  const plan = createTargetPlan(rig, { ...DEFAULT_TARGET, kind: 'pinch', position: [...TARGET_PRESETS.right] });
  assert.equal(plan.reachable, false); assert.match(plan.reason, /wrist|forward|reach/);
});

test('normal-speed target actions are twice as fast without losing contact events', () => {
  near(TARGET_DURATION.sting, 1.0); near(TARGET_DURATION.pinch, 1.05);
  near(TARGET_CONTACT_TIME.sting, .41); near(TARGET_CONTACT_TIME.pinch, .36);
  for (const kind of ['pinch', 'sting'] as TargetKind[]) {
    const c = new TargetController(rig, { ...DEFAULT_TARGET, kind, position: [...targetPresets(kind).right] });
    c.attack(); c.advance(TARGET_CONTACT_TIME[kind] - .01); assert.equal(c.feedback().result, null);
    c.advance(.03); assert.equal(c.feedback().result, 'hit');
    c.advance(TARGET_DURATION[kind]); assert.equal(c.feedback().busy, false);
  }
});

test('out-of-range and body-overlapping targets are reported and cannot trigger an attack', () => {
  for (const position of [[0, .8, .5], [0, 1, 9], [7, 1, 2]] as V3[]) {
    const controller = new TargetController(rig, { ...DEFAULT_TARGET, position });
    assert.equal(controller.plan.reachable, false); assert.ok(controller.feedback().reason.length > 0); assert.equal(controller.attack(), false);
  }
});

test('controller retargets during aiming, then commits; a moved object produces a measured miss', () => {
  const controller = new TargetController(rig, { ...DEFAULT_TARGET, position: [...TARGET_PRESETS.left] });
  assert.ok(controller.attack()); controller.advance(TARGET_COMMIT_TIME.sting * .25);
  controller.setSettings({ ...controller.settings, position: [...TARGET_PRESETS.right] });
  assert.deepEqual(controller.action!.plan.settings.position, TARGET_PRESETS.right);
  controller.advance(TARGET_COMMIT_TIME.sting * .75 + .01); assert.equal(controller.feedback().committed, true);
  controller.setSettings({ ...controller.settings, position: [...TARGET_PRESETS.left] });
  assert.deepEqual(controller.action!.plan.settings.position, TARGET_PRESETS.right);
  controller.advance(TARGET_CONTACT_TIME.sting - controller.action!.time + .03); assert.equal(controller.feedback().result, 'miss'); assert.ok(controller.feedback().errorMm! > 20);
  controller.advance(3); assert.equal(controller.feedback().busy, false); assert.deepEqual(controller.plan.settings.position, TARGET_PRESETS.left);
});

test('contact scoring survives a frame that skips over impact, and a new target clears the old hit', () => {
  for (const kind of ['pinch', 'sting'] as TargetKind[]) {
    const controller = new TargetController(rig, { ...DEFAULT_TARGET, kind, position: [...targetPresets(kind).right] });
    assert.ok(controller.attack()); controller.advance(1.5);
    assert.equal(controller.feedback().result, 'hit'); assert.ok(controller.feedback().errorMm! < .05);
    controller.advance(2); controller.setSettings({ ...controller.settings, position: [...TARGET_PRESETS.left] });
    assert.equal(controller.feedback().result, null);
  }
});

test('target takes are deterministic when scrubbed and return to their armed pose', () => {
  for (const kind of ['pinch', 'sting'] as TargetKind[]) {
    const plan = createTargetPlan(rig, { ...DEFAULT_TARGET, kind, position: [...targetPresets(kind).right] });
    poseTargetAction(rig, plan, 0); const first = rig.nodes.map(n => n.quaternion.clone());
    poseTargetAction(rig, plan, TARGET_DURATION[kind]); rig.nodes.forEach((n, i) => near(n.quaternion.angleTo(first[i]), 0, 1e-6));
    poseTargetAction(rig, plan, TARGET_CONTACT_TIME[kind]); const sample = rig.nodes.map(n => n.quaternion.clone());
    poseTargetAction(rig, plan, 1.75); poseTargetAction(rig, plan, .1); poseTargetAction(rig, plan, TARGET_CONTACT_TIME[kind]);
    rig.nodes.forEach((n, i) => near(n.quaternion.angleTo(sample[i]), 0, 1e-6));
  }
});

after(() => { const gs = new Set<THREE.BufferGeometry>(); rig.root.traverse(o => { if (o instanceof THREE.Mesh) gs.add(o.geometry); }); gs.forEach(g => g.dispose()); Object.values(rig.materials).forEach(m => m.dispose()); });
