import * as THREE from 'three';
import { clamp, noise, random, smooth } from './geometry';

export type SkinRegion = 'prosoma' | 'mesosoma';
const gaussian = (x: number, r: number) => Math.exp(-(x * x) / (r * r));

/** Original anatomical-space PBR paint, not a photographic texture or scan.
 * Separate broad pigmentation, cellular microrelief and pore scales keep the
 * cuticle from looking like uniformly brushed metal. UVs are mapped once across
 * the whole shield/abdomen, rather than stretched onto every short segment. */
export function createSkinAtlas(region: SkinRegion, size = 1024) {
  const rand = random(region === 'prosoma' ? 19783 : 61329);
  const height = new Float32Array(size * size), relief = new Float32Array(size * size);
  const color = new Uint8Array(size * size * 4), roughness = new Uint8Array(size * size * 4), normal = new Uint8Array(size * size * 4);
  const head = region === 'prosoma';
  const widthAt = (s: number) => head ? .84 + .13 * Math.sin(s * Math.PI) - .12 * smooth((s - .78) / .22) : .72 + .26 * Math.sin(Math.PI * s) - .21 * smooth((s - .80) / .2);
  const edgeAt = (u: number, s: number) => smooth((Math.abs(u * 2 - 1) / widthAt(s) - .49) / .43);
  // Non-periodic, jittered microdomes: denser and stronger near the cuticle margins.
  const cells = head ? 106 : 126, cell = size / cells;
  for (let cy = 0; cy < cells; cy++) for (let cx = 0; cx < cells; cx++) {
    const px = (cx + .12 + .76 * rand()) * cell, py = (cy + .12 + .76 * rand()) * cell;
    const u = px / size, s = py / size, edge = edgeAt(u, s);
    if (rand() > (head ? .47 + edge * .47 : .58 + edge * .34)) continue;
    const r = (head ? 1.8 : 1.45) + rand() * (head ? 2.4 : 1.9) + edge * .7;
    const amplitude = (.08 + rand() * .16) * (head ? .46 + edge * 1.1 : .38 + edge * .90);
    const limit = Math.ceil(r * 2.2);
    for (let dy = -limit; dy <= limit; dy++) for (let dx = -limit; dx <= limit; dx++) {
      const x = Math.floor(px) + dx, y = Math.floor(py) + dy;
      if (x < 0 || x >= size || y < 0 || y >= size) continue;
      const d = ((x - px) ** 2 + (y - py) ** 2) / (r * r);
      const h = amplitude * Math.exp(-d * 1.25);
      height[y * size + x] += h; relief[y * size + x] += h;
    }
  }
  // Isolated tiny pits. Their distribution is original surface detail, not a
  // taxonomically accurate sensory-organ map.
  const pits = head ? 2300 : 3800;
  for (let i = 0; i < pits; i++) {
    const px = rand() * size, py = rand() * size, radius = .65 + rand() * .65;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const x = Math.floor(px) + dx, y = Math.floor(py) + dy;
      if (x >= 0 && x < size && y >= 0 && y < size) height[y * size + x] -= .07 * Math.exp(-((x - px) ** 2 + (y - py) ** 2) / (radius * radius));
    }
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / (size - 1), s = y / (size - 1), across = u * 2 - 1, i = y * size + x;
    const edge = edgeAt(u, s);
    const broad = noise(u * 12 + (head ? 1 : 7), s * 15, 3);
    const medium = noise(u * 64, s * 71, 19), fine = rand();
    const polish = head ? gaussian(across, .39) * gaussian(s - .59, .31) : gaussian(across, .52) * (.72 + .28 * Math.sin(s * 17));
    const warm = edge * .55 + .20 * smooth((broad - .58) / .24);
    // Low-albedo green-black fields, warmer margins; no bright "wear" stripes.
    const shade = 15.5 + broad * 7.8 + medium * 2.4 + edge * 2.0 - polish * 2.2;
    color.set([Math.round(shade + warm * 4.8), Math.round(shade + 1.9 - warm * 1.8), Math.round(shade - 1.2 - warm * 3.4), 255], i * 4);
    const r = clamp(.70 + edge * .15 - polish * .13 + (broad - .5) * .08 + (medium - .5) * .035 - relief[i] * .12);
    const rough = Math.round(r * 255); roughness.set([rough, rough, rough, 255], i * 4);
    height[i] += (medium - .5) * .025 + (fine - .5) * .014;
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x;
    const dx = height[y * size + Math.min(size - 1, x + 1)] - height[y * size + Math.max(0, x - 1)];
    const dy = height[Math.min(size - 1, y + 1) * size + x] - height[Math.max(0, y - 1) * size + x];
    const n = new THREE.Vector3(-dx * 3.4, -dy * 3.4, 1).normalize();
    normal.set([Math.round((n.x * .5 + .5) * 255), Math.round((n.y * .5 + .5) * 255), Math.round((n.z * .5 + .5) * 255), 255], i * 4);
  }
  const make = (data: Uint8Array, channel: string, srgb = false) => {
    const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    texture.name = `${region}_${channel}_${size}`;
    texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.minFilter = THREE.LinearMipmapLinearFilter; texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = true; texture.anisotropy = 8; texture.needsUpdate = true;
    return texture;
  };
  return { color: make(color, 'pigmentation', true), roughness: make(roughness, 'roughness'), normal: make(normal, 'pores_and_microdomes') };
}
