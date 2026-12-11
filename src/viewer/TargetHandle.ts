import * as THREE from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { TargetController } from '../model/TargetController';
import type { V3 } from '../model/geometry';
import { DEFAULT_TARGET, targetPresets, type TargetKind } from '../model/targeting';

/** The amber sphere is the collision object; the ring and stem are draggable
 * controller helpers. Drag X/Z; Shift-drag Y. Orbit is suspended only for a handle drag. */
export class TargetHandle {
  group = new THREE.Group();
  object: THREE.Mesh;
  private halo: THREE.Mesh;
  private floorRing: THREE.Mesh;
  private dot: THREE.Mesh;
  private stem: THREE.LineSegments;
  private ray = new THREE.Raycaster();
  private pick: THREE.Mesh;
  private drag: { id: number; plane: THREE.Plane; start: THREE.Vector3; original: THREE.Vector3; vertical: boolean; orbit: boolean } | null = null;
  enabled = false;
  constructor(private canvas: HTMLCanvasElement, private camera: THREE.Camera, private orbit: OrbitControls, private controller: TargetController, private move: (position: V3) => void) {
    this.group.name = 'Target_controller_helpers';
    const sphereMaterial = new THREE.MeshStandardMaterial({ color: '#cb8950', roughness: .58, metalness: .06 });
    this.object = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), sphereMaterial);
    this.object.name = 'Controller_target'; this.object.castShadow = true; this.object.receiveShadow = true;
    this.halo = new THREE.Mesh(new THREE.TorusGeometry(1, .035, 6, 72), new THREE.MeshBasicMaterial({ color: '#a3743c', transparent: true, opacity: .72, depthTest: false }));
    this.halo.renderOrder = 20;
    this.floorRing = new THREE.Mesh(new THREE.TorusGeometry(1, .025, 5, 56), new THREE.MeshBasicMaterial({ color: '#a49779', transparent: true, opacity: .45 }));
    this.floorRing.rotation.x = -Math.PI / 2;
    this.dot = new THREE.Mesh(new THREE.SphereGeometry(.026, 12, 8), new THREE.MeshBasicMaterial({ color: '#f4f7c6' }));
    this.stem = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineDashedMaterial({ color: '#a49779', transparent: true, opacity: .5, dashSize: .05, gapSize: .04 }));
    this.pick = new THREE.Mesh(new THREE.SphereGeometry(.32, 12, 10), new THREE.MeshBasicMaterial({ visible: false }));
    this.group.add(this.object, this.halo, this.floorRing, this.dot, this.stem, this.pick);
    this.canvas.addEventListener('pointerdown', this.down, true);
    this.canvas.addEventListener('pointermove', this.pointerMove, true);
    this.canvas.addEventListener('pointerup', this.up, true);
    this.canvas.addEventListener('pointercancel', this.up, true);
    this.canvas.addEventListener('lostpointercapture', this.lost, true);
    this.canvas.addEventListener('keydown', this.keydown);
    this.canvas.tabIndex = 0;
  }
  private setRay(event: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2((event.clientX - r.left) / r.width * 2 - 1, -(event.clientY - r.top) / r.height * 2 + 1), this.camera);
  }
  private down = (event: PointerEvent) => {
    if (!this.enabled || event.button !== 0) return;
    this.pick.scale.setScalar(event.pointerType === 'touch' ? 1.65 : 1);
    this.group.updateMatrixWorld(true); this.setRay(event);
    if (!this.ray.intersectObject(this.pick, false).length) return;
    const original = new THREE.Vector3(...this.controller.settings.position);
    const normal = event.shiftKey ? this.camera.getWorldDirection(new THREE.Vector3()) : new THREE.Vector3(0, 1, 0);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, original);
    const start = this.ray.ray.intersectPlane(plane, new THREE.Vector3()); if (!start) return;
    event.preventDefault(); event.stopImmediatePropagation(); this.canvas.focus({ preventScroll: true });
    this.drag = { id: event.pointerId, plane, start, original, vertical: event.shiftKey, orbit: this.orbit.enabled };
    this.orbit.enabled = false; this.canvas.setPointerCapture(event.pointerId); this.canvas.style.cursor = 'grabbing';
  };
  private pointerMove = (event: PointerEvent) => {
    if (!this.enabled) return;
    this.setRay(event);
    if (this.drag && event.pointerId === this.drag.id) {
      event.preventDefault(); event.stopImmediatePropagation();
      const point = this.ray.ray.intersectPlane(this.drag.plane, new THREE.Vector3()); if (!point) return;
      const delta = point.sub(this.drag.start), p = this.drag.original.clone();
      if (this.drag.vertical) p.y += delta.y; else { p.x += delta.x; p.z += delta.z; }
      this.move(this.constrain(p)); return;
    }
    this.canvas.style.cursor = this.ray.intersectObject(this.pick, false).length ? 'grab' : '';
  };
  private constrain(p: THREE.Vector3): V3 {
    return [THREE.MathUtils.clamp(p.x, -2.75, 2.75), THREE.MathUtils.clamp(p.y, .45, 2.5), THREE.MathUtils.clamp(p.z, .65, 3.9)];
  }
  private up = (event: PointerEvent) => {
    if (!this.drag || event.pointerId !== this.drag.id) return;
    event.preventDefault(); event.stopImmediatePropagation();
    const orbit = this.drag.orbit; this.drag = null; this.orbit.enabled = orbit; this.canvas.style.cursor = 'grab';
    if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
  };
  private lost = () => { if (this.drag) { this.orbit.enabled = this.drag.orbit; this.drag = null; } };
  private keydown = (event: KeyboardEvent) => {
    if (!this.enabled || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault(); event.stopPropagation();
    const p = new THREE.Vector3(...this.controller.settings.position), step = .06;
    if (event.key === 'ArrowLeft') p.x -= step;
    if (event.key === 'ArrowRight') p.x += step;
    if (event.key === 'ArrowUp') event.shiftKey ? p.y += step : p.z -= step;
    if (event.key === 'ArrowDown') event.shiftKey ? p.y -= step : p.z += step;
    this.move(this.constrain(p));
  };
  update(enabled: boolean, demo?: TargetKind) {
    this.enabled = enabled; this.group.visible = enabled || !!demo;
    if (!enabled) this.lost();
    if (!enabled && !demo) return;
    this.halo.visible = this.floorRing.visible = this.stem.visible = this.pick.visible = enabled;
    if (demo && !enabled) {
      this.dot.visible = false; this.object.position.set(...targetPresets(demo).front); this.object.scale.setScalar(DEFAULT_TARGET.radius);
      (this.object.material as THREE.MeshStandardMaterial).color.set('#cb8950'); this.group.updateMatrixWorld(true); return;
    }
    const c = this.controller, p = new THREE.Vector3(...c.settings.position), r = c.settings.radius;
    const feedback = c.feedback();
    const color = feedback.result === 'hit' ? '#6f9967' : feedback.result === 'miss' ? '#b97964' : !feedback.reachable ? '#b98e48' : '#cb8950';
    (this.object.material as THREE.MeshStandardMaterial).color.set(color);
    this.object.position.copy(p); this.object.scale.setScalar(r); this.pick.position.copy(p);
    this.halo.position.copy(p); this.halo.scale.setScalar(r * 1.62); this.halo.lookAt(this.camera.position);
    this.floorRing.position.set(p.x, -.033, p.z); this.floorRing.scale.setScalar(r * 1.5);
    const positions = this.stem.geometry.getAttribute('position');
    positions.setXYZ(0, p.x, -.02, p.z); positions.setXYZ(1, p.x, Math.max(0, p.y - r), p.z); positions.needsUpdate = true; this.stem.computeLineDistances();
    this.dot.visible = feedback.reachable && c.settings.kind === 'sting'; this.dot.position.copy(c.plan.contact);
    this.group.updateMatrixWorld(true);
  }
  screen(width: number, height: number) {
    const p = new THREE.Vector3(...this.controller.settings.position); p.y += .015; p.project(this.camera);
    return { x: (p.x * .5 + .5) * width, y: (-p.y * .5 + .5) * height, visible: p.z > -1 && p.z < 1 && Math.abs(p.x) < .94 && Math.abs(p.y) < .93 };
  }
  dispose() {
    this.lost(); this.canvas.removeEventListener('pointerdown', this.down, true); this.canvas.removeEventListener('pointermove', this.pointerMove, true);
    this.canvas.removeEventListener('pointerup', this.up, true); this.canvas.removeEventListener('pointercancel', this.up, true); this.canvas.removeEventListener('lostpointercapture', this.lost, true);
    this.canvas.removeEventListener('keydown', this.keydown); this.canvas.style.cursor = '';
  }
}
