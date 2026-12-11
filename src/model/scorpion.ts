import * as THREE from 'three';
import { consolidate, ellipsoid, mesh, profile, scatterDetails, shellSurface, surfaceGeometry, sweep, type V3 } from './geometry';
import { createMaterials, type ScorpionMaterials } from './materials';
import { buildProsoma } from './prosoma';
import { buildMesosoma, type MesosomaRig } from './mesosoma';
import { DACTYL_PATH, DACTYL_PIVOT, DACTYL_RADII, FIXED_CONTACT, MOVING_CONTACT } from './contact-landmarks';

export interface Leg {
  side: number;
  index: number;
  hip: THREE.Vector3;
  foot: THREE.Vector3;
  lengths: number[];
  links: THREE.Group[];
  tip: THREE.Object3D;
}
export interface Pedipalp {
  side: number;
  base: THREE.Group;
  femur: THREE.Group;
  patella: THREE.Group;
  hand: THREE.Group;
  finger: THREE.Group;
}
export interface ScorpionRig {
  root: THREE.Group;
  body: THREE.Group;
  legs: Leg[];
  mesosoma: MesosomaRig;
  pedipalps: Pedipalp[];
  tail: THREE.Group[];
  telson: THREE.Group;
  stingTip: THREE.Object3D;
  nodes: THREE.Object3D[];
  materials: ScorpionMaterials;
  landmarks: Record<string, THREE.Object3D>;
  stats: { triangles: number; vertices: number; parts: number; joints: number };
}

const makeGroup = (parent: THREE.Object3D, name: string, pos: V3 = [0, 0, 0]) => {
  const g = new THREE.Group(); g.name = name; g.position.set(...pos); parent.add(g); return g;
};

function buildTorso(body: THREE.Group, m: ScorpionMaterials, landmarks: Record<string, THREE.Object3D>) {
  buildProsoma(body, m, landmarks);
  for (const side of [-1, 1]) {
    // Real mouth appendages, not antennae: the short, paired chelicerae.
    const mouth = makeGroup(body, `Chelicera_${side > 0 ? 'R' : 'L'}`, [side * .17, .715, 1.32]);
    mouth.scale.setScalar(.79);
    const hand = shellSurface({ length: .34, widths: [.080, .135, .123, .077], heights: [.070, .109, .101, .062], centerY: [0, .01, .006, 0], square: .82, detail: .004 });
    mesh(mouth, 'Cheliceral_hand', surfaceGeometry(hand, 26, 28), m.legs, [0, .015, -.014]);
    scatterDetails(mouth, (u, v) => hand(u, v).add(new THREE.Vector3(0, .015, -.014)), m.legs, m.setae, { seed: 519 + side, grains: 25, hairs: 10, size: .005, hairLength: .055, dorsalOnly: true });
    mesh(mouth, 'Fixed_cheliceral_finger', sweep([[side * .05, .02, .27], [side * .08, .06, .40], [side * .025, .04, .48]], [.07, .04, .003], .65), m.chela);
    mesh(mouth, 'Movable_cheliceral_finger', sweep([[-side * .07, -.03, .24], [-side * .09, -.015, .39], [side * .01, .015, .46]], [.06, .038, .003], .7), m.chela);
  }

  const abdomen = buildMesosoma(body, m, landmarks);
  ellipsoid(body, 'Sternum', [0, .487, .49], [.28, .063, .45], m.ventral);
  ellipsoid(body, 'Genital_operculum', [0, .43, -.16], [.21, .034, .13], m.ventral);
  // Paired ventral comb organs (pectines); not extra legs.
  for (const side of [-1, 1]) {
    const comb = makeGroup(body, `Pecten_${side > 0 ? 'R' : 'L'}`, [side * .10, .405, -.35]);
    mesh(comb, 'Pectinal_rachis', sweep([[0, 0, 0], [side * .30, -.025, -.03], [side * .62, .005, -.11]], [.052, .043, .025], .5), m.ventral);
    for (let i = 0; i < 15; i++) {
      const x = side * (.075 + i * .035), cz = -.011 - i * .006;
      mesh(comb, 'Pectinal_tooth', sweep([[x, -.014, cz], [x + side * .01, -.052, cz - .11], [x + side * .018, -.066, cz - .16]], [.015, .012, .004], .62, 5, 5), m.ventral);
    }
  }
  return abdomen;
}

function buildLegs(body: THREE.Group, m: ScorpionMaterials): Leg[] {
  const legs: Leg[] = [];
  const hips = [[.56, .73, 1.01], [.70, .70, .66], [.74, .68, .27], [.66, .66, -.13]];
  const feet = [[1.74, .055, 2.03], [2.27, .055, .90], [2.43, .055, -.50], [2.20, .055, -1.65]];
  for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
    const label = `${side > 0 ? 'R' : 'L'}${i + 1}`;
    const lengths = [.15, .18, .67 + i * .065, .61 + i * .07, .34 + i * .027, .23, .16];
    const radii = [.10, .095, .091 + i * .003, .068, .045, .029, .023];
    const names = ['Coxa', 'Trochanter', 'Femur', 'Patella', 'Tibia', 'Basitarsus', 'Telotarsus'];
    const hip = new THREE.Vector3(side * hips[i][0], hips[i][1], hips[i][2]);
    const foot = new THREE.Vector3(side * feet[i][0], feet[i][1], feet[i][2]);
    const links: THREE.Group[] = [];
    let parent: THREE.Object3D = body;
    for (let j = 0; j < lengths.length; j++) {
      const L = lengths[j], r = radii[j];
      const link = makeGroup(parent, `Leg_${label}_${names[j]}`, j === 0 ? hip.toArray() as V3 : [0, 0, lengths[j - 1]]);
      const shape = shellSurface({ length: L, widths: [r * .57, r * .96, r * .86, r * .75, r * .51], heights: [r * .53, r * .79, r * .79, r * .69, r * .49], centerY: [0, .010, .020, .008, 0], square: .88, detail: .0045 });
      mesh(link, names[j], surfaceGeometry(shape, j < 2 ? 10 : 24, j < 2 ? 18 : 24), m.legs);
      ellipsoid(link, 'Joint_membrane', [0, 0, .009], [r * .53, r * .52, r * .36], m.membrane, 12);
      if (j > 1) {
        scatterDetails(link, shape, m.legs, m.setae, { seed: 370 + (side + 1) * 90 + i * 8 + j, grains: j < 4 ? 12 : 0, hairs: j < 4 ? 14 : 10, size: .008, hairLength: j < 4 ? .08 : .064 });
        mesh(link, 'Lateral_cuticle_ridge', sweep([[r * .55, r * .42, L * .12], [r * .78, r * .42, L * .45], [r * .5, r * .30, L * .86]], [.004, .007, .003], 1, 5, 12), m.ridge);
      }
      parent = link; links.push(link);
    }
    const tip = new THREE.Object3D(); tip.name = `Foot_${label}`; tip.position.z = lengths[6]; parent.add(tip);
    for (const offset of [-.018, .018]) mesh(parent, 'Paired_tarsal_claw', sweep([[offset, 0, .125], [offset * 1.2, -.003, .177], [offset, -.044, .197]], [.011, .009, .0008], 1, 6, 12), m.sting);
    legs.push({ side, index: i, hip, foot, lengths, links, tip });
  }
  return legs;
}

function buildPedipalps(body: THREE.Group, m: ScorpionMaterials, landmarks: Record<string, THREE.Object3D>): Pedipalp[] {
  return [-1, 1].map(side => {
    const label = side > 0 ? 'R' : 'L';
    const base = makeGroup(body, `Pedipalp_${label}`, [side * .47, .77, 1.15]);
    base.scale.x = side;
    const femur = makeGroup(base, `Pedipalp_${label}_Femur`);
    const fSurf = shellSurface({ length: .86, widths: [.10, .17, .18, .145, .10], heights: [.10, .16, .16, .14, .09], square: .74, detail: .015 });
    mesh(femur, 'Pedipalp_femur', surfaceGeometry(fSurf, 40, 36), m.chela);
    scatterDetails(femur, fSurf, m.chela, m.setae, { seed: 811, grains: 110, hairs: 30, size: .014, hairLength: .10 });
    ellipsoid(femur, 'Coxal_membrane', [0, 0, .045], [.14, .125, .13], m.membrane);
    const patella = makeGroup(femur, `Pedipalp_${label}_Patella`, [0, 0, .86]);
    const pSurf = shellSurface({ length: .84, widths: [.105, .205, .22, .18, .10], heights: [.10, .18, .175, .14, .09], square: .84, detail: .018, groove: .010 });
    mesh(patella, 'Pedipalp_patella', surfaceGeometry(pSurf, 40, 40), m.chela);
    scatterDetails(patella, pSurf, m.chela, m.setae, { seed: 856, grains: 145, hairs: 30, size: .015, hairLength: .11 });
    ellipsoid(patella, 'Patellar_membrane', [0, 0, .009], [.103, .094, .064], m.membrane);
    const hand = makeGroup(patella, `Chela_${label}`, [0, 0, .84]);
    const palm = shellSurface({ length: 1.10, widths: [.11, .29, .44, .47, .30, .12], heights: [.09, .24, .29, .275, .18, .105], centerX: [0, 0, 0, .025, .13, .255], centerY: [0, .018, .016, 0, -.014, -.014], square: .91, detail: .012, seed: 101 });
    mesh(hand, 'Chela_manus', surfaceGeometry(palm, 100, 100), m.chela);
    scatterDetails(hand, palm, m.chela, m.setae, { seed: 924, grains: 760, hairs: 74, size: .011, hairLength: .12 });
    ellipsoid(hand, 'Wrist_membrane', [0, 0, .006], [.099, .079, .051], m.membrane);
    // The fixed finger is a continuation of the manus. Only the opposing dactyl hinges.
    mesh(hand, 'Fixed_chelal_finger', sweep([[.25, -.007, .77], [.31, -.028, 1.06], [.265, -.043, 1.40], [.11, -.04, 1.70], [-.012, -.02, 1.79]], [.18, .15, .105, .052, .002], .80, 20, 64), m.chela);
    mesh(hand, 'Fixed_finger_keel', sweep([[.38, .06, .71], [.41, .05, 1.02], [.31, .013, 1.41], [.09, -.013, 1.74]], [.020, .017, .012, .001], .7, 7, 32), m.ridge);
    for (let i = 0; i < 11; i++) {
      const z = 1.03 + i * .055, x = .176 - Math.max(0, i - 3) * .010;
      mesh(hand, 'Fixed_finger_denticle', sweep([[x + .037, -.034, z], [x - .016, -.031, z + .017]], [.026 - i * .0012, .002], .82, 7, 4), m.ridge);
    }
    const finger = makeGroup(hand, `Dactyl_${label}`, DACTYL_PIVOT);
    ellipsoid(finger, 'Dactyl_condyle', [0, 0, .027], [.095, .09, .095], m.chela);
    const fingerPath = DACTYL_PATH;
    const fingerRadii = DACTYL_RADII;
    const fingerCurve = new THREE.CatmullRomCurve3(fingerPath.map(p => new THREE.Vector3(...p)));
    mesh(finger, 'Movable_chelal_finger', sweep(fingerPath, fingerRadii, .78, 20, 62), m.chela);
    for (let i = 0; i < 11; i++) {
      const u = .17 + i * .065, p = fingerCurve.getPoint(u), tangent = fingerCurve.getTangent(u);
      const edge = new THREE.Vector3(tangent.z, 0, -tangent.x).normalize();
      const r = profile(fingerRadii, u) * .78;
      const a = p.clone().addScaledVector(edge, r * .82), b = p.clone().addScaledVector(edge, r + .027 - i * .001);
      mesh(finger, 'Movable_finger_denticle', sweep([a.toArray() as V3, b.toArray() as V3], [.022 - i * .001, .0015], .7, 7, 4), m.ridge);
    }
    for (let i = 0; i < 13; i++) {
      const u = .11 + i * .063, p = fingerCurve.getPoint(u);
      p.y += profile(fingerRadii, u) * .95;
      const mid = p.clone().add(new THREE.Vector3(-.025, .06, -.02));
      const tip = p.clone().add(new THREE.Vector3(-.055, .10, -.036));
      mesh(finger, 'Dactyl_seta', sweep([p.toArray() as V3, mid.toArray() as V3, tip.toArray() as V3], [.0026, .0015, .0002], 1, 4, 3), m.setae);
    }
    makeGroup(hand, `Fixed_contact_${label}`, FIXED_CONTACT.toArray() as V3);
    makeGroup(finger, `Moving_contact_${label}`, MOVING_CONTACT.toArray() as V3);
    if (side === 1) landmarks.pincers = makeGroup(hand, 'Chela_label', [.20, .35, .55]);
    return { side, base, femur, patella, hand, finger };
  });
}

function buildTail(attachment: THREE.Object3D, m: ScorpionMaterials, landmarks: Record<string, THREE.Object3D>) {
  const lengths = [.60, .70, .79, .87, .97];
  const widths = [.245, .26, .252, .235, .204];
  const tail: THREE.Group[] = [];
  let parent: THREE.Object3D = attachment;
  for (let i = 0; i < 5; i++) {
    const L = lengths[i], w = widths[i];
    const g = makeGroup(parent, `Metasoma_${i + 1}`, i === 0 ? [0, 0, 0] : [0, 0, lengths[i - 1]]);
    const shell = shellSurface({ length: L, widths: [w * .72, w, w * .97, w * .90, w * .66], heights: [w * .65, w * .92, w * .93, w * .80, w * .57], centerY: [0, .01, .019, .006, 0], square: .68, detail: .012, groove: .013 });
    mesh(g, 'Metasomal_sclerite', surfaceGeometry(shell, 40, 48), m.tail);
    ellipsoid(g, 'Intersegmental_membrane', [0, 0, .009], [w * .73, w * .70, .05], m.membrane, 20);
    // Paired dorsolateral, lateral and ventral longitudinal carinae.
    for (const v of [.085, .17, .33, .415, .65, .85]) {
      const points: V3[] = [];
      for (let j = 0; j <= 14; j++) points.push(shell(.09 + j / 14 * .83, v).toArray() as V3);
      mesh(g, 'Metasomal_carina', sweep(points, [.009, .019, .017, .010], .9, 7, 22), m.ridge);
      for (let j = 0; j < 12; j++) {
        const pos = shell(.12 + j / 12 * .79, v);
        const n = new THREE.Vector3(Math.cos(v * Math.PI * 2), Math.sin(v * Math.PI * 2), -.18).normalize();
        const tip = pos.clone().addScaledVector(n, .032 + (i === 4 ? .012 : 0));
        mesh(g, 'Carinal_granule', sweep([pos.toArray() as V3, tip.toArray() as V3], [.018, .001], 1, 6, 3), m.ridge);
      }
    }
    scatterDetails(g, shell, m.tail, m.setae, { seed: 1200 + i, grains: 35, hairs: 30, size: .011, hairLength: .095 });
    tail.push(g); parent = g;
  }
  const telson = makeGroup(parent, 'Telson', [0, 0, lengths[4]]);
  const bulb = shellSurface({ length: .49, widths: [.092, .165, .195, .154, .055], heights: [.084, .155, .185, .151, .055], centerY: [0, -.025, -.046, -.06, -.055], detail: .006 });
  mesh(telson, 'Venom_vesicle', surfaceGeometry(bulb, 48, 48), m.telson);
  scatterDetails(telson, bulb, m.telson, m.setae, { seed: 1601, grains: 16, hairs: 28, size: .006, hairLength: .07 });
  mesh(telson, 'Aculeus', sweep([[0, -.047, .415], [0, -.075, .54], [0, -.164, .675], [0, -.295, .76], [0, -.427, .758]], [.075, .053, .035, .016, .0006], .83, 20, 60), m.sting);
  const stingTip = makeGroup(telson, 'Aculeus_tip', [0, -.427, .758]);
  landmarks.telson = makeGroup(telson, 'Telson_label', [.18, .02, .30]);
  landmarks.metasoma = makeGroup(tail[2], 'Metasoma_label', [.26, .13, .38]);
  return { tail, telson, stingTip };
}

export function createScorpion(): ScorpionRig {
  const root = new THREE.Group(); root.name = 'Pandinus_imperator';
  root.userData = {
    species: 'Pandinus imperator',
    revision: '4 — regional carapace/mesosoma sculpt and PBR atlases; 2x target-action tempo',
    units: 'Authoring unit = 0.02 metres; GLB export applies physical scale.',
    provenance: 'Original, procedurally authored rigid-part reconstruction. Not a scan or motion capture. See REFERENCES.md.',
    anatomy: '8 walking legs; 2 pedipalps with one movable finger each; 7 tergites; 5 metasomal segments; telson and aculeus; chelicerae; pectines.',
  };
  const body = makeGroup(root, 'Body');
  const materials = createMaterials();
  const landmarks: Record<string, THREE.Object3D> = {};
  const mesosoma = buildTorso(body, materials, landmarks);
  const legs = buildLegs(body, materials);
  const pedipalps = buildPedipalps(body, materials, landmarks);
  const { tail, telson, stingTip } = buildTail(mesosoma.socket, materials, landmarks);
  consolidate(root);
  const nodes: THREE.Object3D[] = [root, body, mesosoma.root, ...mesosoma.segments.map(s => s.node), ...legs.flatMap(l => l.links), ...pedipalps.flatMap(p => [p.base, p.femur, p.patella, p.hand, p.finger]), ...tail, telson];
  const stats = { triangles: 0, vertices: 0, parts: 0, joints: nodes.length };
  root.traverse(obj => {
    if (obj instanceof THREE.Mesh) {
      // glTF always consumes COLOR_0, unlike a Three material with vertexColors off.
      // Keep the exported PBR appearance identical to the viewer.
      const material = obj.material as THREE.MeshStandardMaterial;
      if (!material.vertexColors) obj.geometry.deleteAttribute('color');
      if (material.normalMap) {
        obj.geometry.computeTangents();
        const tangents = obj.geometry.getAttribute('tangent'), normals = obj.geometry.getAttribute('normal');
        const tangent = new THREE.Vector3(), normal = new THREE.Vector3();
        for (let i = 0; i < tangents.count; i++) {
          tangent.fromBufferAttribute(tangents, i);
          if (tangent.lengthSq() < .01 || !Number.isFinite(tangent.lengthSq())) {
            normal.fromBufferAttribute(normals, i).normalize();
            tangent.set(Math.abs(normal.x) < .8 ? 1 : 0, Math.abs(normal.x) < .8 ? 0 : 1, 0);
            tangent.addScaledVector(normal, -tangent.dot(normal)).normalize();
          } else tangent.normalize();
          tangents.setXYZW(i, tangent.x, tangent.y, tangent.z, tangents.getW(i) < 0 ? -1 : 1);
        }
      } else if (!material.roughnessMap && !material.map) obj.geometry.deleteAttribute('uv');
      stats.parts++;
      stats.vertices += obj.geometry.getAttribute('position').count;
      stats.triangles += (obj.geometry.index?.count ?? obj.geometry.getAttribute('position').count) / 3;
    }
  });
  return { root, body, legs, mesosoma, pedipalps, tail, telson, stingTip, nodes, materials, landmarks, stats };
}
