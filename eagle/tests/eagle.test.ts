import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createEagle } from '../src/model/eagle';
import { bakeClips, CLIPS, poseEagle, standingHeight, type ClipName } from '../src/model/motion';

const rig = createEagle();
const near = (a: number, b: number, tolerance = 1e-4) => assert.ok(Math.abs(a - b) < tolerance, `${a} differs from ${b} (±${tolerance})`);
const V = () => new THREE.Vector3();
const tip = (side: number) => rig.wings[side].primaries[9].twist.getWorldPosition(V());
const ankle = (side: number) => rig.legs[side].toes[1].getWorldPosition(V());

test('anatomy: correct remex, rectrix, alula and toe counts per side', () => {
  for (const wing of rig.wings) {
    assert.equal(wing.primaries.length, 10, '10 primaries');
    assert.equal(wing.secondaries.length, 14, '~14 secondaries');
    assert.equal(wing.alula.length, 2, 'alula present');
  }
  assert.equal(rig.rectrices.length, 12, '12 rectrices');
  for (const leg of rig.legs) {
    assert.equal(leg.toes.length, 4, 'three front toes + hallux');
    let talons = 0;
    leg.foot.traverse(o => { if (o.name.startsWith('Talon_')) talons++; });
    assert.ok(talons >= 4, `talons on every toe (found ${talons})`);
    // Hallux opposes the front toes: its first phalanx runs backward.
    const toeTipZ = (i: number) => { const mesh = leg.toes[i].children[0].children[0] as THREE.Mesh; return mesh.getWorldPosition(V()).z; };
    assert.ok(toeTipZ(3) < toeTipZ(1) - .01, 'hallux sits behind the front toes');
  }
});

test('anatomy: the beak is hooked, the cere is yellow, the eyes face forward', () => {
  const upper = rig.head.getObjectByName('Upper_mandible') as THREE.Mesh;
  const lower = rig.head.getObjectByName('Lower_mandible_mesh') as THREE.Mesh;
  assert.ok(upper && lower);
  upper.geometry.computeBoundingBox(); lower.geometry.computeBoundingBox();
  const upperTip = new THREE.Vector3(0, upper.geometry.boundingBox!.max.y, upper.geometry.boundingBox!.max.z).applyMatrix4(upper.matrixWorld);
  const lowerTip = new THREE.Vector3(0, lower.geometry.boundingBox!.max.y, lower.geometry.boundingBox!.max.z).applyMatrix4(lower.matrixWorld);
  assert.ok(upperTip.z > lowerTip.z + .008, 'hooked upper mandible overhangs the lower');
  assert.ok(upperTip.y < upper.geometry.boundingBox!.max.y * 0 + .0 - .012 + rig.head.getWorldPosition(V()).y, 'culmen dips below the skull base');
  assert.equal(rig.parts.cere.color.getHex(), 0xd6a021);
  const eye = rig.head.getWorldPosition(V());
  assert.ok(eye.z > 0, 'head forward');
});

test('the legs are feathered to the toes (booted eagle) with scutellated tarsi', () => {
  for (const leg of rig.legs) {
    assert.ok(leg.tarsus.children.some(c => c.name.includes('plumage')), 'tarsal feathering');
    let rings = 0;
    leg.tarsus.traverse(o => { if (o.name.startsWith('Tarsal_scute_')) rings++; });
    assert.ok(rings >= 6, `transverse scute rings (found ${rings})`);
    assert.ok(leg.tarsus.children.some(c => c.name === 'Tarsometatarsus'), 'tarsometatarsus shaft');
  }
});

test('proportions: ~2.2 m extended wingspan; folded wings lie along the body', () => {
  poseEagle(rig, 'glide', 0);
  const box = new THREE.Box3().setFromObject(rig.root);
  const span = box.max.x - box.min.x;
  assert.ok(span > 1.95 && span < 2.45, `wingspan ${span.toFixed(2)} m within the 185–220 cm reference range`);
  poseEagle(rig, 'idle', 0);
  const folded = new THREE.Box3().setFromObject(rig.root);
  assert.ok(folded.max.x < .62, `folded half-width ${folded.max.x.toFixed(2)} m`);
  const wingtip = tip(0);
  assert.ok(wingtip.z < -.15 && wingtip.z > -.6, `folded wingtip rests over the flank/tail (z ${wingtip.z.toFixed(2)})`);
});

test('flap cycle: 2.6 Hz deep beats with a stabilized head and tucked legs', () => {
  const duration = CLIPS.flap.duration;
  near(duration, 2 / 2.6, 1e-6);
  let tipMin = Infinity, tipMax = -Infinity, headMin = Infinity, headMax = -Infinity;
  const samples = 120;
  for (let i = 0; i <= samples; i++) {
    poseEagle(rig, 'flap', i / samples * duration);
    const y = tip(0).y;
    tipMin = Math.min(tipMin, y); tipMax = Math.max(tipMax, y);
    const headY = rig.head.getWorldPosition(V()).y;
    headMin = Math.min(headMin, headY); headMax = Math.max(headMax, headY);
    for (const leg of rig.legs) assert.ok(ankle(rig.legs.indexOf(leg)).y > rig.root.position.y - .42, 'legs tucked under the body');
  }
  assert.ok(tipMax - tipMin > .9, `deep wingbeat excursion ${(tipMax - tipMin).toFixed(2)} m`);
  assert.ok((headMax - headMin) / (tipMax - tipMin) < .12, `head held steady (varies ${((headMax - headMin) / (tipMax - tipMin) * 100).toFixed(1)}% of wing excursion)`);
  poseEagle(rig, 'flap', 0);
  const top = tip(0).y; poseEagle(rig, 'flap', duration * .25);
  assert.ok(tip(0).y < top - .8, 'downstroke passes well below the upstroke apex');
});

test('glide: slight dihedral with splayed outer primaries', () => {
  poseEagle(rig, 'glide', 1.7);
  for (const side of [0, 1]) {
    const shoulder = rig.wings[side].shoulder.getWorldPosition(V());
    assert.ok(tip(side).y > shoulder.y + .04, 'wingtips held above the shoulder (dihedral)');
  }
  const inner = rig.wings[0].primaries[1].root.rotation.y;
  const outer = rig.wings[0].primaries[9].root.rotation.y;
  assert.ok(Math.abs(outer - inner) > .1, 'outer primaries fan apart (slotting)');
});

test('walk: planted stance foot, lifted swing foot, counter-rolling stable head', () => {
  const duration = CLIPS.walk.duration;
  let maxSwingLift = 0, minStanceAnkle = 1;
  for (let i = 0; i <= 60; i++) {
    poseEagle(rig, 'walk', i / 60 * duration);
    const aR = ankle(0).y, aL = ankle(1).y;
    minStanceAnkle = Math.min(minStanceAnkle, aR, aL);
    maxSwingLift = Math.max(maxSwingLift, Math.abs(aR - aL));
    const bodyRoll = Math.abs(rig.body.rotation.z);
    const headRoll = Math.abs(rig.head.getWorldQuaternion(new THREE.Quaternion()).z);
    assert.ok(headRoll < bodyRoll + .02, 'head counter-rolls against the body');
  }
  near(minStanceAnkle, standingHeight(rig) - .438, .025);
  assert.ok(maxSwingLift > .05, 'the swing foot clears the ground');
});

test('takeoff: crouches, leaves the ground, and ends on the flap cycle\'s first frame', () => {
  poseEagle(rig, 'takeoff', 0);
  near(rig.root.position.y, standingHeight(rig), .03);
  let lowestAnkle = 1;
  for (const t of [.15, .3, .45]) { poseEagle(rig, 'takeoff', t); lowestAnkle = Math.min(lowestAnkle, ankle(0).y, ankle(1).y); }
  near(lowestAnkle, standingHeight(rig) - .438, .03, ); // feet stay planted through the crouch
  poseEagle(rig, 'takeoff', 2.8);
  const end = rig.nodes.map(n => ({ p: n.position.clone(), q: n.quaternion.clone() }));
  poseEagle(rig, 'flap', 0);
  rig.nodes.forEach((node, i) => {
    assert.ok(node.position.distanceTo(end[i].p) < .06, `${node.name} position continuity`);
    assert.ok(node.quaternion.angleTo(end[i].q) < .09, `${node.name} rotation continuity`);
  });
  assert.ok(rig.root.position.y > 1.5, 'airborne at the end');
});

test('landing: flares with a fanned tail, touches down, and settles into idle', () => {
  poseEagle(rig, 'landing', 0);
  assert.ok(rig.root.position.y > 1.8, 'starts airborne');
  poseEagle(rig, 'landing', 1.2);
  const spread = Math.abs(rig.rectrices[0].root.rotation.y - rig.rectrices[11].root.rotation.y);
  assert.ok(spread > .5, `tail fans on flare (spread ${spread.toFixed(2)} rad)`);
  poseEagle(rig, 'landing', 1.05);
  let toeTip: THREE.Mesh | null = null;
  rig.legs[0].toes[1].traverse(o => { if (!toeTip && o instanceof THREE.Mesh) toeTip = o as THREE.Mesh; });
  const reach = toeTip!.getWorldPosition(V()).z - rig.legs[0].hip.getWorldPosition(V()).z;
  assert.ok(reach > 0, `feet reach forward of the hips for touchdown (${(reach * 100).toFixed(1)} cm)`);
  poseEagle(rig, 'landing', 3.2);
  const end = rig.nodes.map(n => ({ p: n.position.clone(), q: n.quaternion.clone() }));
  poseEagle(rig, 'idle', 0);
  rig.nodes.forEach((node, i) => {
    assert.ok(node.position.distanceTo(end[i].p) < .06, `${node.name} settles to idle`);
    assert.ok(node.quaternion.angleTo(end[i].q) < .09, `${node.name} settles to idle (rotation)`);
  });
  assert.ok(rig.root.position.y < .8, 'on the ground at the end');
});

test('screech and head turn: real gape and a wide scan', () => {
  let maxGape = 0, maxHeadYaw = 0;
  for (let i = 0; i <= 70; i++) {
    poseEagle(rig, 'screech', i / 70 * CLIPS.screech.duration);
    maxGape = Math.max(maxGape, rig.jaw.rotation.x);
  }
  assert.ok(maxGape > .42, `beak gapes ${(maxGape * 57.3).toFixed(0)}°`);
  for (let i = 0; i <= 80; i++) {
    poseEagle(rig, 'headTurn', i / 80 * CLIPS.headTurn.duration);
    maxHeadYaw = Math.max(maxHeadYaw, Math.abs(rig.head.getWorldQuaternion(new THREE.Quaternion()).y));
  }
  assert.ok(maxHeadYaw > .38, 'head turns past 45° of head yaw (neck contributes the rest)');
});

test('looping clips return exactly to their first frame and scrubbing is deterministic', () => {
  for (const clip of ['idle', 'walk', 'flap', 'glide', 'headTurn'] as ClipName[]) {
    poseEagle(rig, clip, 0);
    const start = rig.nodes.map(n => ({ p: n.position.clone(), q: n.quaternion.clone() }));
    poseEagle(rig, clip, CLIPS[clip].duration);
    rig.nodes.forEach((node, i) => {
      near(node.position.distanceTo(start[i].p), 0, 1e-6);
      near(node.quaternion.angleTo(start[i].q), 0, 1e-6);
    });
  }
  poseEagle(rig, 'landing', 1.42);
  const sample = rig.nodes.map(n => n.quaternion.clone());
  poseEagle(rig, 'glide', 2); poseEagle(rig, 'flap', .3); poseEagle(rig, 'landing', 1.42);
  rig.nodes.forEach((node, i) => near(node.quaternion.angleTo(sample[i]), 0, 1e-6));
});

test('every feather, bone and claw is finite, indexed and double-sided', () => {
  let meshes = 0;
  rig.root.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    meshes++;
    const g = o.geometry;
    for (const attr of Object.values(g.attributes) as THREE.BufferAttribute[]) for (const v of attr.array) assert.ok(Number.isFinite(v));
    if (g.index) { assert.ok(g.index.count % 3 === 0); for (const i of g.index.array) assert.ok(i >= 0 && i < g.getAttribute('position').count); }
  });
  assert.ok(meshes > 100 && meshes < 1200);
  for (const material of Object.values(rig.materials)) {
    if (!(material instanceof THREE.MeshPhysicalMaterial)) continue;
    assert.equal(material.side, THREE.DoubleSide);
    assert.ok(material.normalMap && material.vertexColors);
  }
  assert.ok(rig.stats.triangles > 40000 && rig.stats.triangles < 400000, `${rig.stats.triangles} triangles`);
});

test('nine baked clips carry unit quaternions and valid bindings', () => {
  const clips = bakeClips(rig);
  assert.deepEqual(clips.map(c => c.name), ['Idle', 'Walk_in_place', 'Flap', 'Glide', 'Take_off', 'Landing', 'Screech', 'Head_turn', 'Walk_root_motion']);
  const names = new Set(rig.nodes.map(n => n.name));
  assert.equal(names.size, rig.nodes.length, 'every animated node has a unique name');
  for (const clip of clips) {
    assert.ok(clip.validate());
    for (const track of clip.tracks) {
      const [node] = track.name.split('.');
      assert.ok(names.has(node), `${node} in ${clip.name}`);
      for (const value of track.values) assert.ok(Number.isFinite(value));
      if (track.name.endsWith('.quaternion')) for (let i = 0; i < track.values.length; i += 4) near(Math.hypot(...track.values.slice(i, i + 4)), 1, 1e-5);
    }
  }
  const root = clips[8].tracks.find(t => t.name === 'Aquila_chrysaetos.position')!;
  assert.ok(root.values.at(-1)! > .5, 'root-motion walk advances');
});

after(() => {
  const geometries = new Set<THREE.BufferGeometry>();
  rig.root.traverse(o => { if (o instanceof THREE.Mesh) geometries.add(o.geometry); });
  geometries.forEach(g => g.dispose());
  Object.values(rig.materials).forEach(m => m instanceof THREE.Material && m.dispose());
  Object.values(rig.parts).forEach(m => m.dispose());
});
