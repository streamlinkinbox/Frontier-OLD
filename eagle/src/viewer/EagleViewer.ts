import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createEagle, type EagleRig } from '../model/eagle';
import { bakeClips, CLIPS, poseEagle, type ClipName } from '../model/motion';
import { noise, random } from '../model/util';

export type Appearance = 'natural' | 'clay' | 'wireframe';
export type ViewName = 'full' | 'front' | 'side' | 'head' | 'ground';
export interface ViewerState { clip: ClipName; playing: boolean; loop: boolean; speed: number; appearance: Appearance; orbit: boolean; }
export interface TickInfo { time: number; fps: number; playing: boolean; }

const VIEWS: Record<ViewName, { position: THREE.Vector3; target: THREE.Vector3; fov: number }> = {
  full: { position: new THREE.Vector3(2.6, 1.35, 3.4), target: new THREE.Vector3(0, .78, 0), fov: 42 },
  front: { position: new THREE.Vector3(.4, 1.0, 4.2), target: new THREE.Vector3(0, .85, 0), fov: 40 },
  side: { position: new THREE.Vector3(4.4, 1.0, .6), target: new THREE.Vector3(0, .85, 0), fov: 40 },
  head: { position: new THREE.Vector3(.55, .78, 1.05), target: new THREE.Vector3(0, .68, .18), fov: 30 },
  ground: { position: new THREE.Vector3(2.0, .42, 2.6), target: new THREE.Vector3(0, .35, 0), fov: 44 },
};

export class EagleViewer {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  rig: EagleRig;
  state: ViewerState;
  time = 0;
  private frame = 0;
  private lastFrame = 0;
  private dirty = true;
  private disposed = false;
  private exporting = false;
  private ground: THREE.Mesh;
  private sky: THREE.Mesh;
  private sun: THREE.DirectionalLight;
  private baseline = new Map<THREE.Material, { color: THREE.Color; map: THREE.Texture | null; normalMap: THREE.Texture | null; roughnessMap: THREE.Texture | null; roughness: number; metalness: number }>();
  private notify: (tick: TickInfo) => void;
  private onError: (message: string) => void;
  private resizeObserver: ResizeObserver;
  private width = 1;
  private height = 1;
  private onContextLost = (e: Event) => { e.preventDefault(); this.onError('The 3D context was interrupted. Reload the page to restore the eagle.'); };

  constructor(container: HTMLElement, state: ViewerState, notify: (tick: TickInfo) => void, onError: (message: string) => void) {
    this.state = { ...state }; this.notify = notify; this.onError = onError;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    container.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 1, .05, 80);
    this.camera.position.copy(VIEWS.full.position);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(VIEWS.full.target);
    this.controls.enableDamping = true; this.controls.dampingFactor = .08;
    this.controls.minDistance = .7; this.controls.maxDistance = 12;
    this.controls.maxPolarAngle = Math.PI * .55; this.controls.autoRotateSpeed = .5;
    this.controls.addEventListener('start', () => { this.cameraTween = null; });
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    const env = pmrem.fromScene(room, .03);
    this.scene.environment = env.texture; this.scene.environmentIntensity = .5;
    room.dispose(); pmrem.dispose();
    this.sun = new THREE.DirectionalLight('#fff3df', 3.1);
    this.sun.position.set(4, 7, 3); this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.left = -3; this.sun.shadow.camera.right = 3;
    this.sun.shadow.camera.top = 3; this.sun.shadow.camera.bottom = -3;
    this.sun.shadow.camera.near = 1; this.sun.shadow.camera.far = 18;
    this.sun.shadow.bias = -.0002; this.sun.shadow.normalBias = .02;
    this.scene.add(this.sun, new THREE.HemisphereLight('#cfe4f5', '#5c5240', .85));
    const rim = new THREE.DirectionalLight('#dfeaff', .8); rim.position.set(-5, 4, -4); this.scene.add(rim);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(60, 24, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { top: { value: new THREE.Color('#6d9ec7') }, mid: { value: new THREE.Color('#c3d5e2') }, low: { value: new THREE.Color('#e8e3d4') } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: 'varying vec3 vP; uniform vec3 top; uniform vec3 mid; uniform vec3 low; void main(){ float h = normalize(vP).y; vec3 c = h > .12 ? mix(mid, top, smoothstep(.12,.65,h)) : mix(low, mid, smoothstep(-.05,.12,h)); gl_FragColor = vec4(c,1.); }',
    }));
    this.scene.add(this.sky);
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.MeshStandardMaterial({ color: '#8d8262', roughness: .96, bumpMap: this.groundTexture(), bumpScale: .5 }));
    this.ground.rotation.x = -Math.PI / 2; this.ground.position.y = 0; this.ground.receiveShadow = true;
    this.scene.add(this.ground);
    this.rig = createEagle();
    this.scene.add(this.rig.root);
    poseEagle(this.rig, this.state.clip, 0);
    const record = (mat: THREE.MeshStandardMaterial) => this.baseline.set(mat, { color: mat.color.clone(), map: mat.map ?? null, normalMap: mat.normalMap ?? null, roughnessMap: mat.roughnessMap ?? null, roughness: mat.roughness, metalness: mat.metalness });
    for (const mat of Object.values(this.rig.materials)) if (mat instanceof THREE.MeshStandardMaterial) record(mat);
    for (const mat of Object.values(this.rig.parts)) record(mat);
    this.setAppearance(state.appearance);
    this.resizeObserver = new ResizeObserver(entries => {
      const rect = entries[0].contentRect;
      this.width = Math.max(1, rect.width); this.height = Math.max(1, rect.height);
      this.renderer.setSize(this.width, this.height);
      this.camera.aspect = this.width / this.height;
      this.camera.updateProjectionMatrix();
      this.dirty = true;
    });
    this.resizeObserver.observe(container);
    this.frame = requestAnimationFrame(this.animate);
  }
  private groundTexture() {
    const size = 512, data = new Uint8Array(size * size * 4), rand = random(3312);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const v = 120 + (noise(x * .05, y * .05, 1) - .5) * 46 + rand() * 22;
      data.set([v + 14, v + 6, v - 16, 255], (y * size + x) * 4);
    }
    const t = new THREE.DataTexture(data, size, size);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(26, 26);
    t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
    return t;
  }
  private cameraTween: { from: THREE.Vector3; to: THREE.Vector3; fromTarget: THREE.Vector3; toTarget: THREE.Vector3; start: number } | null = null;
  setView(name: ViewName, instant = false) {
    const view = VIEWS[name]; this.dirty = true;
    const damping = this.controls.enableDamping; this.controls.enableDamping = false;
    if (instant || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.camera.position.copy(view.position); this.controls.target.copy(view.target);
      this.camera.fov = view.fov; this.camera.updateProjectionMatrix(); this.controls.update();
    } else {
      this.cameraTween = { from: this.camera.position.clone(), to: view.position.clone(), fromTarget: this.controls.target.clone(), toTarget: view.target.clone(), start: performance.now() };
      this.camera.fov = view.fov; this.camera.updateProjectionMatrix();
    }
    this.controls.enableDamping = damping;
  }
  setState(state: ViewerState) {
    this.dirty = true;
    if (state.clip !== this.state.clip) { this.time = 0; this.lastFrame = 0; }
    if (state.appearance !== this.state.appearance) this.setAppearance(state.appearance);
    if (state.playing && !this.state.playing && this.time >= CLIPS[state.clip].duration) this.time = 0;
    this.state = { ...state };
    this.controls.autoRotate = state.orbit;
  }
  seek(time: number) { this.dirty = true; this.time = THREE.MathUtils.clamp(time, 0, CLIPS[this.state.clip].duration); }
  private setAppearance(appearance: Appearance) {
    for (const mat of [...Object.values(this.rig.materials), ...Object.values(this.rig.parts)] as THREE.MeshStandardMaterial[]) {
      if (!(mat instanceof THREE.MeshStandardMaterial)) continue; // the shared texture maps object is not a material
      const base = this.baseline.get(mat)!;
      mat.color.copy(base.color); mat.map = base.map; mat.normalMap = base.normalMap; mat.roughnessMap = base.roughnessMap;
      mat.roughness = base.roughness; mat.metalness = base.metalness; mat.wireframe = appearance === 'wireframe';
      if (appearance === 'clay') { mat.color.set('#b7ad97'); mat.map = null; mat.normalMap = null; mat.roughnessMap = null; mat.roughness = .9; }
      else if (appearance === 'wireframe') { mat.color.set('#7d6a3a'); mat.map = null; mat.normalMap = null; mat.roughnessMap = null; mat.roughness = .9; }
      mat.needsUpdate = true;
    }
  }
  private animate = (now: number) => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.animate);
    const delta = this.lastFrame ? Math.min((now - this.lastFrame) / 1000, .1) : 0;
    this.lastFrame = now;
    if (this.exporting) return;
    const needsPose = this.state.playing || this.dirty;
    if (this.state.playing) {
      this.time += delta * this.state.speed;
      const end = CLIPS[this.state.clip].duration;
      if (this.time > end) { if (this.state.loop) this.time %= end; else { this.time = end; this.state.playing = false; } }
    }
    if (needsPose) poseEagle(this.rig, this.state.clip, this.time, false);
    if (this.cameraTween) {
      const t = Math.min(1, (now - this.cameraTween.start) / 700), e = t * t * (3 - 2 * t);
      this.camera.position.lerpVectors(this.cameraTween.from, this.cameraTween.to, e);
      this.controls.target.lerpVectors(this.cameraTween.fromTarget, this.cameraTween.toTarget, e);
      if (t >= 1) this.cameraTween = null;
    }
    const cameraMoved = this.controls.update();
    if (needsPose || cameraMoved || this.cameraTween || this.state.orbit) this.renderer.render(this.scene, this.camera);
    this.dirty = false;
    this.notify({ time: this.time, fps: delta ? Math.round(1 / delta) : 60, playing: this.state.playing });
  };

  async exportGLB(): Promise<ArrayBuffer> {
    if (this.exporting) throw new Error('An export is already in progress.');
    this.exporting = true;
    const exportTextures: THREE.Texture[] = [], exportMaterials: THREE.Material[] = [];
    try {
      await new Promise(resolve => setTimeout(resolve, 32));
      const clips = bakeClips(this.rig);
      const exportRoot = new THREE.Group();
      exportRoot.name = 'Golden_eagle_metres';
      const specimen = this.rig.root.clone(true);
      const textureCache = new Map<THREE.Texture, THREE.Texture>();
      const portable = (texture: THREE.Texture | null) => {
        if (!(texture instanceof THREE.DataTexture)) return texture;
        const cached = textureCache.get(texture); if (cached) return cached;
        const { width, height, data } = texture.image;
        const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Canvas 2D is required to pack feather textures.');
        context.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
        const converted = new THREE.CanvasTexture(canvas);
        converted.name = texture.name; converted.wrapS = texture.wrapS; converted.wrapT = texture.wrapT;
        converted.colorSpace = texture.colorSpace;
        textureCache.set(texture, converted); exportTextures.push(converted);
        return converted;
      };
      const cache = new Map<THREE.Material, THREE.Material>();
      specimen.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        const copy = (source: THREE.Material) => {
          const existing = cache.get(source); if (existing) return existing;
          const mat = source.clone() as THREE.MeshStandardMaterial;
          mat.map = portable(mat.map); mat.normalMap = portable(mat.normalMap); mat.roughnessMap = portable(mat.roughnessMap);
          (mat as THREE.MeshPhysicalMaterial).sheen = 0; // glTF core has no sheen; keep the export portable.
          cache.set(source, mat); exportMaterials.push(mat); return mat;
        };
        object.material = Array.isArray(object.material) ? object.material.map(copy) : copy(object.material);
      });
      exportRoot.add(specimen);
      exportRoot.userData = {
        title: 'Golden eagle — Form & Field',
        copyright: 'Original procedurally feathered model, generated in this project.',
        accuracy: 'Reference-informed reconstruction. Not a scan, not motion capture, not certified for scientific or AAA production use without review.',
        animation: 'Nine baked clips: idle, walk (in place + root motion), flap at 2.6 Hz, glide, takeoff, landing, screech, head turn.',
        sources: ['https://www.allaboutbirds.org/guide/Golden_Eagle/id', 'https://doi.org/10.1073/pnas.2102588118', 'https://birdsoftheworld.org/bow/species/goleag/cur/behavior', 'https://www.fws.gov/lab/featheratlas/'],
      };
      const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
      const exporter = new GLTFExporter();
      const output = await exporter.parseAsync(exportRoot, { binary: true, animations: clips, trs: true, onlyVisible: false, maxTextureSize: 1024 });
      if (!(output instanceof ArrayBuffer)) throw new Error('The exporter did not return a binary GLB.');
      return output;
    } finally {
      exportMaterials.forEach(m => m.dispose());
      exportTextures.forEach(t => t.dispose());
      poseEagle(this.rig, this.state.clip, this.time);
      this.exporting = false; this.dirty = true;
    }
  }

  async capture(): Promise<Blob> {
    this.renderer.render(this.scene, this.camera);
    return new Promise((resolve, reject) => this.renderer.domElement.toBlob(blob => blob ? resolve(blob) : reject(new Error('Image capture failed.')), 'image/png'));
  }

  dispose() {
    this.disposed = true; cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect(); this.controls.dispose();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>(), textures = new Set<THREE.Texture>();
    this.scene.traverse(o => {
      if (o instanceof THREE.Mesh) {
        geometries.add(o.geometry);
        for (const mat of Array.isArray(o.material) ? o.material : [o.material]) {
          materials.add(mat);
          for (const value of Object.values(mat)) if (value instanceof THREE.Texture) textures.add(value);
        }
      }
    });
    geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose()); textures.forEach(t => t.dispose());
    this.renderer.dispose(); this.renderer.domElement.remove();
  }
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
