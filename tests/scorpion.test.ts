import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createScorpion } from '../src/model/scorpion';
import { bakeClips, footCycle, GAIT, MOTIONS, poseScorpion, WALK_SPEED, type MotionName } from '../src/model/motion';
import { carapaceSurface, CARAPACE_LENGTH } from '../src/model/prosoma';
import { TERGITE_OVERLAP } from '../src/model/mesosoma';

const rig = createScorpion();
const near = (a: number, b: number, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, `${a} differs from ${b}`);

test('eight seven-podomere walking legs attach to the prosoma', () => {
  assert.equal(rig.legs.length, 8);
  for (const leg of rig.legs) {
    assert.equal(leg.links.length, 7); assert.ok(leg.hip.z >= -.2 && leg.hip.z <= 1.38);
    assert.equal(leg.links[0].parent, rig.body);
    for (let i = 1; i < leg.links.length; i++) assert.equal(leg.links[i].parent, leg.links[i - 1]);
  }
});

test('seven articulated dorsal shells, a posterior socket, five metasomal segments and a separate telson', () => {
  assert.equal(rig.mesosoma.segments.length, 7);
  for (let i = 0; i < 7; i++) {
    const segment = rig.mesosoma.segments[i];
    assert.equal(segment.node.parent, i ? rig.mesosoma.segments[i - 1].node : rig.mesosoma.root);
    near(segment.length - segment.advance, TERGITE_OVERLAP);
    const plate = segment.node.children.find(o => o instanceof THREE.Mesh && o.material === rig.materials.tergite) as THREE.Mesh;
    assert.ok(plate.geometry.hasAttribute('color')); plate.geometry.computeBoundingBox();
    assert.ok(plate.geometry.boundingBox!.min.y > -.14, 'dorsal shells must not become circumferential rings');
    if (i > 0 && i < 6) {
      const centre = segment.dorsal(.5, .5).y;
      const chord = (segment.dorsal(.10, .5).y + segment.dorsal(.88, .5).y) / 2;
      assert.ok(centre - chord < .021, 'no inflated ridge through the middle of a plate');
    }
  }
  assert.equal(rig.tail.length, 5); assert.equal(rig.tail[0].parent, rig.mesosoma.socket);
  for (let i = 1; i < 5; i++) assert.equal(rig.tail[i].parent, rig.tail[i - 1]);
  assert.equal(rig.telson.parent, rig.tail[4]); assert.equal(rig.stingTip.parent, rig.telson);
  assert.ok(rig.root.getObjectByName('Pecten_L')); assert.ok(rig.root.getObjectByName('Pecten_R'));
});

test('the head has a real anterior notch and surface-mounted median and lateral eyes', () => {
  const centre = carapaceSurface(1, .25), side = carapaceSurface(1, .07);
  assert.ok(centre.z < side.z - .075, 'the frontal notch must be geometry, not a painted stripe');
  assert.ok(centre.z < CARAPACE_LENGTH - .08);
  for (const side of ['L', 'R']) {
    assert.ok(rig.root.getObjectByName(`Median_eye_${side}`));
    for (let i = 1; i <= 3; i++) assert.ok(rig.root.getObjectByName(`Lateral_eye_${side}_${i}`));
  }
  const left = rig.root.getObjectByName('Median_eye_L')!, right = rig.root.getObjectByName('Median_eye_R')!;
  near(Math.abs(left.position.x), Math.abs(right.position.x), .001);
  assert.ok(left.position.y > .30 && left.position.y < .43);
});

test('head and abdomen use separate high-resolution dielectric PBR skin atlases', () => {
  for (const material of [rig.materials.shell, rig.materials.tergite]) {
    assert.equal(material.metalness, 0);
    assert.equal(material.map!.colorSpace, THREE.SRGBColorSpace);
    assert.equal((material.map!.image as { width: number }).width, 1024);
    assert.equal((material.normalMap!.image as { width: number }).width, 1024);
    assert.equal((material.roughnessMap!.image as { width: number }).width, 1024);
    assert.equal(material.normalMap!.colorSpace, THREE.NoColorSpace);
  }
  assert.notEqual(rig.materials.shell.map, rig.materials.tergite.map);
  assert.notEqual(rig.materials.shell.normalMap, rig.materials.tergite.normalMap);
});

test('all geometry is finite, indexed and has unit tangents', () => {
  let triangles = 0;
  rig.root.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    const g = o.geometry;
    for (const attr of Object.values(g.attributes) as THREE.BufferAttribute[]) for (const v of attr.array) assert.ok(Number.isFinite(v));
    const vertices = g.getAttribute('position').count;
    assert.ok(g.index && g.index.count % 3 === 0);
    for (const i of g.index.array) assert.ok(i >= 0 && i < vertices);
    triangles += g.index.count / 3;
    if (g.hasAttribute('tangent')) {
      const tangent = g.getAttribute('tangent');
      for (let i = 0; i < tangent.count; i++) near(Math.hypot(tangent.getX(i), tangent.getY(i), tangent.getZ(i)), 1, 1e-5);
    }
  });
  assert.equal(triangles, rig.stats.triangles); assert.ok(triangles > 300000 && triangles < 700000);
});

test('IK reaches the prescribed walking contacts without changing podomere lengths', () => {
  for (let frame = 0; frame <= 108; frame++) {
    const time = frame / 60; poseScorpion(rig, 'walk', time); let support = 0;
    for (const leg of rig.legs) {
      const cycle = footCycle(time, leg.index, leg.side), target = leg.foot.clone(); target.z += cycle.z; target.y += cycle.y;
      if (!cycle.stance) target.x += leg.side * .025 * Math.sin((cycle.phase - GAIT.duty) / (1 - GAIT.duty) * Math.PI);
      if (cycle.stance) support++;
      near(leg.tip.getWorldPosition(new THREE.Vector3()).distanceTo(target), 0);
      for (let i = 0; i < leg.links.length - 1; i++) near(leg.links[i].getWorldPosition(new THREE.Vector3()).distanceTo(leg.links[i + 1].getWorldPosition(new THREE.Vector3())), leg.lengths[i]);
    }
    assert.ok(support >= 4);
  }
});

test('stance feet remain fixed in the root-motion walk', () => {
  for (const leg of rig.legs) for (let f = 0; f < 106; f += 2) {
    const a = f / 60, b = (f + 1) / 60, c1 = footCycle(a, leg.index, leg.side), c2 = footCycle(b, leg.index, leg.side);
    if (!c1.stance || !c2.stance || c2.phase < c1.phase) continue;
    poseScorpion(rig, 'walk', a, true); const start = leg.tip.getWorldPosition(new THREE.Vector3());
    poseScorpion(rig, 'walk', b, true); near(start.distanceTo(leg.tip.getWorldPosition(new THREE.Vector3())), 0);
  }
});

test('all four in-place clips have matching loop endpoints', () => {
  for (const motion of Object.keys(MOTIONS) as MotionName[]) {
    poseScorpion(rig, motion, 0); const start = rig.nodes.map(n => ({ p: n.position.clone(), q: n.quaternion.clone() }));
    poseScorpion(rig, motion, MOTIONS[motion].duration);
    rig.nodes.forEach((node, i) => { near(node.position.distanceTo(start[i].p), 0); near(1 - Math.abs(node.quaternion.dot(start[i].q)), 0); near(node.quaternion.length(), 1); });
  }
});

test('nine baked clips include target examples and preserve constant armed-pose bindings', () => {
  const clips = bakeClips(rig);
  assert.deepEqual(clips.map(c => c.name), ['Idle', 'Walk_in_place', 'Pincer_attack', 'Directed_sting', 'Walk_root_motion', 'Pincer_left_target', 'Pincer_right_target', 'Sting_left_target', 'Sting_right_target']);
  const names = new Set(rig.nodes.map(n => n.name)); assert.equal(names.size, rig.nodes.length);
  for (const clip of clips) {
    assert.ok(clip.validate()); assert.equal(clip.tracks.length, rig.nodes.length * 2);
    for (const track of clip.tracks) {
      const [name, property] = track.name.split('.'); assert.ok(names.has(name));
      for (const value of track.values) assert.ok(Number.isFinite(value));
      if (property === 'quaternion') for (let i = 0; i < track.values.length; i += 4) near(Math.hypot(...track.values.slice(i, i + 4)), 1, 1e-5);
    }
  }
  const root = clips[4].tracks.find(t => t.name === 'Pandinus_imperator.position')!;
  near(root.values.at(-1)!, WALK_SPEED * GAIT.period);
});

after(() => {
  const geometries = new Set<THREE.BufferGeometry>(); rig.root.traverse(o => { if (o instanceof THREE.Mesh) geometries.add(o.geometry); });
  geometries.forEach(g => g.dispose()); Object.values(rig.materials).forEach(m => m.dispose());
});
