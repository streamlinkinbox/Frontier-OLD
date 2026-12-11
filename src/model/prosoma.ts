import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, ellipsoid, mesh, noise, profile, random, shellSurface, smooth, solidPlate, surfaceGeometry, sweep, type Surface, type V3 } from './geometry';
import type { ScorpionMaterials } from './materials';

export const CARAPACE_LENGTH = 1.58;
export const CARAPACE_HALF_WIDTH = .815;
const gaussian = (x: number, radius: number) => Math.exp(-(x / radius) * (x / radius));
const grainGeometry = new THREE.SphereGeometry(1, 6, 4);

/** Low, shouldered shield with integrated ocular relief, branching sulci and an
 * emarginate anterior edge. Sculptural proportions are photograph-informed,
 * not claimed as calibrated specimen measurements. */
export const carapaceSurface: Surface = (u, v) => {
  const angle = v * Math.PI * 2, c = Math.cos(angle), s = Math.sin(angle);
  const width = profile([.605, .746, .793, .760, .677, .555], u);
  const x = Math.sign(c) * Math.pow(Math.abs(c), .80) * width;
  const h = s >= 0 ? profile([.19, .285, .338, .335, .265, .185], u) : profile([.17, .215, .228, .206, .160], u);
  let y = Math.sign(s) * Math.pow(Math.abs(s), .76) * h + profile([0, 0, .013, .013, .005, -.005], u);
  let z = u * CARAPACE_LENGTH;
  if (s > 0) {
    const top = Math.pow(s, .58);
    const eyeMound = .036 * gaussian(x, .180) * gaussian(u - .635, .092);
    const medianSulcus = -.023 * gaussian(x, .028) * smooth((.61 - u) / .17) * smooth(u / .10);
    const posteriorField = Math.sin(Math.PI * Math.max(0, Math.min(1, (u - .11) / .52))) ** 1.2;
    const branch = .071 + Math.max(0, .61 - u) * .67;
    const pairedSulci = -.013 * posteriorField * (gaussian(x - branch, .027) + gaussian(x + branch, .027));
    const frontalFields = .014 * gaussian(u - .85, .18) * (gaussian(x - .26, .15) + gaussian(x + .26, .15));
    const anteriorSulci = -.008 * gaussian(u - .82, .19) * (gaussian(x - (.12 + Math.max(0, u - .64) * .49), .042) + gaussian(x + (.12 + Math.max(0, u - .64) * .49), .042));
    const ocularCleft = -.010 * gaussian(x, .026) * gaussian(u - .665, .09);
    const sculpture = (noise(x * 24 + 7, u * 41, 4) - .5) * .0028 + (noise(x * 7, u * 9, 11) - .5) * .002;
    y += (eyeMound + medianSulcus + pairedSulci + frontalFields + anteriorSulci + ocularCleft + sculpture) * top;
    // A real indentation in the outline, not a line painted on a rounded cap.
    z -= .085 * gaussian(x, .17) * smooth((u - .83) / .17) * Math.pow(s, .35);
  }
  return new THREE.Vector3(x, y, z);
};

export function patchNormal(surface: Surface, u: number, v: number) {
  const du = surface(Math.min(1, u + .0005), v).sub(surface(Math.max(0, u - .0005), v));
  const dv = surface(u, Math.min(1, v + .0005)).sub(surface(u, Math.max(0, v - .0005)));
  return dv.cross(du).normalize();
}

/** Flattened mesh granules concentrated at the margins, not large decorative bumps. */
export function addCuticleGrains(parent: THREE.Object3D, surface: Surface, material: THREE.Material, seed: number, count: number, size = .0065) {
  const rand = random(seed), geometries: THREE.BufferGeometry[] = [];
  const q = new THREE.Quaternion(), matrix = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0);
  for (let accepted = 0, attempts = 0; accepted < count && attempts < count * 12; attempts++) {
    const u = .055 + rand() * .89, v = .026 + rand() * .948;
    const marginal = Math.abs(v * 2 - 1);
    if (rand() > .22 + .78 * marginal ** 1.4) continue;
    const p = surface(u, v), n = patchNormal(surface, u, v);
    const r = size * (.6 + rand() * .6) * (.82 + marginal * .3);
    q.setFromUnitVectors(up, n).normalize();
    matrix.compose(p.addScaledVector(n, -.0007), q, new THREE.Vector3(r, r * (.28 + rand() * .16), r * (.75 + rand() * .32)));
    geometries.push(grainGeometry.clone().applyMatrix4(matrix)); accepted++;
  }
  const geometry = mergeGeometries(geometries)!; geometries.forEach(g => g.dispose());
  if ((material as THREE.MeshStandardMaterial).vertexColors) geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(geometry.getAttribute('position').count * 3).fill(.9), 3));
  return mesh(parent, 'Mesoscopic_cuticle_grains', geometry, material);
}

/** Project texture coordinates in an anatomical chart shared by shell and detail meshes. */
export function mapAnatomicalUVs(parent: THREE.Object3D, material: THREE.Material, uvAt: (p: THREE.Vector3) => [number, number]) {
  for (const child of parent.children) {
    if (!(child instanceof THREE.Mesh) || child.material !== material) continue;
    child.updateMatrix();
    const position = child.geometry.getAttribute('position'), uv: number[] = [], p = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(child.matrix);
      uv.push(...uvAt(p));
    }
    child.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  }
}

export function buildProsoma(body: THREE.Group, m: ScorpionMaterials, landmarks: Record<string, THREE.Object3D>) {
  const prosoma = new THREE.Group(); prosoma.name = 'Prosoma'; prosoma.position.set(0, .77, -.20); body.add(prosoma);
  const dorsal: Surface = (u, v) => carapaceSurface(u, v * .5);
  mesh(prosoma, 'Sculpted_carapace', solidPlate(dorsal, 112, 120, .027), m.shell);
  const underbody = shellSurface({ length: 1.49, widths: [.56, .712, .74, .66, .465], heights: [.13, .165, .17, .15, .10], centerY: [-.075, -.082, -.080, -.075, -.052], square: .86, detail: .0025 });
  mesh(prosoma, 'Prosomal_arthrodial_core', surfaceGeometry(underbody, 38, 52), m.prosomalMembrane);
  addCuticleGrains(prosoma, dorsal, m.shell, 7539, 660, .0067);
  // Thin integrated margins follow the sculpt instead of floating beside it.
  for (const side of [-1, 1]) {
    const edge: V3[] = [];
    for (let i = 0; i <= 42; i++) edge.push(carapaceSurface(.018 + i / 42 * .957, side > 0 ? .020 : .480).toArray() as V3);
    mesh(prosoma, 'Carapace_lateral_rim', sweep(edge, [.005, .008, .009, .006, .003], .65, 6, 44), m.shell);
    const label = side > 0 ? 'R' : 'L';
    const width = profile([.605, .746, .793, .760, .677, .555], .635);
    const v = Math.acos(side * Math.pow(.091 / width, 1 / .80)) / (2 * Math.PI);
    const p = carapaceSurface(.635, v), n = patchNormal(dorsal, .635, v * 2);
    const eye = new THREE.Group(); eye.name = `Median_eye_${label}`; eye.position.copy(p).addScaledVector(n, .010);
    eye.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n).normalize(); prosoma.add(eye);
    ellipsoid(eye, 'Median_ocellus', [0, .002, 0], [.039, .024, .034], m.eye, 24);
    const socket: V3[] = [];
    for (let j = 0; j <= 32; j++) { const a = j / 32 * 2 * Math.PI; socket.push([Math.cos(a) * .041, -.001, Math.sin(a) * .036]); }
    mesh(eye, 'Ocular_cuticle_rim', sweep(socket, [.004, .004], .75, 5, 32), m.sting);
    for (let i = 0; i < 3; i++) {
      const u = .938 - i * .054, v = side > 0 ? .051 + i * .007 : .449 - i * .007;
      const point = carapaceSurface(u, v), normal = patchNormal(dorsal, u, v * 2);
      const socket = new THREE.Group(); socket.name = `Lateral_eye_${label}_${i + 1}`;
      socket.position.copy(point).addScaledVector(normal, .009); socket.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal).normalize(); prosoma.add(socket);
      ellipsoid(socket, 'Lateral_ocellus', [0, 0, 0], [.021 - i * .002, .014, .024 - i * .002], m.eye, 16);
    }
    // Fine setae stay on the margins and anterior sensory field; no carpet of hair on the crown.
    const rand = random(925 + side);
    for (let i = 0; i < 22; i++) {
      const u = .19 + rand() * .77, v = side > 0 ? .032 + rand() * .052 : .416 + rand() * .052;
      const point = carapaceSurface(u, v), n = patchNormal(dorsal, u, v * 2);
      const length = .035 + rand() * .055;
      const direction = n.clone().add(new THREE.Vector3(side * .28, .10, .20)).normalize();
      const mid = point.clone().addScaledVector(direction, length * .60), tip = point.clone().addScaledVector(direction, length).addScaledVector(n, .009);
      mesh(prosoma, 'Carapace_marginal_seta', sweep([point.toArray() as V3, mid.toArray() as V3, tip.toArray() as V3], [.0019, .0010, .00015], 1, 4, 3), m.setae);
    }
  }
  mapAnatomicalUVs(prosoma, m.shell, p => {
    const s = clamp(p.z / CARAPACE_LENGTH);
    const w = profile([.605, .746, .793, .760, .677, .555], s);
    const h = profile([.19, .285, .338, .335, .265, .185], s);
    const centre = profile([0, 0, .013, .013, .005, -.005], s);
    const theta = Math.atan2(Math.abs((p.y - centre) / h), p.x / w);
    return [1 - theta / Math.PI, s];
  });
  const label = new THREE.Group(); label.name = 'Carapace_label'; label.position.set(0, .44, .72); prosoma.add(label); landmarks.carapace = label;
  prosoma.userData = { region: 'prosoma', sculpt: 'emarginate shield, integrated ocular field and branching sulci', textureMapping: 'unique anatomical-space PBR chart' };
  return prosoma;
}
