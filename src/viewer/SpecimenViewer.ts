import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createScorpion, type ScorpionRig } from '../model/scorpion';
import { bakeClips, bakeTargetTake, MOTIONS, poseScorpion, type MotionName } from '../model/motion';
import { noise, random } from '../model/geometry';
import { TargetController, type TargetFeedback } from '../model/TargetController';
import { DEFAULT_TARGET, TARGET_PRESETS, targetPresets, type TargetSettings } from '../model/targeting';
import { TargetHandle } from './TargetHandle';

export type Appearance = 'natural' | 'clay' | 'wireframe';
export type Lighting = 'studio' | 'habitat' | 'uv';
export type ViewName = 'perspective' | 'top' | 'side' | 'front';
export interface ViewerState {
  motion: MotionName;
  playing: boolean;
  loop: boolean;
  speed: number;
  appearance: Appearance;
  lighting: Lighting;
  orbit: boolean;
  annotations: boolean;
  targetMode: boolean;
}
export interface TickInfo {
  time: number;
  fps: number;
  playing: boolean;
  pins: Record<string, { x: number; y: number; visible: boolean }>;
  target?: TargetFeedback & { screen: { x: number; y: number; visible: boolean } };
}
const DEFAULT_VIEW = new THREE.Vector3(7.7, 5.8, 8.8);
const TARGET = new THREE.Vector3(0, 1.22, .42);

export class SpecimenViewer {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  rig: ScorpionRig;
  targetController: TargetController;
  targetHandle: TargetHandle;
  state: ViewerState;
  time = 0;
  private frame = 0;
  private lastFrame = 0;
  private lastNotify = 0;
  private resizeObserver: ResizeObserver;
  private environment: THREE.WebGLRenderTarget;
  private floor: THREE.Mesh;
  private grid: THREE.GridHelper;
  private key: THREE.DirectionalLight;
  private fill: THREE.DirectionalLight;
  private rim: THREE.DirectionalLight;
  private ambient: THREE.HemisphereLight;
  private baseline = new Map<THREE.Material, { color: THREE.Color; map: THREE.Texture | null; normalMap: THREE.Texture | null; roughnessMap: THREE.Texture | null; roughness: number; metalness: number }>();
  private notify: (tick: TickInfo) => void;
  private onError: (error: string) => void;
  private cameraTween: { from: THREE.Vector3; to: THREE.Vector3; fromTarget: THREE.Vector3; start: number } | null = null;
  private disposed = false;
  private exporting = false;
  private dirty = true;
  private width = 1;
  private height = 1;
  private onVisibilityChange = () => { this.lastFrame = 0; };
  private onContextLost = (e: Event) => { e.preventDefault(); this.onError('The 3D graphics context was interrupted. Reload the page to restore the specimen.'); };

  constructor(container: HTMLElement, state: ViewerState, notify: (tick: TickInfo) => void, onError: (error: string) => void) {
    this.state = { ...state }; this.notify = notify; this.onError = onError;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.07;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.VSMShadowMap;
    this.renderer.domElement.setAttribute('aria-label', 'Interactive three-dimensional emperor scorpion. Drag to orbit, scroll to zoom, or use the camera view buttons.');
    this.renderer.domElement.setAttribute('role', 'img');
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    container.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#edeee7');
    this.scene.fog = new THREE.Fog('#edeee7', 22, 60);
    this.camera = new THREE.PerspectiveCamera(36, 1, .05, 120);
    this.camera.position.copy(DEFAULT_VIEW);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(TARGET);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = .07;
    this.controls.minDistance = 5.1;
    this.controls.maxDistance = 24;
    this.controls.maxPolarAngle = Math.PI * .57;
    this.controls.autoRotateSpeed = .6;
    this.controls.zoomSpeed = .7;
    this.controls.addEventListener('start', () => { this.cameraTween = null; });
    this.controls.update();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.environment = pmrem.fromScene(room, .025);
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = .65;
    room.dispose(); pmrem.dispose();
    this.ambient = new THREE.HemisphereLight('#f8f7ec', '#6d6759', .8);
    this.scene.add(this.ambient);
    this.key = new THREE.DirectionalLight('#fff7e8', 2.8);
    this.key.position.set(-3, 8, 5); this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.camera.left = -7; this.key.shadow.camera.right = 7;
    this.key.shadow.camera.top = 7; this.key.shadow.camera.bottom = -7;
    this.key.shadow.camera.near = .5; this.key.shadow.camera.far = 24;
    this.key.shadow.bias = -.00025; this.key.shadow.normalBias = .025;
    this.key.shadow.radius = 4;
    this.key.shadow.blurSamples = 8;
    this.scene.add(this.key);
    this.fill = new THREE.DirectionalLight('#e6edec', .7); this.fill.position.set(6, 4, -2); this.scene.add(this.fill);
    this.rim = new THREE.DirectionalLight('#f7e1ba', 1.7); this.rim.position.set(-4, 5, -5); this.scene.add(this.rim);

    const sand = this.createGroundTexture();
    const floorMat = new THREE.MeshStandardMaterial({ color: '#c9c7bb', roughness: .97, metalness: 0, map: sand, bumpMap: sand, bumpScale: .006 });
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), floorMat);
    this.floor.rotation.x = -Math.PI / 2; this.floor.position.y = -.052;
    this.floor.receiveShadow = true; this.scene.add(this.floor);
    this.grid = new THREE.GridHelper(100, 100, '#b4b9a9', '#b4b9a9');
    this.grid.position.y = -.049;
    const gm = this.grid.material as THREE.LineBasicMaterial; gm.transparent = true; gm.opacity = .10; gm.depthWrite = false;
    this.scene.add(this.grid);
    this.rig = createScorpion();
    this.scene.add(this.rig.root);
    this.targetController = new TargetController(this.rig, DEFAULT_TARGET);
    this.targetHandle = new TargetHandle(this.renderer.domElement, this.camera, this.controls, this.targetController, position => this.setTarget({ ...this.targetController.settings, position }));
    this.scene.add(this.targetHandle.group);
    for (const mat of Object.values(this.rig.materials)) this.baseline.set(mat, { color: mat.color.clone(), map: mat.map, normalMap: mat.normalMap, roughnessMap: mat.roughnessMap, roughness: mat.roughness, metalness: mat.metalness });
    if (this.state.targetMode) this.targetController.pose(); else poseScorpion(this.rig, this.state.motion, 0);
    this.setAppearance(state.appearance, state.lighting);
    this.resizeObserver = new ResizeObserver(entries => {
      const rect = entries[0].contentRect;
      this.width = Math.max(1, rect.width); this.height = Math.max(1, rect.height);
      this.renderer.setSize(this.width, this.height);
      this.camera.aspect = this.width / this.height;
      this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(36 / 2)) * Math.max(1, 1.17 / this.camera.aspect)));
      this.camera.updateProjectionMatrix();
      this.dirty = true;
    });
    this.resizeObserver.observe(container);
    this.frame = requestAnimationFrame(this.animate);
  }

  private createGroundTexture() {
    const size = 512, data = new Uint8Array(size * size * 4), rand = random(661);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const v = 223 + (noise(x * .16, y * .16, 3) - .5) * 20 + rand() * 18;
      data.set([v, v, v - 2, 255], (y * size + x) * 4);
    }
    const t = new THREE.DataTexture(data, size, size); t.needsUpdate = true;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(110, 110);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    return t;
  }

  setState(state: ViewerState) {
    this.dirty = true;
    if (state.targetMode !== this.state.targetMode) { this.targetController.cancel(); this.time = 0; this.lastFrame = 0; }
    if (state.motion !== this.state.motion) { this.time = 0; this.lastFrame = 0; }
    if (state.appearance !== this.state.appearance || state.lighting !== this.state.lighting) this.setAppearance(state.appearance, state.lighting);
    if (state.playing && !this.state.playing && this.time >= MOTIONS[state.motion].duration) this.time = 0;
    this.state = { ...state };
    this.controls.autoRotate = state.orbit;
  }

  setTarget(settings: TargetSettings) { this.targetController.setSettings(settings); this.dirty = true; }
  attackTarget() { const result = this.targetController.attack(); this.dirty = true; this.lastFrame = 0; return result; }

  seek(time: number) { this.dirty = true; this.time = THREE.MathUtils.clamp(time, 0, MOTIONS[this.state.motion].duration); }

  private applyMaterials(appearance: Appearance, lighting: Lighting) {
    for (const mat of Object.values(this.rig.materials)) {
      const base = this.baseline.get(mat)!;
      mat.color.copy(base.color); mat.map = base.map;
      mat.normalMap = base.normalMap; mat.roughnessMap = base.roughnessMap;
      mat.roughness = base.roughness; mat.metalness = base.metalness;
      mat.wireframe = appearance === 'wireframe';
      mat.emissive.set('#000000'); mat.emissiveIntensity = 0;
      if (appearance === 'clay') {
        mat.color.set('#a6a18d'); mat.map = null; mat.normalMap = null; mat.roughnessMap = null;
        mat.roughness = .85; mat.metalness = 0;
      } else if (appearance === 'wireframe') {
        mat.color.set('#47634c'); mat.map = null; mat.normalMap = null; mat.roughnessMap = null; mat.roughness = .9; mat.metalness = 0;
      } else if (lighting === 'uv' && !['Sclerotized_aculeus', 'Ocelli', 'Tactile_setae', 'Arthrodial_joint_membrane', 'Pleural_fold_membrane', 'Prosomal_arthrodial_membrane'].includes(mat.name)) {
        mat.color.set('#21686b'); mat.emissive.set('#1ace9d'); mat.emissiveIntensity = .43;
        mat.roughness = .65; mat.metalness = .05;
      }
      mat.needsUpdate = true;
    }
  }

  private setAppearance(appearance: Appearance, lighting: Lighting) {
    this.applyMaterials(appearance, lighting);
    const uv = lighting === 'uv', habitat = lighting === 'habitat';
    const bg = uv ? '#131c25' : habitat ? '#e0ded2' : '#edeee7';
    this.scene.background = new THREE.Color(bg);
    (this.scene.fog as THREE.Fog).color.set(bg);
    (this.floor.material as THREE.MeshStandardMaterial).color.set(uv ? '#222937' : habitat ? '#afa386' : '#c9c7bb');
    this.key.color.set(uv ? '#807af3' : habitat ? '#fff0c9' : '#fff7e8');
    this.key.intensity = uv ? .7 : habitat ? 3.2 : 2.8;
    this.fill.intensity = uv ? .12 : .7;
    this.rim.intensity = uv ? .45 : habitat ? 1.0 : 1.7;
    this.ambient.intensity = uv ? .16 : .8;
    this.scene.environmentIntensity = uv ? .1 : .65;
    (this.grid.material as THREE.LineBasicMaterial).opacity = uv ? .07 : habitat ? .035 : .10;
  }

  setView(name: ViewName, instant = false) {
    this.dirty = true;
    this.controls.autoRotate = false;
    const to = name === 'top' ? new THREE.Vector3(.001, 13.2, .421) : name === 'side' ? new THREE.Vector3(12.3, 3.0, .42) : name === 'front' ? new THREE.Vector3(0, 4.7, 12.3) : DEFAULT_VIEW.clone();
    if (instant || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.cameraTween = null;
      const damping = this.controls.enableDamping;
      this.controls.enableDamping = false;
      this.camera.position.copy(to); this.controls.target.copy(TARGET); this.controls.update();
      this.controls.enableDamping = damping;
    } else {
      this.cameraTween = { from: this.camera.position.clone(), to, fromTarget: this.controls.target.clone(), start: performance.now() };
    }
  }
  zoom(factor: number) {
    this.dirty = true;
    const offset = this.camera.position.clone().sub(this.controls.target);
    const distance = THREE.MathUtils.clamp(offset.length() * factor, this.controls.minDistance, this.controls.maxDistance);
    this.camera.position.copy(this.controls.target).add(offset.setLength(distance));
  }

  private animate = (now: number) => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.animate);
    const realDelta = this.lastFrame ? (now - this.lastFrame) / 1000 : 0;
    // Preserve authored timing at low frame rates instead of silently slowing
    // strikes down. A hidden tab resets the clock on its visibility event.
    const delta = document.hidden ? 0 : realDelta;
    let needsPose = this.state.playing || this.dirty;
    this.lastFrame = now;
    if (this.exporting) return;
    if (this.state.targetMode) {
      const advancing = this.targetController.advance(delta * this.state.speed);
      if (!advancing && this.dirty) this.targetController.pose();
      needsPose = advancing || this.dirty;
      this.time = this.targetController.action?.time ?? 0;
    } else if (this.state.playing) {
      this.time += delta * this.state.speed;
      const end = MOTIONS[this.state.motion].duration;
      if (this.time > end) {
        if (this.state.loop) this.time %= end;
        else { this.time = end; this.state.playing = false; }
      }
    }
    if (needsPose && !this.state.targetMode) poseScorpion(this.rig, this.state.motion, this.time);
    if (this.cameraTween) {
      const t = Math.min(1, (now - this.cameraTween.start) / 650), ease = t * t * (3 - 2 * t);
      this.camera.position.lerpVectors(this.cameraTween.from, this.cameraTween.to, ease);
      this.controls.target.lerpVectors(this.cameraTween.fromTarget, TARGET, ease);
      if (t === 1) this.cameraTween = null;
    }
    const cameraMoved = this.controls.update();
    this.targetHandle.update(this.state.targetMode, this.state.motion === 'pinch' ? 'pinch' : this.state.motion === 'sting' ? 'sting' : undefined);
    if (needsPose || cameraMoved || this.cameraTween || this.state.orbit) this.renderer.render(this.scene, this.camera);
    this.dirty = false;
    if (now - this.lastNotify > 65) {
      const pins: TickInfo['pins'] = {};
      if (this.state.annotations) for (const [key, landmark] of Object.entries(this.rig.landmarks)) {
        const world = landmark.getWorldPosition(new THREE.Vector3()), point = world.project(this.camera);
        pins[key] = { x: (point.x * .5 + .5) * this.width, y: (-point.y * .5 + .5) * this.height, visible: point.z < 1 && point.z > -1 && Math.abs(point.x) < .94 && Math.abs(point.y) < .87 };
      }
      this.notify({ time: this.time, fps: realDelta ? Math.round(1 / realDelta) : 60, playing: this.state.playing, pins, target: { ...this.targetController.feedback(), screen: this.targetHandle.screen(this.width, this.height) } });
      this.lastNotify = now;
    }
  };

  async exportGLB(options: { targetTake?: boolean } = {}): Promise<ArrayBuffer> {
    if (this.exporting) throw new Error('An export is already in progress.');
    this.exporting = true;
    const exportMaterials: THREE.Material[] = [];
    const exportTextures: THREE.Texture[] = [];
    const exportGeometries: THREE.BufferGeometry[] = [];
    try {
      await new Promise(resolve => setTimeout(resolve, 32));
      this.applyMaterials('natural', 'studio');
      const targetSettings = { ...this.targetController.settings, position: [...this.targetController.settings.position] as [number, number, number] };
      const clips = options.targetTake ? [bakeTargetTake(this.rig, targetSettings, `Target_${targetSettings.kind}_${this.targetController.feedback().side}`)] : bakeClips(this.rig);
      const exportRoot = new THREE.Group(); exportRoot.name = 'Emperor_scorpion_metres';
      exportRoot.scale.setScalar(.02);
      const specimen = this.rig.root.clone(true);
      // GLTFExporter's metal/rough packing uses Canvas2D.drawImage, which cannot
      // consume a raw DataTexture image. Convert only the export's texture copies.
      const materialCache = new Map<THREE.Material, THREE.Material>();
      const textureCache = new Map<THREE.Texture, THREE.Texture>();
      const portableTexture = (texture: THREE.Texture | null, metalRough = false) => {
        if (!(texture instanceof THREE.DataTexture)) return texture;
        const cached = textureCache.get(texture); if (cached) return cached;
        const { width, height, data } = texture.image;
        const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Canvas 2D is required to pack the model textures.');
        const pixels = new Uint8ClampedArray(data);
        if (metalRough) for (let i = 0; i < pixels.length; i += 4) { pixels[i] = 255; pixels[i + 2] = 255; }
        context.putImageData(new ImageData(pixels, width, height), 0, 0);
        const converted = new THREE.CanvasTexture(canvas);
        converted.name = texture.name; converted.wrapS = texture.wrapS; converted.wrapT = texture.wrapT;
        converted.repeat.copy(texture.repeat); converted.offset.copy(texture.offset);
        converted.colorSpace = texture.colorSpace; converted.flipY = texture.flipY;
        textureCache.set(texture, converted); exportTextures.push(converted);
        return converted;
      };
      specimen.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        const copy = (source: THREE.Material) => {
          if (materialCache.has(source)) return materialCache.get(source)!;
          const mat = source.clone() as THREE.MeshStandardMaterial;
          mat.map = portableTexture(mat.map);
          mat.normalMap = portableTexture(mat.normalMap);
          mat.roughnessMap = portableTexture(mat.roughnessMap, true);
          mat.metalnessMap = mat.roughnessMap; // Blue is 1; the scalar metalness factor is preserved.
          mat.emissiveIntensity = 1; // Default prevents a redundant zero-emission extension.
          materialCache.set(source, mat); exportMaterials.push(mat); return mat;
        };
        object.material = Array.isArray(object.material) ? object.material.map(copy) : copy(object.material);
      });
      exportRoot.add(specimen);
      const targetGeometry = new THREE.SphereGeometry(options.targetTake ? targetSettings.radius : DEFAULT_TARGET.radius, 40, 28);
      targetGeometry.deleteAttribute('uv');
      const targetMaterial = new THREE.MeshStandardMaterial({ color: '#cb8950', roughness: .58, metalness: .06 });
      exportGeometries.push(targetGeometry); exportMaterials.push(targetMaterial);
      if (options.targetTake) {
        const object = new THREE.Mesh(targetGeometry, targetMaterial); object.name = 'Controller_target'; object.position.set(...targetSettings.position);
        object.userData = { contactTarget: 'selected', radiusMetres: targetSettings.radius * .02 }; exportRoot.add(object);
      } else {
        // Target examples must show what is being contacted. Each clip reveals
        // only its own object; locomotion/idle keep all three hidden by scale.
        for (const side of ['left', 'front', 'right'] as const) {
          const object = new THREE.Mesh(targetGeometry, targetMaterial); object.name = `Example_target_${side}`;
          object.position.set(...TARGET_PRESETS[side]); object.scale.setScalar(0);
          object.userData = { contactTarget: side, radiusMetres: DEFAULT_TARGET.radius * .02 }; exportRoot.add(object);
          for (const clip of clips) {
            const active = side === 'front' ? ['Pincer_attack', 'Directed_sting'].includes(clip.name) : clip.name.endsWith(`_${side}_target`);
            const s = active ? 1 : 0;
            const kind = clip.name.startsWith('Pincer') ? 'pinch' : 'sting';
            const position = targetPresets(kind)[side];
            clip.tracks.push(new THREE.VectorKeyframeTrack(`${object.name}.position`, [0, clip.duration], [...position, ...position]));
            clip.tracks.push(new THREE.VectorKeyframeTrack(`${object.name}.scale`, [0, clip.duration], [s, s, s, s, s, s]));
          }
        }
      }
      exportRoot.userData = {
        title: 'Emperor scorpion — Form & Field',
        copyright: 'Original procedural model, generated in this project.',
        accuracy: 'Reference-informed interpretation; not scan data, motion capture, or expert-validated anatomy.',
        animation: options.targetTake ? 'Baked current-target contact demonstration at 120 samples/sec. Includes the target object; interactive logic remains in the source controller.' : 'Nine baked clips: idle, two walks, directed front attacks, and left/right target examples with per-clip target objects. Attacks at 120 samples/sec. Interactive controller is provided in source, not as glTF executable logic.',
        target: options.targetTake ? targetSettings : { presets: { stinger: targetPresets('sting'), pincer: targetPresets('pinch') }, radius: DEFAULT_TARGET.radius, axes: 'authoring units, Y up, +Z anterior; outer scale converts to metres' },
        sources: ['https://www.lifeonwhite.com/-/galleries/invertebrates/arachnids/scorpions/emperor-scorpion', 'https://doi.org/10.1111/1365-2435.12855', 'https://doi.org/10.1007/s00359-021-01467-5', 'https://doi.org/10.1111/joa.12582'],
      };
      const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
      const exporter = new GLTFExporter();
      const output = await exporter.parseAsync(exportRoot, { binary: true, animations: clips, trs: true, onlyVisible: false, maxTextureSize: 1024 });
      if (!(output instanceof ArrayBuffer)) throw new Error('The exporter did not return a binary GLB.');
      return output;
    } finally {
      exportMaterials.forEach(material => material.dispose());
      exportTextures.forEach(texture => texture.dispose());
      exportGeometries.forEach(geometry => geometry.dispose());
      this.applyMaterials(this.state.appearance, this.state.lighting);
      if (this.state.targetMode) this.targetController.pose(); else poseScorpion(this.rig, this.state.motion, this.time);
      this.exporting = false;
      this.dirty = true;
    }
  }

  async capture(): Promise<Blob> {
    this.renderer.render(this.scene, this.camera);
    return new Promise((resolve, reject) => this.renderer.domElement.toBlob(blob => blob ? resolve(blob) : reject(new Error('Image capture failed.')), 'image/png'));
  }

  dispose() {
    this.disposed = true; cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect(); this.targetHandle.dispose(); this.controls.dispose();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>(), textures = new Set<THREE.Texture>();
    this.scene.traverse(o => {
      if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) {
        geometries.add(o.geometry);
        const list = Array.isArray(o.material) ? o.material : [o.material];
        for (const mat of list) {
          materials.add(mat);
          for (const value of Object.values(mat)) if (value instanceof THREE.Texture) textures.add(value);
        }
      }
    });
    geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose()); textures.forEach(t => t.dispose());
    this.environment.dispose(); this.key.shadow.dispose();
    this.renderer.dispose(); this.renderer.domElement.remove();
  }
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
