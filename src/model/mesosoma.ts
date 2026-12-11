import * as THREE from 'three';
import { clamp, mesh, noise, profile, random, solidPlate, surfaceGeometry, sweep, type Surface, type V3 } from './geometry';
import type { ScorpionMaterials } from './materials';
import { addCuticleGrains, mapAnatomicalUVs } from './prosoma';

export interface AbdominalSegment {
  node: THREE.Group;
  length: number;
  advance: number;
  start: number;
  dorsal: Surface;
}
export interface MesosomaRig {
  root: THREE.Group;
  segments: AbdominalSegment[];
  socket: THREE.Group;
}

export const ABDOMEN_LENGTHS = [.21, .25, .29, .33, .34, .34, .34];
export const TERGITE_OVERLAP = .020;
const TOTAL_LENGTH = ABDOMEN_LENGTHS.reduce((a, b) => a + b, 0) - TERGITE_OVERLAP * 6;
const HALF_WIDTHS = [.635, .78, .88, .93, .925, .87, .73, .455];
const DORSAL_HEIGHTS = [.978, 1.037, 1.090, 1.111, 1.093, 1.065, .990, .875];
const ROOT_Y = .70;
const gaussian = (x: number, radius: number) => Math.exp(-(x / radius) * (x / radius));

const group = (parent: THREE.Object3D, name: string, position: V3 = [0, 0, 0]) => {
  const node = new THREE.Group(); node.name = name; node.position.set(...position); parent.add(node); return node;
};

function surfaceNormal(surface: Surface, u: number, v: number) {
  const du = surface(Math.min(1, u + .0005), v).sub(surface(Math.max(0, u - .0005), v));
  const dv = surface(u, Math.min(1, v + .0005)).sub(surface(u, Math.max(0, v - .0005)));
  return dv.cross(du).normalize();
}

/** Continuous abdominal envelope, with a narrow lip rather than a bulging ring at each suture. */
export function tergiteSurface(segment: number, start: number, length: number): Surface {
  return (u, v) => {
    const s = clamp((start + u * length) / TOTAL_LENGTH);
    const across = Math.sin((v - .5) * Math.PI);
    const width = profile(HALF_WIDTHS, s) * (1 + .0025 * Math.sin(u * 7 + segment * .77) * across);
    const x = across * width;
    const lateralHeight = .637 - .020 * s;
    const height = profile(DORSAL_HEIGHTS, s);
    const arch = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(across), 3.15)), .58);
    const lip = .0065 * gaussian(u - .94, .048);
    const anteriorRebate = -.012 * gaussian(u, .07);
    const fine = (noise(x * 41 + 8, (start + u * length) * 54, 7) - .5) * .00045;
    // Low, paired posterior carinae only on tergite VII; no oversized ribs on I–VI.
    const keels = segment === 6 ? .026 * Math.sin(Math.PI * u) ** 1.3 * (gaussian(across - .44, .052) + gaussian(across + .44, .052)) : 0;
    const sigilla = segment > 0 && segment < 6 ? -.0065 * gaussian(u - .40, .20) * (gaussian(across - .34, .12) + gaussian(across + .34, .12)) : 0;
    const mesoscopic = (noise(x * 21 + segment * 2.4, (start + u * length) * 34, 13) - .5) * .0023;
    const y = lateralHeight + (height - lateralHeight) * arch + (lip + anteriorRebate + fine + keels + sigilla + mesoscopic) * arch - ROOT_Y;
    // Swept, gently recurved sutures, continuous from one plate to the next.
    const bow = .027 * (1 - across * across) * Math.sin(Math.PI * s * .9);
    return new THREE.Vector3(x, y, -u * length + bow);
  };
}

export function buildMesosoma(body: THREE.Group, m: ScorpionMaterials, landmarks: Record<string, THREE.Object3D>): MesosomaRig {
  const root = group(body, 'Mesosoma', [0, ROOT_Y, -.17]);
  const segments: AbdominalSegment[] = [];
  let parent: THREE.Object3D = root, start = 0;
  for (let i = 0; i < 7; i++) {
    const length = ABDOMEN_LENGTHS[i];
    const node = group(parent, `Tergite_${i + 1}`, i ? [0, 0, -segments[i - 1].advance] : [0, 0, 0]);
    const surface = tergiteSurface(i, start, length);
    const geometry = solidPlate(surface, i === 6 ? 40 : 32, 96, .023);
    mesh(node, `Dorsal_sclerite_${i + 1}`, geometry, m.tergite);
    addCuticleGrains(node, surface, m.tergite, 3229 + i * 113, 115, .0052);
    node.userData.anatomy = { region: 'mesosoma', tergite: i + 1, construction: 'thickness-bearing dorsal shell; not a circumferential ring' };

    // The darker pleural tissue is a distinct lower volume, mostly hidden under the
    // overhanging dorsal plate. Fine folds remain visible laterally, not across the back.
    // Capture start by value: surfaces are also retained for geometry tests.
    const membraneStart = start;
    const sideSurface: Surface = (u, v) => {
      const s = clamp((membraneStart + u * length) / TOTAL_LENGTH), a = v * Math.PI * 2;
      const side = Math.abs(Math.cos(a));
      const w = profile(HALF_WIDTHS, s) * .954 + (.0038 * Math.sin(u * Math.PI * 15 + i * .7) + .002 * Math.sin(u * Math.PI * 27 + i * 1.13)) * side ** 8;
      return new THREE.Vector3(Math.cos(a) * w, -.143 + Math.sin(a) * .116, -u * (length + .006));
    };
    const membraneGeometry = surfaceGeometry(sideSurface, 20, 40);
    // surfaceGeometry expects +Z. The membrane runs toward -Z, so invert winding.
    const mi = membraneGeometry.index!;
    for (let n = 0; n < mi.count; n += 3) { const t = mi.getX(n + 1); mi.setX(n + 1, mi.getX(n + 2)); mi.setX(n + 2, t); }
    membraneGeometry.computeVertexNormals();
    mesh(node, `Pleura_${i + 1}`, membraneGeometry, m.pleura);

    // Narrow posterior overlap: a cuticular edge, not the previous rounded tube.
    const rim: V3[] = [];
    for (let j = 0; j <= 44; j++) {
      const p = surface(.965, .015 + j / 44 * .970);
      p.y += .0015; rim.push(p.toArray() as V3);
    }
    mesh(node, 'Posterior_overlap_lip', sweep(rim, [.002, .0045, .0045, .002], .55, 5, 48), m.tergite);

    // Sparse genuine mesh setae and marginal microgranules. Placement is authored,
    // not a claimed taxonomic trichobothrial map.
    const rand = random(272 + i * 37);
    for (const side of [-1, 1]) {
      for (let h = 0; h < 8; h++) {
        const u = .16 + rand() * .71, v = side < 0 ? .028 + rand() * .07 : .902 + rand() * .07;
        const p = surface(u, v), normal = surfaceNormal(surface, u, v);
        const mid = p.clone().addScaledVector(normal, .032).add(new THREE.Vector3(side * .015, .015, -.010));
        const tip = p.clone().addScaledVector(normal, .057 + rand() * .026).add(new THREE.Vector3(side * .034, .027, -.025));
        mesh(node, 'Marginal_seta', sweep([p.toArray() as V3, mid.toArray() as V3, tip.toArray() as V3], [.0021, .0013, .0003], 1, 4, 3), m.setae);
      }
      for (let g = 0; g < 16; g++) {
        const u = .09 + rand() * .83, v = side < 0 ? .06 + rand() * .065 : .875 + rand() * .065;
        const p = surface(u, v), normal = surfaceNormal(surface, u, v);
        const end = p.clone().addScaledVector(normal, .006 + rand() * .004);
        mesh(node, 'Marginal_cuticle_granule', sweep([p.toArray() as V3, end.toArray() as V3], [.005 + rand() * .003, .001], .9, 5, 3), m.ridge);
      }
    }
    if (i >= 2) {
      const ss = start;
      const sternite: Surface = (u, v) => {
        const a = (v * 2 - 1), s = clamp((ss + u * length) / TOTAL_LENGTH), w = profile(HALF_WIDTHS, s) * .76;
        return new THREE.Vector3(a * w, -.248 + .031 * a * a, -(.032 + u * (length - .045)));
      };
      mesh(node, `Sternite_${i + 1}`, solidPlate(sternite, 12, 30, .019, true), m.ventral);
      if (i < 6) for (const side of [-1, 1]) {
        const w = profile(HALF_WIDTHS, (start + length * .5) / TOTAL_LENGTH);
        const x = side * w * .52;
        mesh(node, 'Book_lung_slit', sweep([[x - side * .048, -.239, -length * .40], [x + side * .040, -.236, -length * .60]], [.008, .006], .23, 7, 10), m.sting);
      }
    }
    const chartStart = start;
    mapAnatomicalUVs(node, m.tergite, p => {
      const s = clamp((chartStart - p.z) / TOTAL_LENGTH), w = profile(HALF_WIDTHS, s);
      return [.5 + Math.asin(clamp(p.x / w, -.99999, .99999)) / Math.PI, s];
    });
    segments.push({ node, length, advance: length - TERGITE_OVERLAP, start, dorsal: surface });
    start += length - TERGITE_OVERLAP; parent = node;
  }
  const last = segments[6];
  const socket = group(last.node, 'Metasomal_socket', [0, .655 - ROOT_Y, -last.length + .020]);
  landmarks.mesosoma = group(segments[3].node, 'Mesosoma_label', [.58, .40, -.16]);
  return { root, segments, socket };
}
