import * as THREE from 'three';
import { profile, type V3 } from './geometry';

// Shared with the actual meshed chela. These are tooth tips, not arbitrary
// hand origins: a grasp is measured against BOTH of these material points.
export const DACTYL_PIVOT: V3 = [-.255, -.027, .82];
export const DACTYL_PATH: V3[] = [[0, 0, 0], [.135, -.002, .30], [.28, -.004, .64], [.285, .002, .87], [.245, .008, .966]];
export const DACTYL_RADII = [.145, .110, .065, .027, .0018];
export const FIXED_CONTACT = new THREE.Vector3(.120, -.031, 1.432); // Fixed denticle 7.
const curve = new THREE.CatmullRomCurve3(DACTYL_PATH.map(p => new THREE.Vector3(...p)));
const tooth = 5, u = .17 + tooth * .065;
const tangent = curve.getTangent(u);
const edge = new THREE.Vector3(tangent.z, 0, -tangent.x).normalize();
export const MOVING_CONTACT = curve.getPoint(u).addScaledVector(edge, profile(DACTYL_RADII, u) * .78 + .027 - tooth * .001);
export const NEEDLE_TANGENT = new THREE.Vector3(0, -.132, -.002).normalize();

export function jawContacts(angle: number) {
  const moving = MOVING_CONTACT.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), angle).add(new THREE.Vector3(...DACTYL_PIVOT));
  return { fixed: FIXED_CONTACT.clone(), moving, midpoint: moving.clone().add(FIXED_CONTACT).multiplyScalar(.5), gap: moving.distanceTo(FIXED_CONTACT) };
}
export function jawAngleForRadius(radius: number) {
  let low = -.82, high = 0;
  for (let i = 0; i < 38; i++) {
    const angle = (low + high) * .5;
    if (jawContacts(angle).gap > radius * 2) low = angle; else high = angle;
  }
  return (low + high) * .5;
}
