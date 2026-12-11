import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, noise, profile, random, smooth } from './util';

/** Procedural feather geometry: a real curved vane surface with a raised rachis,
 * asymmetric vanes, emargination (outer-primary "fingers") and per-vertex plumage
 * coloration. No image assets — geometry and paint are authored in code.
 * Local space: rachis along +Z, vanes spread over ±X, camber dips toward -Y. */
export interface FeatherOptions {
  length: number;
  lead: number[];      // leading-vane widths along the rachis (fraction of length)
  trail: number[];     // trailing-vane widths
  sweep: number;       // how far the tip lags behind the root (fraction of length)
  droop: number;       // downward tip curvature
  twist: number;       // tip rotation about the rachis (radians)
  camber: number;      // vane curvature across the feather
  emargination?: number; // 0..1 narrowness of the outer tip (primaries only)
  segments?: number;
  sides?: number;      // subdivisions per vane
  baseColor: THREE.ColorRepresentation;
  tipColor: THREE.ColorRepresentation;
  edgeColor?: THREE.ColorRepresentation;
  marbling?: number;   // adult golden-eagle pale mottling on inner remiges
  seed: number;
  rachis?: number;     // rachis ridge height
}

export function featherGeometry(o: FeatherOptions): THREE.BufferGeometry {
  const segments = o.segments ?? 14, sides = o.sides ?? 3, rand = random(o.seed);
  const cols = sides * 2 + 1; // -vane ... rachis ... +vane
  const base = new THREE.Color(o.baseColor), tip = new THREE.Color(o.tipColor), edge = new THREE.Color(o.edgeColor ?? o.tipColor);
  const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  const rachisHeight = o.rachis ?? .004;
  const jitter = 1 + (rand() - .5) * .12;
  for (let row = 0; row <= segments; row++) {
    const u = row / segments;
    // Rachis centerline: sweep back and droop down toward the tip.
    const z = u * o.length * jitter;
    const x = -o.sweep * u * u * o.length;
    const y = -o.droop * u * u * o.length + o.droop * .35 * u * o.length;
    const twist = o.twist * u;
    const ct = Math.cos(twist), st = Math.sin(twist);
    const em = o.emargination ? clamp((u - .72) / .28) * o.emargination : 0;
    const leadW = profile(o.lead, u) * (1 - em * .82) * o.length;
    const trailW = profile(o.trail, u) * (1 - em * .45) * o.length;
    const rachisLift = rachisHeight * (1 - u * .82) * (1 - Math.pow(Math.abs(0), 2));
    for (let c = 0; c < cols; c++) {
      const across = c / (cols - 1) * 2 - 1;           // -1 leading … +1 trailing
      const width = across < 0 ? leadW : trailW;
      const localX = across * width;
      const t = Math.abs(across);
      // Camber: vanes droop away from the rachis; rachis itself is a raised ridge.
      const camberY = -o.camber * width * (1 - t * .25) * (0.55 + u * .45);
      const lift = (1 - t) * rachisLift * 2.4;
      const vaneX = localX, vaneY = camberY + lift;
      // Soft, split-looking vane edge: subtle high-frequency notch.
      const edgeNoise = (noise(across * 3 + o.seed, u * 16, 2) - .5) * .05 * width * t;
      pos.push(x + vaneX * ct - vaneY * st, y + vaneX * st + vaneY * ct, z);
      uv.push(c / (cols - 1), u);
      // Plumage paint: base→tip gradient, pale edges, marbling, dark terminal band.
      let color = base.clone().lerp(tip, smooth(u * 1.15));
      color.lerp(edge, Math.pow(t, 2.2) * .55 * (1 - em * .6));
      if (o.marbling) {
        const band = noise(u * 6.5 + o.seed * .13, across * 1.7, 5);
        const mottle = noise(u * 17, across * 4 + o.seed, 9);
        const strength = o.marbling * (1 - Math.abs(across) * .35) * (1 - smooth((u - .82) / .18)) * smooth(u / .12);
        color.lerp(new THREE.Color(0x8f7a5a), clamp((band * .65 + mottle * .45 - .42) * 2.2) * strength);
      }
      if (u > .9) color.lerp(tip, smooth((u - .9) / .1) * .8);
      col.push(color.r, color.g, color.b);
    }
  }
  for (let row = 0; row < segments; row++) for (let c = 0; c < cols - 1; c++) {
    const a = row * cols + c, b = a + cols;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Barb micro-relief shared by every feather material: ridges run from the rachis
 * outward, exactly like real barbules, and drive the normal map only. */
function barbMaps(size = 256) {
  const normals = new Uint8Array(size * size * 4), rough = new Uint8Array(size * size * 4);
  const rand = random(8841);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x;
    // Barbs: fine stripes across the vane (along +u / rachis direction).
    const barb = Math.sin(x * Math.PI * 2 * 26 + noise(x * .05, y * .05, 3) * 9) * .5 + Math.sin(x * Math.PI * 2 * 74) * .18;
    const down = (noise(x * .03, y * .11, 7) - .5) * .35;
    const n = new THREE.Vector3(barb * .55, down, 1).normalize();
    normals.set([Math.round((n.x * .5 + .5) * 255), Math.round((n.y * .5 + .5) * 255), Math.round((n.z * .5 + .5) * 255), 255], i * 4);
    const r = Math.round(120 + noise(x * .04, y * .04, 11) * 60 + rand() * 26);
    rough.set([r, r, r, 255], i * 4);
  }
  const make = (data: Uint8Array, name: string) => {
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    t.name = name; t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
    return t;
  };
  return { normal: make(normals, 'Feather_barbs_256'), roughness: make(rough, 'Feather_roughness_256') };
}

export interface FeatherMaterials {
  contour: THREE.MeshPhysicalMaterial;   // body plumage
  flight: THREE.MeshPhysicalMaterial;    // remiges (primaries + secondaries)
  covert: THREE.MeshPhysicalMaterial;    // wing coverts, tertials, alula
  tail: THREE.MeshPhysicalMaterial;      // rectrices
  nape: THREE.MeshPhysicalMaterial;      // golden crown/nape hackles
  maps: { normal: THREE.DataTexture; roughness: THREE.DataTexture };
}

/** Reference palette for adult Aquila chrysaetos: chocolate-brown body, golden
 * crown/nape, dark unpatterned outer primaries, marbled inner remiges, faint
 * gray tail bands, yellow cere/feet, dark horn beak and black talons. */
export function createFeatherMaterials(): FeatherMaterials {
  const maps = barbMaps();
  const make = (name: string, roughness: number, sheen: number, sheenColor: number, normalScale: number) => new THREE.MeshPhysicalMaterial({
    name, vertexColors: true, side: THREE.DoubleSide, roughness, metalness: 0,
    normalMap: maps.normal, normalScale: new THREE.Vector2(normalScale, normalScale),
    roughnessMap: maps.roughness, sheen, sheenColor: new THREE.Color(sheenColor),
    sheenRoughness: .6, envMapIntensity: .55,
  });
  return {
    contour: make('Body_contour_plumage', .78, .32, 0x5a4326, .8),
    flight: make('Flight_feathers_remiges', .58, .18, 0x3a2c1c, 1.15),
    covert: make('Wing_coverts', .72, .28, 0x4a3826, .9),
    tail: make('Tail_rectrices', .62, .2, 0x3a2c1c, 1.05),
    nape: make('Golden_hackles', .66, .55, 0xc9a04e, .85),
    maps,
  };
}

/** Merge all static meshes that share a material under one node into a single
 * draw call. Feathers that animate individually (remiges, rectrices, alula) are
 * marked `userData.animate` and left addressable. */
export function mergeStaticPlumage(root: THREE.Object3D) {
  const groups: THREE.Object3D[] = [];
  root.traverse(o => { if (o instanceof THREE.Group) groups.push(o); });
  let merged = 0;
  for (const g of groups) {
    const batches = new Map<THREE.Material, THREE.Mesh[]>();
    for (const child of g.children) {
      if (!(child instanceof THREE.Mesh) || child.userData.animate || child.userData.noMerge) continue;
      const list = batches.get(child.material) ?? [];
      list.push(child); batches.set(child.material, list);
    }
    for (const [mat, list] of batches) {
      if (list.length < 2) continue;
      const geometries = list.map(m => {
        m.updateMatrix();
        const geom = m.geometry.clone().applyMatrix4(m.matrix);
        if (!geom.index) geom.setIndex(Array.from({ length: geom.getAttribute('position').count }, (_, i) => i));
        return geom;
      });
      const combined = mergeGeometries(geometries);
      if (combined) {
        for (const item of list) { g.remove(item); item.geometry.dispose(); }
        const mesh = new THREE.Mesh(combined, mat);
        mesh.name = `${g.name}_plumage`;
        mesh.castShadow = true; mesh.receiveShadow = true;
        g.add(mesh); merged += list.length;
      }
      geometries.forEach(x => x.dispose());
    }
  }
  return merged;
}
