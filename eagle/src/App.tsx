import { useEffect, useRef, useState } from 'react';
import {
  Bird, Camera, ChevronDown, Download, Feather, Info, LoaderCircle, Maximize, Minus,
  Orbit, Pause, Play, Plus, Repeat2, SkipBack, Wind, BookOpen, X, Footprints, Zap, ScanEye, ArrowUp, ArrowDownToLine,
} from 'lucide-react';
import { CLIPS, clipPhase, type ClipName } from './model/motion';
import { EagleViewer, downloadBlob, type Appearance, type TickInfo, type ViewName, type ViewerState } from './viewer/EagleViewer';

const initial: ViewerState = { clip: 'flap', playing: true, loop: true, speed: 1, appearance: 'natural', orbit: false };
const clipOrder: ClipName[] = ['idle', 'walk', 'flap', 'glide', 'takeoff', 'landing', 'screech', 'headTurn'];
const clipIcons = { idle: ScanEye, walk: Footprints, flap: Wind, glide: Bird, takeoff: ArrowUp, landing: ArrowDownToLine, screech: Zap, headTurn: ScanEye } as const;
const references = [
  { title: 'Golden Eagle ID & measurements', author: 'Cornell Lab — All About Birds', note: 'Wingspan 185–220 cm; small head, long tail; slight dihedral; golden nape; feathered legs.', url: 'https://www.allaboutbirds.org/guide/Golden_Eagle/id' },
  { title: 'Turbulence explains the accelerations of an eagle in natural flight', author: 'Proc. Natl. Acad. Sci. 118 (2021)', note: 'Accelerometer+GPS golden eagles: flapping at ~2.8 Hz (2.2–2.8 Hz across birds); flap-gliding dominates.', url: 'https://doi.org/10.1073/pnas.2102588118' },
  { title: 'Golden Eagle — Behavior (locomotion, flight)', author: 'Birds of the World (Cornell)', note: 'Deep wingbeats in series with glides; rolling walk with shuffled wings, head a bit down; parachute landing with wings/tail spread.', url: 'https://birdsoftheworld.org/bow/species/goleag/cur/behavior' },
  { title: 'Feather Atlas — flight feather positions', author: 'USFWS Feather Atlas', note: '10 primaries, ~14 secondaries, 12 rectrices; emarginated outer primaries.', url: 'https://www.fws.gov/lab/featheratlas/id-position.html' },
  { title: 'Identification of Bald and Golden Eagle Feathers', author: 'Trail 2014, USFWS', note: 'Adult golden remiges: chocolate brown with pale marbling; outer 3–5 primaries plain dark.', url: 'https://www.originalwisdom.com/wp-content/uploads/bsk-pdf-manager/2019/03/Trail_2014_Identification-of-bald-and-golden-eagle-feathers.pdf' },
  { title: 'Golden Eagle lifting off and flying (video)', author: 'Cornell Bird Academy', note: 'Takeoff sequence: spread wings, leap, deep beats, legs tucked after the first beats; flap-flap-glide.', url: 'https://academy.allaboutbirds.org/golden-eagle-lifting-off-and-flying-through-the-snow/' },
];

export default function App() {
  const [state, setState] = useState<ViewerState>(initial);
  const [tick, setTick] = useState<TickInfo>({ time: 0, fps: 0, playing: true });
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [view, setView] = useState<ViewName>('full');
  const [toast, setToast] = useState('');
  const [modal, setModal] = useState<'sources' | null>(null);
  const [stats, setStats] = useState<null | { triangles: number; feathers: number; parts: number; joints: number }>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLElement>(null);
  const viewerRef = useRef<EagleViewer | null>(null);
  const stateRef = useRef(state); stateRef.current = state;
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const patch = (values: Partial<ViewerState>) => setState(s => ({ ...s, ...values }));
  const showToast = (message: string) => { clearTimeout(toastTimer.current); setToast(message); toastTimer.current = setTimeout(() => setToast(''), 4200); };

  useEffect(() => {
    let disposed = false;
    const timer = setTimeout(() => {
      if (disposed || !containerRef.current) return;
      try {
        const viewer = new EagleViewer(containerRef.current, stateRef.current, info => {
          if (disposed) return;
          setTick(info);
          if (!info.playing && stateRef.current.playing) setState(s => ({ ...s, playing: false }));
        }, setError);
        viewerRef.current = viewer;
        setStats(viewer.rig.stats); setReady(true);
        viewer.setView('full', true);
        if (import.meta.env.DEV) Object.assign(window, { __eagle: viewer });
      } catch (e) { setError(e instanceof Error ? e.message : 'The 3D viewer could not start.'); }
    }, 80);
    return () => { disposed = true; clearTimeout(timer); viewerRef.current?.dispose(); viewerRef.current = null; };
  }, []);
  useEffect(() => { viewerRef.current?.setState(state); }, [state]);
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if (modal || event.altKey || event.ctrlKey || event.metaKey || ['INPUT', 'TEXTAREA', 'SELECT'].includes((event.target as HTMLElement).tagName)) return;
      // Space stays native on buttons/links (no double activation); digit shortcuts work anywhere.
      if (event.code === 'Space') {
        if (['BUTTON', 'A'].includes((event.target as HTMLElement).tagName)) return;
        event.preventDefault(); setState(s => ({ ...s, playing: !s.playing }));
      }
      const index = Number(event.key);
      if (index >= 1 && index <= 8) setState(s => ({ ...s, clip: clipOrder[index - 1], playing: true }));
      if (event.key.toLowerCase() === 'r') patch({ orbit: !stateRef.current.orbit });
    };
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, [modal]);
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  const changeClip = (clip: ClipName) => { if (state.clip === clip) viewerRef.current?.seek(0); patch({ clip, playing: true }); };
  const duration = CLIPS[state.clip].duration;
  const exportModel = async () => {
    if (!viewerRef.current || exporting) return;
    setExporting(true);
    try {
      const data = await viewerRef.current.exportGLB();
      downloadBlob(new Blob([data], { type: 'model/gltf-binary' }), 'golden-eagle-animated.glb');
      showToast('Eagle exported with all nine clips.');
    } catch (e) { showToast(`Export failed: ${e instanceof Error ? e.message : 'Please try again.'}`); }
    finally { setExporting(false); }
  };
  const screenshot = async () => {
    if (!viewerRef.current) return;
    try { downloadBlob(await viewerRef.current.capture(), 'golden-eagle.png'); showToast('Image saved.'); }
    catch { showToast('Image capture failed.'); }
  };
  const fullscreen = async () => {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await stageRef.current?.requestFullscreen(); }
    catch { showToast('Fullscreen is unavailable in this embedded preview.'); }
  };

  return <div className="app">
    <header className="topbar">
      <div className="brand"><Feather size={20} /><span>Golden Eagle <em>Flight Lab</em></span></div>
      <nav>
        <button className="ghost" onClick={() => setModal('sources')}><BookOpen size={15} />References</button>
        <button className="ghost" onClick={() => patch({ appearance: state.appearance === 'natural' ? 'clay' : state.appearance === 'clay' ? 'wireframe' : 'natural' })}>
          <Info size={15} />{state.appearance === 'natural' ? 'Textured' : state.appearance === 'clay' ? 'Clay' : 'Wireframe'}
        </button>
      </nav>
    </header>
    <main>
      <section className="stage" ref={stageRef} aria-label="3D eagle viewport">
        <div className="canvas-holder" ref={containerRef} />
        {!ready && !error && <div className="overlay"><LoaderCircle className="spin" size={26} /><span>Combing ~900 procedural feathers…</span></div>}
        {error && <div className="overlay error"><h3>3D rendering is unavailable</h3><p>{error}</p></div>}
        <div className="stage-tools">
          <button className="icon" title="Auto-rotate (R)" aria-pressed={state.orbit} onClick={() => patch({ orbit: !state.orbit })}><Orbit size={16} /></button>
          <button className="icon" title="Fullscreen" onClick={fullscreen}><Maximize size={16} /></button>
          <button className="icon" title="Save PNG" onClick={screenshot} disabled={!ready}><Camera size={16} /></button>
        </div>
        <div className="view-menu">
          <button className="view" onClick={() => { const order: ViewName[] = ['full', 'front', 'side', 'head', 'ground']; const next = order[(order.indexOf(view) + 1) % order.length]; setView(next); viewerRef.current?.setView(next); }}>
            {view} view <ChevronDown size={12} />
          </button>
          <div className="zoom">
            <button className="icon" onClick={() => viewerRef.current?.controls.minDistance === undefined ? undefined : zoom(viewerRef.current, .86)}><Plus size={14} /></button>
            <button className="icon" onClick={() => zoom(viewerRef.current, 1.16)}><Minus size={14} /></button>
          </div>
        </div>
        <div className="hud">
          <span>{CLIPS[state.clip].name} · {clipPhase(state.clip, tick.time)}</span>
          <span>{stats ? `${(stats.triangles / 1000).toFixed(0)}k tris · ${stats.feathers} feathers` : 'building…'}</span>
          <span>{!state.playing && !state.orbit ? 'PAUSED' : `${Math.min(60, Math.round(tick.fps / 5) * 5)} FPS`}</span>
        </div>
      </section>
      <aside className="panel">
        <h2>Behaviour library</h2>
        <div className="clips">{clipOrder.map((name, index) => {
          const Icon = clipIcons[name];
          return <button key={name} className={`clip ${state.clip === name ? 'active' : ''}`} onClick={() => changeClip(name)}>
            <Icon size={17} strokeWidth={1.7} />
            <span><strong>{CLIPS[name].name}</strong><small>{CLIPS[name].description}</small></span>
            <kbd>{index + 1}</kbd>
          </button>;
        })}</div>
        <p className="detail">{CLIPS[state.clip].detail}</p>
        <div className="controls">
          <div className="row"><label htmlFor="speed">Speed</label><input id="speed" type="range" min="0.1" max="1.5" step="0.05" value={state.speed} onChange={e => patch({ speed: Number(e.target.value) })} /><output>{state.speed.toFixed(2)}×</output></div>
          <div className="row toggle"><label><Repeat2 size={14} />Loop</label><input type="checkbox" role="switch" checked={state.loop} onChange={() => patch({ loop: !state.loop })} /></div>
        </div>
        <div className="timeline">
          <button className="icon play" aria-label={state.playing ? 'Pause' : 'Play'} onClick={() => patch({ playing: !state.playing })}>{state.playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}</button>
          <input aria-label="Timeline" type="range" min="0" max={duration} step="0.001" value={Math.min(tick.time, duration)}
            onChange={e => { const time = Number(e.target.value); viewerRef.current?.seek(time); setTick(t => ({ ...t, time })); patch({ playing: false }); }} />
          <button className="icon" aria-label="Restart" onClick={() => { viewerRef.current?.seek(0); patch({ playing: true }); }}><SkipBack size={15} /></button>
          <span className="time">{tick.time.toFixed(2)} / {duration.toFixed(2)}s</span>
        </div>
        <button className="export" disabled={!ready || exporting} onClick={exportModel}>
          {exporting ? <LoaderCircle className="spin" size={16} /> : <Download size={16} />}
          {exporting ? 'Baking nine clips…' : 'Download GLB'}<em>Blender-ready</em>
        </button>
        <p className="caveat"><Info size={13} /> Reference-informed reconstruction: real 3D feathers, beak and talons, but not a scan or motion capture — validate before AAA or scientific use. See References.</p>
      </aside>
    </main>
    {toast && <div className="toast" role="status">{toast}<button onClick={() => setToast('')} aria-label="Dismiss"><X size={14} /></button></div>}
    {modal === 'sources' && <div className="modal" role="dialog" aria-modal="true">
      <div>
        <header><BookOpen size={17} /> Reference desk<button onClick={() => setModal(null)} aria-label="Close"><X size={15} /></button></header>
        <h3>What this eagle is built from</h3>
        <ul>{references.map(r => <li key={r.url}><a href={r.url} target="_blank" rel="noreferrer"><strong>{r.title} <Download size={12} /></strong><em>{r.author}</em><span>{r.note}</span></a></li>)}</ul>
        <p className="footnote">Video pages were read as text descriptions; frame-by-frame tracking was not possible in this environment. Plumage colors, feather counts (10 primaries, ~14 secondaries, 12 rectrices), proportions, 2.6 Hz flap rate and behavior sequences follow the sources above; everything else is authored interpretation, not measurement.</p>
      </div>
    </div>}
  </div>;
}
function zoom(viewer: EagleViewer | null, factor: number) {
  if (!viewer) return;
  const offset = viewer.camera.position.clone().sub(viewer.controls.target);
  const distance = THREE.MathUtils.clamp(offset.length() * factor, viewer.controls.minDistance, viewer.controls.maxDistance);
  viewer.camera.position.copy(viewer.controls.target).add(offset.setLength(distance));
}
import * as THREE from 'three';
