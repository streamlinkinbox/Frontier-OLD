import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type V3 = [number, number, number];
export const v3 = (v: V3) => new THREE.Vector3(...v);
export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const smooth = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); };
export function random(seed: number) {
  let a = seed;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const hash = (x: number, y: number, z: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return n - Math.floor(n);
};
export function noise(x: number, y: number, z = 0): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = smooth(x - ix), fy = smooth(y - iy), fz = smooth(z - iz);
  const mix = THREE.MathUtils.lerp;
  return mix(mix(mix(hash(ix, iy, iz), hash(ix + 1, iy, iz), fx), mix(hash(ix, iy + 1, iz), hash(ix + 1, iy + 1, iz), fx), fy), mix(mix(hash(ix, iy, iz + 1), hash(ix + 1, iy, iz + 1), fx), mix(hash(ix, iy + 1, iz + 1), hash(ix + 1, iy + 1, iz + 1), fx), fy), fz);
}

export type Surface = (u: number, v: number) => THREE.Vector3;
export function surfaceGeometry(surface: Surface, rings = 56, sides = 64): THREE.BufferGeometry {
  const positions: number[] = [], uvs: number[] = [], colors: number[] = [], indices: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const u = i / rings;
    for (let j = 0; j <= sides; j++) {
      const v = j / sides;
      const p = surface(u, v);
      positions.push(p.x, p.y, p.z);
      uvs.push(v * 2, u * 2);
      const n = noise(p.x * 15 + 1, p.y * 15, p.z * 15) * .11 + noise(p.x * 5, p.y * 5, p.z * 5) * .10;
      const shade = .78 + n;
      colors.push(shade * 1.02, shade, shade * .96);
    }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) {
    const a = i * (sides + 1) + j, b = a + sides + 1;
    indices.push(a, a + 1, b, a + 1, b + 1, b);
  }
  // Both axial caps close the shell; the first/last cross sections are small, not singular.
  for (const end of [0, rings]) {
    const center = new THREE.Vector3();
    for (let j = 0; j < sides; j++) center.add(surface(end / rings, j / sides));
    center.divideScalar(sides);
    const ci = positions.length / 3;
    positions.push(center.x, center.y, center.z); uvs.push(.5, end / rings); colors.push(.85, .84, .81);
    for (let j = 0; j < sides; j++) {
      const a = end * (sides + 1) + j;
      if (end === 0) indices.push(ci, a + 1, a); else indices.push(ci, a, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export function profile(values: number[], t: number): number {
  const p = clamp(t) * (values.length - 1), i = Math.floor(p), f = p - i;
  const a = values[Math.max(0, i - 1)], b = values[i], c = values[Math.min(values.length - 1, i + 1)], d = values[Math.min(values.length - 1, i + 2)];
  return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
}

export interface ShellOptions {
  length: number;
  widths: number[];
  heights: number[];
  centerY?: number[];
  centerX?: number[];
  square?: number;
  detail?: number;
  groove?: number;
  seed?: number;
}
/** Continuous closed, sculpted loft. Axis is +Z. Cross sections are superellipses. */
export function shellSurface(o: ShellOptions): Surface {
  return (u, v) => {
    const angle = v * Math.PI * 2, c = Math.cos(angle), s = Math.sin(angle);
    const p = o.square ?? 1;
    const w = Math.max(.002, profile(o.widths, u)), h = Math.max(.002, profile(o.heights, u));
    let x = Math.sign(c) * Math.pow(Math.abs(c), p) * w;
    let y = Math.sign(s) * Math.pow(Math.abs(s), p) * h;
    const z = u * o.length;
    const grain = (noise(x * 55 + (o.seed ?? 0), y * 55, z * 55) - .5) * (o.detail ?? .006);
    const ripples = (noise(x * 11, y * 11, z * 11) - .5) * (o.detail ?? .006) * .4;
    const ends = Math.sin(Math.PI * u) ** .3;
    x += c * (grain + ripples) * ends;
    y += s * (grain + ripples) * ends;
    if (s > 0) y -= (o.groove ?? 0) * Math.exp(-x * x / .007) * Math.sin(Math.PI * u);
    y += profile(o.centerY ?? [0, 0], u);
    x += profile(o.centerX ?? [0, 0], u);
    return new THREE.Vector3(x, y, z);
  };
}

export function mesh(parent: THREE.Object3D, name: string, g: THREE.BufferGeometry, material: THREE.Material, position: V3 = [0, 0, 0]) {
  const m = new THREE.Mesh(g, material);
  m.name = name;
  m.position.set(...position);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function ellipsoid(parent: THREE.Object3D, name: string, pos: V3, scale: V3, material: THREE.Material, detail = 20) {
  const g = new THREE.SphereGeometry(1, detail, Math.max(8, Math.round(detail * .7)));
  g.scale(...scale);
  return mesh(parent, name, g, material, pos);
}

/** Variable-radius organic sweep along a cubic spline; closed at both ends. */
export function sweep(points: V3[], radii: number[], flatten = 1, sides = 10, steps = 28) {
  const curve = new THREE.CatmullRomCurve3(points.map(v3));
  const frames = curve.computeFrenetFrames(steps, false);
  const geom = surfaceGeometry((u, v) => {
    const fi = Math.min(steps, Math.round(u * steps));
    const a = 2 * Math.PI * v, r = Math.max(.0007, profile(radii, u));
    return curve.getPoint(u).addScaledVector(frames.normals[fi], Math.cos(a) * r).addScaledVector(frames.binormals[fi], Math.sin(a) * r * flatten);
  }, steps, sides);
  return geom;
}

const unitGrain = new THREE.SphereGeometry(1, 7, 5);
/** Mesh-level granulation and tapered tactile setae, attached to the rigid shell. */
export function scatterDetails(parent: THREE.Object3D, surface: Surface, material: THREE.Material, hairMaterial: THREE.Material, options: { seed: number; grains: number; hairs: number; size?: number; hairLength?: number; dorsalOnly?: boolean }) {
  const rand = random(options.seed), grains: THREE.BufferGeometry[] = [], hairs: THREE.BufferGeometry[] = [];
  const quat = new THREE.Quaternion(), matrix = new THREE.Matrix4();
  const up = new THREE.Vector3(0, 1, 0);
  const getPoint = () => {
    const u = .06 + rand() * .88;
    const v = options.dorsalOnly ? .035 + rand() * .43 : rand();
    const p = surface(u, v), a = surface(Math.min(.999, u + .001), v).sub(p), b = surface(u, v + .001).sub(p);
    const n = b.cross(a).normalize();
    return { p, n, u, v };
  };
  for (let i = 0; i < options.grains; i++) {
    const { p, n } = getPoint();
    const size = (options.size ?? .013) * (.6 + rand() * .8);
    quat.setFromUnitVectors(up, n);
    matrix.compose(p.addScaledVector(n, -.002), quat, new THREE.Vector3(size, size * .48, size));
    grains.push(unitGrain.clone().applyMatrix4(matrix));
  }
  for (let i = 0; i < options.hairs; i++) {
    const { p, n } = getPoint();
    const len = (options.hairLength ?? .1) * (.45 + rand() * .7);
    const dir = n.clone().add(new THREE.Vector3((rand() - .5) * .5, .16, -.45)).normalize();
    const mid = p.clone().addScaledVector(dir, len * .6);
    const tip = p.clone().addScaledVector(dir, len).addScaledVector(n, .016);
    hairs.push(sweep([p.toArray() as V3, mid.toArray() as V3, tip.toArray() as V3], [.0024, .0016, .0003], 1, 4, 3));
  }
  if (grains.length) { mesh(parent, 'Cuticular_granulation', mergeGeometries(grains)!, material); grains.forEach(g => g.dispose()); }
  if (hairs.length) { mesh(parent, 'Sensory_setae', mergeGeometries(hairs)!, hairMaterial); hairs.forEach(g => g.dispose()); }
}

/** Consolidate only static mesh siblings. Animated Groups remain independently addressable. */
export function consolidate(root: THREE.Group) {
  const groups: THREE.Object3D[] = [];
  root.traverse(o => { if (o instanceof THREE.Group) groups.push(o); });
  for (const g of groups) {
    const batches = new Map<THREE.Material, THREE.Mesh[]>();
    for (const child of g.children) {
      if (!(child instanceof THREE.Mesh) || Array.isArray(child.material)) continue;
      const list = batches.get(child.material) ?? [];
      list.push(child); batches.set(child.material, list);
    }
    for (const [mat, list] of batches) {
      if (list.length < 2) continue;
      const hasColors = list.every(m => m.geometry.hasAttribute('color'));
      const geometries = list.map(m => {
        m.updateMatrix();
        let geom = m.geometry.clone().applyMatrix4(m.matrix);
        if (!geom.index) {
          const inds = Array.from({ length: geom.getAttribute('position').count }, (_, i) => i);
          geom.setIndex(inds);
        }
        if (!hasColors) geom.deleteAttribute('color');
        return geom;
      });
      const combined = mergeGeometries(geometries);
      if (combined) {
        for (const item of list) { g.remove(item); item.geometry.dispose(); }
        mesh(g, `${g.name}_surface`, combined, mat);
      }
      geometries.forEach(geom => geom.dispose());
    }
  }
}

function surfaceNormal(surface: Surface, u: number, v: number) {
  const du = surface(Math.min(1, u + .0005), v).sub(surface(Math.max(0, u - .0005), v));
  const dv = surface(u, Math.min(1, v + .0005)).sub(surface(u, Math.max(0, v - .0005)));
  return dv.cross(du).normalize();
}

/** A closed, thickness-bearing U-shaped plate, not a full ellipsoidal body ring. */
export function solidPlate(surface: Surface, rows = 28, cols = 80, thickness = .024, ventral = false) {
  const pos: number[] = [], uv: number[] = [], color: number[] = [], index: number[] = [];
  const stride = cols + 1, layerSize = (rows + 1) * stride;
  for (let layer = 0; layer < 2; layer++) for (let row = 0; row <= rows; row++) for (let col = 0; col <= cols; col++) {
    const u = row / rows, v = col / cols, p = surface(u, v);
    if (layer) p.addScaledVector(surfaceNormal(surface, u, v), ventral ? thickness : -thickness);
    pos.push(p.x, p.y, p.z);
    // World-scale surface mapping avoids the old stretched, horizontal noise bands.
    uv.push(p.x * 1.8, p.z * 1.8);
    const edge = Math.pow(Math.abs(2 * v - 1), 5);
    const grain = noise(p.x * 13 + 4, p.z * 27, p.y * 17);
    const shade = layer ? .55 : .86 + .11 * grain - .07 * edge;
    color.push(clamp(shade + edge * .045), clamp(shade - edge * .012), clamp(shade * .92 - edge * .03));
  }
  const tri = (a: number, b: number, c: number) => ventral ? index.push(a, c, b) : index.push(a, b, c);
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    const a = row * stride + col, b = a + stride;
    tri(a, a + 1, b); tri(a + 1, b + 1, b);
    tri(a + layerSize, b + layerSize, a + 1 + layerSize);
    tri(a + 1 + layerSize, b + layerSize, b + 1 + layerSize);
  }
  // Join the upper and inner surfaces around all four boundaries.
  const edge = (a: number, b: number) => { tri(a, a + layerSize, b); tri(b, a + layerSize, b + layerSize); };
  for (let c = 0; c < cols; c++) { edge(c + 1, c); edge(rows * stride + c, rows * stride + c + 1); }
  for (let r = 0; r < rows; r++) { edge(r * stride, (r + 1) * stride); edge((r + 1) * stride + cols, r * stride + cols); }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.setIndex(index); geometry.computeVertexNormals();
  return geometry;
}

