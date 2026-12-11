import * as THREE from 'three';
import { noise, random } from './geometry';
import { createSkinAtlas } from './skin-atlas';

function cuticleMaps(size = 512) {
  const heights = new Float32Array(size * size), rough = new Uint8Array(size * size * 4), normals = new Uint8Array(size * size * 4);
  const rand = random(1941);
  // Periodic fine pores, with broad cuticle wrinkles and tiny polished granules.
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x;
    const broad = noise(x * .13, y * .13, 2);
    const fine = noise(x * .49, y * .49, 9);
    heights[i] = broad * .60 + fine * .28 + rand() * .12;
    const r = Math.round(132 + broad * 77 + fine * 24);
    rough.set([r, r, r, 255], i * 4);
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = heights[y * size + (x + 1) % size] - heights[y * size + (x + size - 1) % size];
    const dy = heights[((y + 1) % size) * size + x] - heights[((y + size - 1) % size) * size + x];
    const n = new THREE.Vector3(-dx * 2.8, -dy * 2.8, 1).normalize();
    normals.set([Math.round((n.x * .5 + .5) * 255), Math.round((n.y * .5 + .5) * 255), Math.round((n.z * .5 + .5) * 255), 255], (y * size + x) * 4);
  }
  const texture = (data: Uint8Array, name: string) => {
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    t.name = name; t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true; t.needsUpdate = true; t.anisotropy = 4;
    return t;
  };
  return { normal: texture(normals, 'Cuticle_microrelief_512'), roughness: texture(rough, 'Cuticle_roughness_512') };
}

export function createMaterials() {
  const maps = cuticleMaps();
  const chitin = (name: string, color: string, roughness: number, normalScale: number) => new THREE.MeshPhysicalMaterial({
    name, color, roughness, metalness: .025, clearcoat: .22, clearcoatRoughness: .24,
    normalMap: maps.normal, normalScale: new THREE.Vector2(normalScale, normalScale),
    roughnessMap: maps.roughness, envMapIntensity: .52,
  });
  const headMaps = createSkinAtlas('prosoma');
  const abdominalMaps = createSkinAtlas('mesosoma');
  const regional = (name: string, maps: ReturnType<typeof createSkinAtlas>, roughness: number) => new THREE.MeshPhysicalMaterial({
    name, color: '#ffffff', map: maps.color, normalMap: maps.normal, roughnessMap: maps.roughness,
    normalScale: new THREE.Vector2(.48, .48), roughness, metalness: 0, ior: 1.48,
    clearcoat: .17, clearcoatRoughness: .28, envMapIntensity: .46,
  });
  const shell = regional('Sculpted_prosomal_chitin', headMaps, .50);
  const tergite = regional('Mesosomal_dorsal_cuticle', abdominalMaps, .54);
  tergite.normalScale.set(.40, .40); tergite.vertexColors = true;
  const pleura = new THREE.MeshStandardMaterial({ name: 'Pleural_fold_membrane', color: '#30271c', roughness: .94, metalness: 0 });
  const chela = chitin('Granular_reddish_black_chelae', '#1a100c', .65, .38);
  const legs = chitin('Walking_leg_cuticle', '#19130d', .51, .25);
  const tail = chitin('Carinate_metasomal_cuticle', '#10150e', .50, .32);
  const ridge = chitin('Polished_cuticle_carinae', '#161910', .52, .28);
  const membrane = new THREE.MeshStandardMaterial({ name: 'Arthrodial_joint_membrane', color: '#3d2d1a', roughness: .87, metalness: 0 });
  const prosomalMembrane = new THREE.MeshStandardMaterial({ name: 'Prosomal_arthrodial_membrane', color: '#1b1711', roughness: .93, metalness: 0 });
  const ventral = chitin('Ventral_sternites', '#3c3023', .70, .2);
  const telson = chitin('Amber_telson_vesicle', '#56250c', .40, .23);
  const sting = new THREE.MeshPhysicalMaterial({ name: 'Sclerotized_aculeus', color: '#27150c', metalness: .04, roughness: .24, clearcoat: .7 });
  const eye = new THREE.MeshPhysicalMaterial({ name: 'Ocelli', color: '#050706', roughness: .105, clearcoat: .9, metalness: 0 });
  const setae = new THREE.MeshStandardMaterial({ name: 'Tactile_setae', color: '#756049', roughness: .67, metalness: 0 });
  return { shell, tergite, pleura, prosomalMembrane, chela, legs, tail, ridge, membrane, ventral, telson, sting, eye, setae };
}
export type ScorpionMaterials = ReturnType<typeof createMaterials>;
