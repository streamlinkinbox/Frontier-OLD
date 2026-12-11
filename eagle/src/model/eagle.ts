import * as THREE from 'three';
import { clamp, noise, profile, random, smooth } from './util';
import { createFeatherMaterials, featherGeometry, mergeStaticPlumage, type FeatherMaterials } from './feathers';

/** Adult golden eagle (Aquila chrysaetos), female-scale. Authoring units are
 * metres: ~2.2 m wingspan, ~0.85 m body+tail. +Z is forward, +Y up, X lateral.
 * Every feather is an authored 3D surface — no sprites, no alpha cards. */

export interface FlightFeather { root: THREE.Group; twist: THREE.Group; baseSweep: number; }
export interface WingRig {
  side: number;
  shoulder: THREE.Group; elbow: THREE.Group; wrist: THREE.Group; hand: THREE.Group;
  primaries: FlightFeather[];  // P1 (inner) … P10 (outer, fingered)
  secondaries: FlightFeather[]; // S1 (outer) … S14 (inner)
  alula: FlightFeather[];
}
export interface LegRig {
  side: number;
  hip: THREE.Group; knee: THREE.Group; tarsus: THREE.Group; foot: THREE.Group;
  toes: THREE.Group[];      // [II, III, IV, I-hallux] base joints
  toeSegs: THREE.Group[];   // first phalanx of each toe (curl joints)
}
export interface EagleRig {
  root: THREE.Group; body: THREE.Group;
  neck: THREE.Group[]; head: THREE.Group; jaw: THREE.Group;
  wings: WingRig[]; tailRoot: THREE.Group; rectrices: FlightFeather[]; legs: LegRig[];
  nodes: THREE.Object3D[];
  materials: FeatherMaterials;
  parts: { beak: THREE.MeshPhysicalMaterial; cere: THREE.MeshPhysicalMaterial; talon: THREE.MeshPhysicalMaterial; skin: THREE.MeshPhysicalMaterial; eye: THREE.MeshPhysicalMaterial; bodyBase: THREE.MeshStandardMaterial };
  stats: { triangles: number; vertices: number; feathers: number; parts: number; joints: number };
}

const group = (parent: THREE.Object3D, name: string, position: [number, number, number] = [0, 0, 0]) => {
  const g = new THREE.Group(); g.name = name; g.position.set(...position); parent.add(g); return g;
};
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// Shared vane profiles (fractions of feather length).
const PRIM_LEAD = [.03, .10, .16, .20, .21, .20, .17, .12, .07, .04];
const PRIM_TRAIL = [.05, .17, .25, .30, .32, .31, .28, .22, .13, .05];
const SEC_LEAD = [.06, .13, .16, .16, .15, .13, .10, .06];
const SEC_TRAIL = [.10, .22, .27, .28, .27, .24, .18, .10];
const TAIL_LEAD = [.05, .12, .15, .14, .10, .05];
const TAIL_TRAIL = [.09, .20, .25, .24, .18, .08];

/** A contour feather lying on a surface: +Z along the flow direction, +Y along
 * the surface normal, camber dipping toward the body. */
function addContourFeather(parent: THREE.Object3D, seed: number, position: THREE.Vector3, normal: THREE.Vector3, flow: THREE.Vector3, material: THREE.Material, length: number, base: number, tip: number, edge?: number, marbling = 0, droop = .06, sweep = .05) {
  const rand = random(seed);
  const z = flow.clone().normalize();
  const x = new THREE.Vector3().crossVectors(normal, z).normalize();
  const y = new THREE.Vector3().crossVectors(z, x).normalize();
  const root = new THREE.Group();
  root.position.copy(position);
  root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  root.rotateZ((rand() - .5) * .3);
  root.rotateY((rand() - .5) * .25);
  const geometry = featherGeometry({
    length: length * (.9 + rand() * .2), lead: [.05, .14, .16, .12, .05], trail: [.08, .2, .24, .18, .07],
    sweep: sweep + rand() * .04, droop: droop + rand() * .05, twist: (rand() - .5) * .2, camber: .16,
    baseColor: base, tipColor: tip, edgeColor: edge, marbling, seed, segments: 8, sides: 2, rachis: .0016,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `Feather_${parent.name}_${seed}`;
  mesh.applyMatrix4(root.matrix);
  mesh.castShadow = true; mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Body envelope the contour plumage is combed onto. */
function bodySurface(z: number, angle: number) {
  const s = clamp((0.30 - z) / 0.66);
  const w = profile([.105, .148, .163, .152, .118, .075], s);
  const h = profile([.105, .128, .138, .126, .098, .058], s);
  const cy = profile([.028, .018, .004, -.006, -.018, -.030], s);
  return V(Math.sin(angle) * w, cy + Math.cos(angle) * h, z);
}

function buildBodyPlumage(body: THREE.Group, m: FeatherMaterials, counter: { n: number }) {
  const seed = () => 91000 + counter.n++ * 37;
  const rows: [number, number, number, number, number][] = [
    // [zStart, zEnd, angleCenter, angleSpread, length]
    [.27, .18, Math.PI, 1.5, .052],   // upper mantle
    [.18, .06, Math.PI, 1.7, .065],   // mantle
    [.06, -.10, Math.PI, 1.8, .072],  // back
    [-.10, -.24, Math.PI, 1.5, .068], // rump
    [-.24, -.30, Math.PI, 1.2, .058], // undertail coverts region
    [.27, .14, 0, 1.4, .058],         // upper breast
    [.14, 0, 0, 1.6, .064],           // breast
    [0, -.14, 0, 1.6, .062],          // belly
    [-.14, -.26, 0, 1.3, .055],       // lower belly / vent
  ];
  for (const [z0, z1, centre, spread, length] of rows) {
    const steps = Math.max(3, Math.round(Math.abs(z0 - z1) / .043));
    for (let r = 0; r <= steps; r++) {
      const z = z0 + (z1 - z0) * r / steps;
      const cols = 11;
      for (let c = 0; c < cols; c++) {
        const angle = centre - spread / 2 + spread * c / (cols - 1) + (r % 2) * spread / cols * .5;
        const p = bodySurface(z, angle);
        const p2 = bodySurface(z - .012, angle);
        const normal = p.clone().sub(V(0, .01, p.z)).setY(0).normalize().lerp(V(0, Math.cos(angle) >= 0 ? 1 : -1, 0), .15).normalize();
        const flow = p2.clone().sub(p).normalize().lerp(V(0, 0, -1), .8).normalize();
        const dorsal = Math.cos(angle) > 0;
        const marbling = dorsal ? .12 : 0;
        addContourFeather(body, seed(), p, normal, flow, m.contour, length, dorsal ? 0x3a2b1b : 0x33241a, 0x241812, dorsal ? 0x584327 : 0x453018, marbling, .07);
      }
    }
  }
  // Scapular rows draping over the shoulder into the wing root.
  for (const side of [-1, 1]) for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) {
    const z = .20 - r * .045, angle = Math.PI - side * (.35 + c * .16);
    const p = bodySurface(z, angle);
    const normal = V(side * .55, .8, 0).normalize();
    addContourFeather(body, seed(), p.add(V(side * .012, .012, -.02 * c)), normal, V(side * .12, -.05, -1).normalize(), m.contour, .095, 0x3c2d1c, 0x281c12, 0x5c4526, .18, .1, .1);
  }
}

function buildNeckAndHead(body: THREE.Group, m: FeatherMaterials, parts: EagleRig['parts'], counter: { n: number }) {
  const neck: THREE.Group[] = [];
  let parent: THREE.Object3D = body;
  // 14 cervical vertebrae simplified to 6 animated joints — adequate for the
  // S-curve scans raptors perform, and honest about not simulating each vertebra.
  const offsets: [number, number, number][] = [[0, .052, .048], [0, .05, .05], [0, .044, .052], [0, .034, .054], [0, .022, .05], [0, .012, .044]];
  for (let i = 0; i < 6; i++) {
    const node = group(parent, `Neck_${i + 1}`, i ? offsets[i] : [.0, .06, .26]);
    neck.push(node); parent = node;
  }
  const head = group(parent, 'Head', [0, .008, .05]);
  // Skull: domed cranium merging into the beak, flat-topped like Aquila.
  const skullGeometry = new THREE.SphereGeometry(.052, 26, 20);
  skullGeometry.scale(.92, .95, 1.18);
  skullGeometry.translate(0, .004, .006);
  const skull = new THREE.Mesh(skullGeometry, m.contour);
  skull.name = 'Skull'; skull.userData.noMerge = true; skull.castShadow = true; head.add(skull);
  // Golden crown and nape hackles (the "golden" eagle), throat and cheek coverts.
  const seed = () => 77000 + counter.n++ * 41;
  for (let i = 0; i < 46; i++) {
    const a = i / 46 * Math.PI * 2;
    const onSkull = (r: number, lift: number) => V(Math.sin(a) * .05 * r, .012 + lift, .006 + Math.cos(a) * .055 * r * (Math.cos(a) > 0 ? 1.05 : .8));
    const p = onSkull(.8, .038 + Math.cos(a) * .012);
    const back = Math.cos(a) < 0;
    const normal = p.clone().sub(V(0, .01, .01)).normalize();
    addContourFeather(head, seed(), p, normal, V(Math.sin(a) * .2, .06, back ? -1 : .3).normalize(), m.nape, back ? .075 + Math.abs(Math.sin(a)) * .035 : .036, 0xa87c34, 0x6b4c1e, 0xd8b268, 0, .1, .16);
    if (back) { // elongated nape hackles streaming onto the neck
      addContourFeather(head, seed(), p.clone().add(V(0, -.008, -.03)), normal, V(Math.sin(a) * .25, -.04, -1).normalize(), m.nape, .10, 0xb8903e, 0x7a5824, 0xe0bc74, 0, .12, .2);
    }
  }
  for (let i = 0; i < 6; i++) { // dark loral/brow line — the fierce raptor glare
    const side = i % 2 === 0 ? 1 : -1;
    const p = V(side * (.036 - i * .001), .026 - i * .004, .052 + i * .006);
    addContourFeather(head, seed(), p, V(side * .5, .8, .2).normalize(), V(side * .3, -.1, 1).normalize(), m.contour, .03, 0x1e1610, 0x120c08, 0x1e1610, 0, .05);
  }
  // Beak: strongly hooked upper mandible with an overhanging tomial tip.
  const beak = parts.beak;
  const upper = new THREE.BufferGeometry();
  {
    const rings = 22, sides = 12;
    const width = [.0135, .0122, .0103, .0086, .007, .0056, .0044, .0033, .0024, .0016];
    const height = [.0115, .0104, .0089, .0076, .0062, .005, .0038, .0028, .0019, .0012];
    const pos: number[] = [], idx: number[] = [];
    for (let r = 0; r <= rings; r++) {
      const t = r / rings;
      const z = t * .082;
      const culmen = -.004 - Math.pow(t, 2.1) * .030 - Math.max(0, t - .82) / .18 * .016; // dips, then hooks
      for (let s = 0; s <= sides; s++) {
        const a = s / sides * Math.PI * 2;
        const w = profile(width, t), h = profile(height, t);
        const x = Math.cos(a) * w, y = culmen + Math.sin(a) * h * .9 + h * .25;
        pos.push(x, y, z);
      }
    }
    for (let r = 0; r < rings; r++) for (let s = 0; s < sides; s++) {
      const a = r * (sides + 1) + s, b = a + sides + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
    const cap = pos.length / 3;
    pos.push(0, -.004 + .0115 * 1.1, 0);
    for (let s = 0; s < sides; s++) idx.push(cap, s + 1, s);
    upper.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    upper.setIndex(idx); upper.computeVertexNormals();
  }
  const upperBeak = new THREE.Mesh(upper, beak);
  upperBeak.name = 'Upper_mandible'; upperBeak.castShadow = true;
  upperBeak.position.set(0, .002, .040); head.add(upperBeak);
  // Yellow cere at the beak base with dark nostrils.
  const cere = new THREE.Mesh(new THREE.SphereGeometry(.0145, 16, 12), parts.cere);
  cere.scale.set(1.15, .62, .68); cere.position.set(0, .006, .046); head.add(cere);
  for (const side of [-1, 1]) {
    const nostril = new THREE.Mesh(new THREE.SphereGeometry(.0026, 8, 6), parts.talon);
    nostril.scale.set(1.5, .8, 1); nostril.position.set(side * .0075, .0115, .051); head.add(nostril);
  }
  // Lower mandible on its own joint so the screech can gape.
  const jaw = group(head, 'Lower_mandible', [0, -.006, .040]);
  const lower = new THREE.BufferGeometry();
  {
    const rings = 14, sides = 10;
    const width = [.011, .0102, .0088, .0072, .0054, .0034];
    const height = [.0075, .0068, .0055, .0042, .0028, .0014];
    const pos: number[] = [], idx: number[] = [];
    for (let r = 0; r <= rings; r++) {
      const t = r / rings, z = t * .064;
      const y = -.001 - Math.pow(t, 1.8) * .0125;
      for (let s = 0; s <= sides; s++) {
        const a = s / sides * Math.PI * 2;
        pos.push(Math.cos(a) * profile(width, t), y + Math.sin(a) * profile(height, t) * 1.15 - profile(height, t) * .5, z);
      }
    }
    for (let r = 0; r < rings; r++) for (let s = 0; s < sides; s++) {
      const a = r * (sides + 1) + s, b = a + sides + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
    lower.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    lower.setIndex(idx); lower.computeVertexNormals();
  }
  const lowerBeak = new THREE.Mesh(lower, beak);
  lowerBeak.name = 'Lower_mandible_mesh'; lowerBeak.castShadow = true;
  jaw.add(lowerBeak);
  // Amber iris with a dark pupil, set slightly forward like a hunting raptor.
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(.0128, 20, 16), parts.eye);
    eye.position.set(side * .0325, .010, .041); head.add(eye);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(.0062, 14, 12), parts.talon);
    pupil.scale.set(1, 1, .55); pupil.position.set(side * .0365, .010, .048); head.add(pupil);
  }
  // Neck plumage: throat streaks and golden nape rows that follow the neck joints.
  for (let i = 0; i < neck.length; i++) {
    const node = neck[i], rows = i < 3 ? 2 : 3;
    for (let r = 0; r < rows; r++) for (let c = 0; c < 9; c++) {
      const a = (c / 9 - .5) * Math.PI * 1.55 + Math.PI;
      const dorsal = Math.cos(a - Math.PI) > .1;
      const p = V(Math.sin(a) * (.030 + i * .004), .004 + Math.cos(a) * (.028 + i * .004) * (dorsal ? 1 : .9), -.008 + r * .021);
      const normal = p.clone().setY(0).normalize().lerp(V(0, dorsal ? 1 : -1, 0), .2).normalize();
      addContourFeather(node, seed(), p, normal, V(Math.sin(a) * .22, -.03, -1).normalize(), dorsal ? m.nape : m.contour, dorsal ? .062 + i * .008 : .034, dorsal ? 0xa87e36 : 0x2c2016, dorsal ? 0x6d4e20 : 0x1c1410, dorsal ? 0xd4ae64 : 0x3a2a1a, 0, .09, .12);
    }
  }
  return { neck, head, jaw };
}

function buildWing(body: THREE.Group, side: number, m: FeatherMaterials, counter: { n: number }): WingRig {
  const label = side > 0 ? 'R' : 'L';
  const shoulder = group(body, `Wing_${label}_shoulder`, [side * .152, .045, .072]);
  const elbow = group(shoulder, `Wing_${label}_elbow`, [side * .255, 0, -.012]);
  const wrist = group(elbow, `Wing_${label}_wrist`, [side * .262, 0, -.004]);
  const hand = group(wrist, `Wing_${label}_hand`, [side * .112, 0, .002]);
  const seed = () => 46000 + counter.n++ * 43;
  // Limb core the coverts drape over.
  for (const [parent, length] of [[elbow, .27], [hand, .115]] as [THREE.Group, number][]) {
    const core = new THREE.Mesh(new THREE.CapsuleGeometry(.020, length, 6, 10), m.contour);
    core.rotation.z = Math.PI / 2; core.position.x = side * length / 2; core.castShadow = true;
    parent.add(core);
  }
  const flight = (parent: THREE.Object3D, position: [number, number, number], sweep: number, length: number, lead: number[], trail: number[], em: number, marbling: number, material: THREE.Material, droop: number): FlightFeather => {
    const root = group(parent, `Remex_${parent.name}_${counter.n}`, position);
    const twist = group(root, `Twist_${parent.name}_${counter.n}`);
    const geometry = featherGeometry({
      length, lead, trail, sweep, droop, twist: 0, camber: .13, emargination: em,
      baseColor: 0x46362a, tipColor: 0x191209, edgeColor: 0x5a462c, marbling, seed: seed(),
      segments: 16, sides: 3, rachis: .0028,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.userData.animate = true; mesh.castShadow = true; mesh.receiveShadow = true;
    twist.add(mesh);
    return { root, twist, baseSweep: sweep };
  };
  // Primaries P1…P10 along the hand: outer feathers plain, dark and emarginated
  // into "fingers"; inner primaries carry adult marbling.
  const primaries: FlightFeather[] = [];
  for (let i = 0; i < 10; i++) {
    const u = i / 9;
    const p = flight(hand, [side * (.004 + u * .104), .001, .006 + u * .002], .24 + u * .30, .245 + u * .098 + (i === 9 ? .012 : 0), PRIM_LEAD, PRIM_TRAIL, u > .55 ? .35 + u * .5 : 0, i < 7 ? .42 - u * .2 : 0, m.flight, .04 + u * .03);
    p.root.rotation.y = Math.PI / 2 + p.baseSweep * side; // mirrored sweep per side
    primaries.push(p);
  }
  // Secondaries S1(outer)…S14(inner) along the ulna, rounded tips, marbled.
  const secondaries: FlightFeather[] = [];
  for (let j = 0; j < 14; j++) {
    const u = j / 13;
    const p = flight(elbow, [side * (.243 - u * .236), .001, .004], .40 + u * .13, .258 + Math.sin(u * Math.PI) * .047, SEC_LEAD, SEC_TRAIL, 0, .62 - u * .12, m.flight, .06);
    p.root.rotation.y = Math.PI / 2 + p.baseSweep * side;
    secondaries.push(p);
  }
  // Tertials cover the wing-body junction when folded.
  for (let k = 0; k < 3; k++) {
    const p = flight(shoulder, [side * (.19 + k * .026), .004, -.018 - k * .008], .78 + k * .05, .24 + k * .012, SEC_LEAD, SEC_TRAIL, 0, .7, m.covert, .08);
    p.root.rotation.y = Math.PI / 2 + p.baseSweep * side;
  }
  // Alula: two small dark feathers on the thumb, deployed at high angle of attack.
  const alula: FlightFeather[] = [];
  for (let k = 0; k < 2; k++) {
    const p = flight(wrist, [side * (.012 + k * .018), .014, .020 - k * .006], -.12 - k * .1, .086 - k * .012, PRIM_LEAD, PRIM_TRAIL, .2, 0, m.covert, .02);
    p.root.rotation.y = Math.PI / 2 + p.baseSweep * side;
    alula.push(p);
  }
  // Covert rows: greater (over remex bases), median, lesser, marginal.
  const covertRow = (parent: THREE.Group, count: number, x0: number, x1: number, z: number, y: number, length: number, sweep: number, colour: number, edge: number) => {
    for (let c = 0; c < count; c++) {
      const u = count === 1 ? .5 : c / (count - 1);
      const root = new THREE.Group();
      root.position.set(side * (x0 + (x1 - x0) * u), y, z);
      root.rotation.y = (Math.PI / 2 + sweep + (random(seed())() - .5) * .06) * side;
      root.rotateZ((random(seed())() - .5) * .25);
      root.updateMatrix();
      const geometry = featherGeometry({
        length: length * (.9 + random(seed())() * .18), lead: [.05, .12, .13, .09, .04], trail: [.07, .17, .18, .12, .05],
        sweep: .12, droop: .05, twist: 0, camber: .15, baseColor: colour, tipColor: 0x1c130b, edgeColor: edge, marbling: .12, seed: seed(), segments: 7, sides: 2, rachis: .0014,
      });
      const mesh = new THREE.Mesh(geometry, m.covert);
      mesh.name = `Covert_${counter.n}`;
      mesh.applyMatrix4(root.matrix);
      mesh.castShadow = true; mesh.receiveShadow = true;
      parent.add(mesh);
    }
  };
  covertRow(elbow, 13, .012, .238, .016, .015, .175, .34, 0x35271a, 0x54402a); // greater secondary coverts
  covertRow(hand, 8, .008, .100, .014, .013, .150, .30, 0x35271a, 0x54402a);   // primary coverts
  covertRow(elbow, 12, .012, .238, .030, .028, .105, .30, 0x31241a, 0x4c3a26); // median
  covertRow(elbow, 12, .012, .238, .040, .040, .068, .26, 0x2e2218, 0x463424); // lesser
  covertRow(hand, 6, .006, .094, .030, .030, .062, .24, 0x2e2218, 0x463424);
  covertRow(elbow, 14, .010, .240, .049, .050, .040, .20, 0x2a1f16, 0x3e2f20); // marginal/leading edge
  covertRow(hand, 7, .004, .096, .043, .046, .038, .18, 0x2a1f16, 0x3e2f20);
  return { side, shoulder, elbow, wrist, hand, primaries, secondaries, alula };
}

function buildTail(body: THREE.Group, m: FeatherMaterials, counter: { n: number }) {
  const tailRoot = group(body, 'Tail', [0, .012, -.332]);
  const rectrices: FlightFeather[] = [];
  for (let k = 0; k < 12; k++) {
    const u = k / 11;
    const x = -.099 + u * .198;
    const t = Math.abs(u - .5) * 2; // 0 centre … 1 edge
    const root = group(tailRoot, `Rectrix_${k + 1}`, [x, .001, -.006]);
    const twist = group(root, `Rectrix_twist_${k + 1}`);
    const length = .375 - t * .055 + (k === 0 || k === 11 ? -.012 : 0);
    const geometry = featherGeometry({
      length, lead: TAIL_LEAD, trail: TAIL_TRAIL, sweep: .05, droop: .10 + t * .05, twist: 0, camber: .12,
      baseColor: 0x3c2e20, tipColor: 0x17100a, edgeColor: 0x4c3c2a, marbling: .34, seed: 31000 + counter.n++ * 31, segments: 12, sides: 3, rachis: .0026,
    });
    const mesh = new THREE.Mesh(geometry, m.tail);
    mesh.userData.animate = true; mesh.castShadow = true; mesh.receiveShadow = true;
    twist.add(mesh);
    root.rotation.y = Math.PI - Math.sign(x || 1) * t * .16; // slight natural fan in bind
    rectrices.push({ root, twist, baseSweep: Math.sign(x || 1) * t * .16 });
  }
  // Undertail coverts.
  for (let i = 0; i < 16; i++) {
    const side = i % 2 === 0 ? 1 : -1, r = Math.floor(i / 2);
    const p = bodySurface(-.28 - r * .012, Math.PI * .5 + side * .3);
    addContourFeather(body, 52000 + counter.n++ * 29, p, V(0, -1, 0), V(side * .2, -.25, -1).normalize(), m.contour, .062, 0x3a2a1c, 0x241812, 0x4c3826, .08, .12);
  }
  return { tailRoot, rectrices };
}

function buildLeg(body: THREE.Group, side: number, m: FeatherMaterials, parts: EagleRig['parts'], counter: { n: number }): LegRig {
  const label = side > 0 ? 'R' : 'L';
  const hip = group(body, `Leg_${label}_hip`, [side * .093, -.128, -.045]);
  const knee = group(hip, `Leg_${label}_knee`, [0, -.102, .044]);
  const tarsus = group(knee, `Leg_${label}_tarsus`, [0, -.104, -.038]);
  const foot = group(tarsus, `Foot_${label}`, [0, -.104, .018]);
  const seed = () => 64000 + counter.n++ * 47;
  // "Booted" eagle: feathers run the whole tarsus down to the toes (paler here).
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * Math.PI * 2;
    const attach = i < 6 ? hip : i < 10 ? knee : tarsus;
    const y = (i % 4) * -.02 - .01;
    addContourFeather(attach, seed(), V(Math.sin(a) * .026, y, Math.cos(a) * .024), V(Math.sin(a), 0, Math.cos(a)).normalize(), V(Math.sin(a) * .3, -.5, -1).normalize(), m.contour, i < 6 ? .075 : .042, 0x6b5334, 0x4a3823, 0x8a7048, .1, .1);
  }
  for (let i = 0; i < 8; i++) { // thigh hides under flank plumage
    const a = i / 8 * Math.PI * 2;
    addContourFeather(hip, seed(), V(Math.sin(a) * .034, -.01, Math.cos(a) * .030), V(Math.sin(a), .2, Math.cos(a)).normalize(), V(Math.sin(a) * .2, -.6, -1).normalize(), m.contour, .085, 0x3c2c1c, 0x2a1e13, 0x54402a, .1, .12);
  }
  // Tarsometatarsus core with transverse scutellation rings.
  const tarsusCore = new THREE.Mesh(new THREE.CapsuleGeometry(.0135, .075, 6, 10), parts.skin);
  tarsusCore.name = 'Tarsometatarsus'; tarsusCore.userData.noMerge = true;
  tarsusCore.rotation.x = .12; tarsusCore.position.set(0, -.052, .008); tarsusCore.castShadow = true;
  tarsus.add(tarsusCore);
  for (let i = 0; i < 7; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.0138, .0016, 5, 14), parts.skin);
    ring.name = `Tarsal_scute_${i + 1}`; ring.userData.noMerge = true;
    ring.rotation.x = Math.PI / 2; ring.position.set(0, -.018 - i * .0125, .0125 - i * .0016);
    tarsus.add(ring);
  }
  // Four toes: II, III, IV forward, hallux (I) behind — each with 2–3 segments
  // and a curved black talon. The hallux talon is the largest, as in Aquila.
  const toes: THREE.Group[] = [];
  const toeSegs: THREE.Group[] = [];
  const toeDef: [string, number, number, number, number][] = [
    ['II', .30, .030, .052, 2], ['III', 0, .036, .060, 3], ['IV', -.30, .030, .052, 2], ['I_hallux', Math.PI, .026, .062, 2],
  ];
  for (const [name, yaw, seg1, talon, segs] of toeDef) {
    const toe = group(foot, `Toe_${label}_${name}`);
    toe.rotation.y = yaw * side;
    let parent: THREE.Object3D = toe;
    let firstSeg: THREE.Group | null = null;
    let length = seg1;
    for (let s = 0; s < segs; s++) {
      const seg = group(parent, `Toe_${label}_${name}_seg${s + 1}`);
      if (s === 0) firstSeg = seg;
      const capsule = new THREE.Mesh(new THREE.CapsuleGeometry(.0072 - s * .0013, length, 5, 9), parts.skin);
      capsule.rotation.x = Math.PI / 2; capsule.position.z = length / 2; capsule.castShadow = true;
      seg.add(capsule);
      for (let r = 0; r < 3; r++) { // toe scutes
        const pad = new THREE.Mesh(new THREE.TorusGeometry(.0073 - s * .0013, .0013, 4, 10), parts.skin);
        pad.rotation.x = Math.PI / 2; pad.position.z = length * (.25 + r * .3);
        seg.add(pad);
      }
      parent = seg;
      if (s < segs - 1) { parent.position.z = length; length *= .78; }
      else {
        // Curved talon: a swept, tapering cone hooked downward.
        const talonGeometry = new THREE.BufferGeometry();
        const rings = 9, pos: number[] = [], idx: number[] = [];
        for (let r = 0; r <= rings; r++) {
          const t = r / rings;
          const z = Math.sin(t * 1.5) * talon * .9, y = -Math.pow(t, 1.7) * talon * .85;
          const radius = (1 - t) * .0042 + .0006;
          for (let k = 0; k < 8; k++) {
            const a = k / 8 * Math.PI * 2;
            pos.push(Math.cos(a) * radius, y + Math.sin(a) * radius, z);
          }
        }
        for (let r = 0; r < rings; r++) for (let k = 0; k < 8; k++) {
          const a = r * 8 + k, b = a + 8, next = r * 8 + (k + 1) % 8, nextB = b + 1 - (k === 7 ? 8 : 0);
          idx.push(a, next, b, next, nextB, b);
        }
        talonGeometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        talonGeometry.setIndex(idx); talonGeometry.computeVertexNormals();
        const talonMesh = new THREE.Mesh(talonGeometry, parts.talon);
        talonMesh.name = `Talon_${label}_${name}`; talonMesh.userData.noMerge = true;
        talonMesh.position.z = length * .96; talonMesh.castShadow = true;
        parent.add(talonMesh);
      }
    }
    toes.push(toe);
    if (firstSeg) toeSegs.push(firstSeg);
  }
  return { side, hip, knee, tarsus, foot, toes, toeSegs };
}

export function createEagle(): EagleRig {
  const root = new THREE.Group();
  root.name = 'Aquila_chrysaetos';
  root.userData = {
    species: 'Aquila chrysaetos (adult, female scale)',
    units: 'metres, Y up, +Z forward',
    provenance: 'Original procedurally feathered reconstruction. Reference-informed; not a scan, not certified for scientific or production-AAA use without review. See REFERENCES.md.',
    feathers: 'Every feather is an authored 3D vane surface with rachis, asymmetric vanes, emargination on the outer primaries, and adult marbling on the inner remiges.',
  };
  const body = group(root, 'Body');
  const materials = createFeatherMaterials();
  const parts = {
    beak: new THREE.MeshPhysicalMaterial({ name: 'Beak_horn', color: 0x2c2924, roughness: .32, metalness: 0, clearcoat: .55, clearcoatRoughness: .25 }),
    cere: new THREE.MeshPhysicalMaterial({ name: 'Cere', color: 0xd6a021, roughness: .5, metalness: 0, clearcoat: .3 }),
    talon: new THREE.MeshPhysicalMaterial({ name: 'Talon', color: 0x161310, roughness: .22, metalness: 0, clearcoat: .85, clearcoatRoughness: .15 }),
    skin: new THREE.MeshPhysicalMaterial({ name: 'Toe_skin', color: 0xc08c1e, roughness: .58, metalness: 0, clearcoat: .25, normalMap: materials.maps.normal, normalScale: new THREE.Vector2(.6, .6) }),
    eye: new THREE.MeshPhysicalMaterial({ name: 'Iris', color: 0x9a7226, roughness: .18, metalness: 0, clearcoat: 1 }),
    bodyBase: new THREE.MeshStandardMaterial({ name: 'Body_base', color: 0x1f1710, roughness: .9 }),
  };
  // Under-plumage body volume so no skin peeks between contour feathers.
  const bodyGeometry = new THREE.BufferGeometry();
  {
    const rings = 30, sides = 22, pos: number[] = [], idx: number[] = [];
    for (let r = 0; r <= rings; r++) {
      const z = .30 - r / rings * .66;
      for (let s = 0; s <= sides; s++) {
        const p = bodySurface(z, s / sides * Math.PI * 2).multiplyScalar(.93);
        pos.push(p.x, p.y - .012, p.z);
      }
    }
    for (let r = 0; r < rings; r++) for (let s = 0; s < sides; s++) {
      const a = r * (sides + 1) + s, b = a + sides + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
    bodyGeometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    bodyGeometry.setIndex(idx); bodyGeometry.computeVertexNormals();
  }
  const bodyMesh = new THREE.Mesh(bodyGeometry, parts.bodyBase);
  bodyMesh.castShadow = true; body.add(bodyMesh);

  const counter = { n: 0 };
  buildBodyPlumage(body, materials, counter);
  const { neck, head, jaw } = buildNeckAndHead(body, materials, parts, counter);
  const wings = [buildWing(body, 1, materials, counter), buildWing(body, -1, materials, counter)];
  const { tailRoot, rectrices } = buildTail(body, materials, counter);
  const legs = [buildLeg(body, 1, materials, parts, counter), buildLeg(body, -1, materials, parts, counter)];

  // Count the real authored feathers before merging static plumage into batches.
  let featherCount = 0;
  root.traverse(o => { if (o instanceof THREE.Mesh && /^(Feather_|Covert_)/.test(o.name)) featherCount++; });
  for (const wing of wings) featherCount += wing.primaries.length + wing.secondaries.length + wing.alula.length;
  featherCount += rectrices.length;

  // Merge static plumage per node; remiges, rectrices and alula stay individual.
  mergeStaticPlumage(root);

  const animated: THREE.Object3D[] = [root, body, ...neck, head, jaw, tailRoot,
    ...wings.flatMap(w => [w.shoulder, w.elbow, w.wrist, w.hand, ...w.primaries.map(p => p.root), ...w.primaries.map(p => p.twist), ...w.secondaries.map(p => p.root), ...w.secondaries.map(p => p.twist), ...w.alula.map(a => a.root)]),
    ...rectrices.flatMap(r => [r.root, r.twist]),
    ...legs.flatMap(l => [l.hip, l.knee, l.tarsus, l.foot, ...l.toes, ...l.toeSegs])];
  const stats = { triangles: 0, vertices: 0, feathers: 0, parts: 0, joints: animated.length };
  let featherMeshes = 0;
  root.traverse(o => {
    if (o instanceof THREE.Mesh) {
      stats.parts++;
      stats.vertices += o.geometry.getAttribute('position').count;
      stats.triangles += (o.geometry.index?.count ?? o.geometry.getAttribute('position').count) / 3;
    }
  });
  for (const wing of wings) featherMeshes += wing.primaries.length + wing.secondaries.length + wing.alula.length;
  featherMeshes += rectrices.length;
  stats.feathers = featherCount; // every authored vane, merged or individually animated
  const rig: EagleRig = { root, body, neck, head, jaw, wings, tailRoot, rectrices, legs, nodes: animated, materials, parts, stats };
  // Explicit, validated tangents for every normal-mapped mesh; drop UVs that no
  // texture uses. Keeps the glTF free of runtime-generated-tangent warnings.
  const tangent = new THREE.Vector3(), normal = new THREE.Vector3();
  root.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    const material = o.material as THREE.MeshStandardMaterial;
    if (!material.vertexColors) o.geometry.deleteAttribute('color');
    if (material.normalMap) {
      o.geometry.computeTangents();
      const tangents = o.geometry.getAttribute('tangent'), normals = o.geometry.getAttribute('normal');
      if (tangents) for (let i = 0; i < tangents.count; i++) {
        tangent.fromBufferAttribute(tangents, i);
        normal.fromBufferAttribute(normals, i).normalize();
        if (tangent.lengthSq() < .01 || !Number.isFinite(tangent.lengthSq())) {
          tangent.set(Math.abs(normal.x) < .8 ? 1 : 0, Math.abs(normal.x) < .8 ? 0 : 1, 0);
        }
        tangent.addScaledVector(normal, -tangent.dot(normal)).normalize();
        tangents.setXYZW(i, tangent.x, tangent.y, tangent.z, tangents.getW(i) < 0 ? -1 : 1);
      }
    } else if (!material.map && !material.roughnessMap) o.geometry.deleteAttribute('uv');
  });
  return rig;
}
