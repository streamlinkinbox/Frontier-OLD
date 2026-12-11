import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Activity, ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUpRight, BookOpen,
  Box, Check, ChevronDown, CircleHelp, Crosshair, Expand, Eye, FileBox,
  Focus, Footprints, Hand, Grab, Info, Layers3, Leaf, LoaderCircle,
  Maximize, Minus, MousePointer2, Move3D, Orbit, Pause, Play, Plus,
  Repeat2, RotateCcw, ScanLine, Settings2, ShieldCheck, SkipBack,
  Sparkles, Sun, X, Zap, Camera, ExternalLink,
} from 'lucide-react';
import { TargetPanel } from './controls/TargetPanel';
import { DEFAULT_TARGET, type TargetSettings } from './model/targeting';
import { MOTIONS, motionPhase, type MotionName } from './model/motion';
import { SpecimenViewer, downloadBlob, type Appearance, type Lighting, type TickInfo, type ViewerState, type ViewName } from './viewer/SpecimenViewer';

const initial: ViewerState = { motion: 'idle', playing: false, loop: true, speed: 1, appearance: 'natural', lighting: 'studio', orbit: false, annotations: false, targetMode: true };
const motionOrder: MotionName[] = ['idle', 'walk', 'pinch', 'sting'];
const motionIcons = { idle: Activity, walk: Footprints, pinch: Grab, sting: Zap };
const motionNotes = { idle: 'Resting & sensing', walk: 'Coordinated locomotion', pinch: 'Object-sized grasp', sting: 'Place, drive & withdraw' };
const anatomy = {
  pincers: { number: '01', name: 'Pedipalps', subtitle: 'The pincers', description: 'Broad, granular chelae. The fixed finger is continuous with the hand; the opposing movable finger closes at a single hinge.' },
  carapace: { number: '02', name: 'Prosoma', subtitle: 'The cephalothorax', description: 'The front body region carries the eyes, chelicerae, two pedipalps, and all four pairs of walking legs.' },
  mesosoma: { number: '03', name: 'Mesosoma', subtitle: 'The abdomen', description: 'Seven thin overlapping dorsal plates over separate pleural folds and ventral sternites. The plates articulate subtly during bracing; the tail attaches to their posterior socket. Pectines sit underneath.' },
  metasoma: { number: '04', name: 'Metasoma', subtitle: 'The segmented tail', description: 'Five independently articulated exoskeletal segments. Raised longitudinal ridges are called carinae.' },
  telson: { number: '05', name: 'Telson', subtitle: 'The sting apparatus', description: 'A reddish venom vesicle ending in the curved, dark aculeus—the actual stinger. The telson follows the five metasomal segments.' },
};
type AnatomyKey = keyof typeof anatomy;

type ModalName = 'sources' | 'details' | 'help' | null;

function IconButton({ label, active, children, onClick, className = '', disabled = false }: { label: string; active?: boolean; children: ReactNode; onClick?: () => void; className?: string; disabled?: boolean }) {
  return <button className={`icon-button ${active ? 'is-active' : ''} ${className}`} type="button" title={label} aria-label={label} aria-pressed={active === undefined ? undefined : active} onClick={onClick} disabled={disabled}>{children}</button>;
}
function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: () => void }) {
  return <button type="button" className={`toggle ${checked ? 'on' : ''}`} role="switch" aria-checked={checked} aria-label={label} onClick={onChange}><span /></button>;
}
function Modal({ name, onClose, children }: { name: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const dialog = ref.current!; dialog.showModal(); return () => { if (dialog.open) dialog.close(); }; }, []);
  return <dialog ref={ref} className="modal" aria-label={name} onCancel={onClose} onClick={e => { if (e.target === ref.current) onClose(); }}>
    <div className="modal-inner"><IconButton label="Close dialog" className="modal-close" onClick={onClose}><X size={20} /></IconButton>{children}</div>
  </dialog>;
}

function ReferenceLibrary() {
  const references = [
    { type: 'PHOTOGRAPHY', number: '01', title: 'Form, proportion & surface', author: 'Life on White · Emperor scorpion gallery', description: 'Side-view adult anatomy, the segmented metasoma, granular chelae, and the amber telson. Photographs visually inspected during modeling.', url: 'https://www.lifeonwhite.com/-/galleries/invertebrates/arachnids/scorpions/emperor-scorpion', tag: 'P. imperator' },
    { type: 'PHOTOGRAPHY', number: '02', title: 'Macro anatomy', author: 'The Animal Facts · Emperor scorpion', description: 'Front and dorsal-oblique photographs used to inspect the broad pincers, cuticular granulation, sensory hairs, and body plate proportions.', url: 'https://www.theanimalfacts.com/insects-spiders/emperor-scorpion/', tag: 'P. imperator' },
    { type: 'VIDEO REFERENCE', number: '03', title: 'Walking in an enclosure', author: 'FadedStings · Scorpion Walking Video, 2012', description: 'Species-specific walking reference, linked for comparison. Video page identified; frame-by-frame playback was not available in the build environment.', url: 'https://www.youtube.com/watch?v=9w4yA1zEvrk', tag: 'Walking' },
    { type: 'VIDEO REFERENCE', number: '04', title: 'A sting in slow motion', author: 'Getting Stung by a Scorpion. In Slow Motion!, 2013', description: 'Published emperor-scorpion strike footage, linked for comparison. Not tracked or retargeted. The GLB animation is not a reproduction of this recording.', url: 'https://www.youtube.com/watch?v=7C22Fshhe-Q', tag: 'Defensive sting' },
    { type: 'KINEMATICS STUDY', number: '05', title: 'A “striking” relationship', author: 'Coelho et al. · Functional Ecology, 2017', description: 'High-speed defensive-strike study including P. imperator. Used for the forward overhead extension, species-dependent timing, and the distinction between defensive and prey-capture behavior.', url: 'https://doi.org/10.1111/1365-2435.12855', tag: 'Primary research' },
    { type: 'STINGER BIOMECHANICS', number: '07', title: 'How the telson drives the aculeus', author: 'Van der Meijden & Kleinteich · Journal of Anatomy, 2017', description: 'Describes separate telson actuation and distinguishes controlled prey stinging from rapid defensive projection. Informs the new object-directed placement, terminal rotation and withdrawal; this is not digitized animal footage.', url: 'https://doi.org/10.1111/joa.12582', tag: 'Primary research' },
    { type: 'LOCOMOTION STUDY', number: '06', title: 'Posture, mass distribution & gait', author: 'Telheiro et al. · J. Comparative Physiology A, 2021', description: 'Comparative evidence that defensive tail posture changes stance timing. This study concerns Androctonus australis, not P. imperator; its data are not presented as an emperor-scorpion motion capture.', url: 'https://doi.org/10.1007/s00359-021-01467-5', tag: 'Other species' },
  ];
  return <>
    <div className="modal-eyebrow"><BookOpen size={16} /> THE REFERENCE DESK</div>
    <h2>Nature is the reference.</h2>
    <p className="modal-intro">Real photographs. Published biomechanics. A traceable foundation for an original 3D specimen.</p>
    <div className="honesty-note"><Info size={19} /><p><strong>A reconstruction, not a scan.</strong> Geometry and animation are authored interpretations. Proportions are visually estimated; motion is not captured, frame-matched, or biologically certified. Fine sensory-organ placement and joint limits have not been expert-validated.</p></div>
    <div className="reference-list">{references.sort((a, b) => a.number.localeCompare(b.number)).map(ref => <a className="reference-card" href={ref.url} target="_blank" rel="noreferrer" key={ref.number}>
      <div className="reference-number">{ref.number}</div><div className="reference-content"><div className="reference-type">{ref.type}<span>{ref.tag}</span></div><h3>{ref.title} <ArrowUpRight size={16} /></h3><div className="reference-author">{ref.author}</div><p>{ref.description}</p></div>
    </a>)}</div>
    <p className="modal-footnote">Reference photographs and videos belong to their respective owners. They are linked, not included in the exported model.</p>
  </>;
}

function ModelDetails({ stats }: { stats: { triangles: number; vertices: number; parts: number; joints: number } | null }) {
  return <>
    <div className="modal-eyebrow"><FileBox size={17} /> SPECIMEN RECORD · 001</div>
    <h2>Built to be explored.</h2>
    <p className="modal-intro"><em>Pandinus imperator</em> — an original, fully three-dimensional, rigid-part model of an emperor scorpion.</p>
    <div className="detail-stats">
      <div><strong>{stats ? Math.round(stats.triangles / 1000) + 'k' : '—'}</strong><span>Mesh triangles</span></div>
      <div><strong>{stats?.joints ?? '—'}</strong><span>Animated rig nodes</span></div>
      <div><strong>09</strong><span>Exported clips</span></div>
    </div>
    <h3 className="modal-section-title">Included anatomy</h3>
    <ul className="anatomy-checklist"><li><Check />Eight jointed walking legs with paired tarsal claws</li><li><Check />Two granular pedipalps with independently hinged movable fingers</li><li><Check />Seven dorsal tergites and five metasomal segments</li><li><Check />Venom vesicle, curved aculeus, chelicerae and ocelli</li><li><Check />Ventral pectines, sternites and book-lung openings</li><li><Check />Geometric carinae, cuticular granules and tapered sensory setae</li></ul>
    <h3 className="modal-section-title">The download</h3>
    <p className="detail-copy">A binary <strong>.GLB</strong> with PBR materials, regional head/abdomen albedo, normal and roughness textures, and nine baked animations: idle, two walks, directed front attacks, and left/right pincer and stinger examples with their target objects. Attacks are sampled at 120 Hz. The target actions now run at twice the earlier tempo (1.05 s grasp / 1.0 s sting). The live target controller is app logic, not a glTF constraint; use “Export this target take” to include your current object and attack in a separate GLB.</p>
    <p className="detail-copy">Rigid exoskeletal parts animate through a transform-node hierarchy, not a deforming skin. The export uses metres (one authoring unit is 20 mm). Open it in Blender using <strong>File → Import → glTF 2.0</strong>.</p>
    <div className="honesty-note"><Info size={19} /><p>This is a high-detail, reference-informed procedural model—not a photogrammetric scan, a film-production sculpt, or a certified anatomical reconstruction. Species-specific movement still needs direct video validation.</p></div>
  </>;
}

export default function App() {
  const [state, setState] = useState<ViewerState>(initial);
  const [tick, setTick] = useState<TickInfo>({ time: 0, fps: 0, playing: true, pins: {} });
  const [target, setTarget] = useState<TargetSettings>({ ...DEFAULT_TARGET, position: [...DEFAULT_TARGET.position] });
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'target' | 'animate' | 'inspect'>('target');
  const [modal, setModal] = useState<ModalName>(null);
  const [exporting, setExporting] = useState(false);
  const [view, setView] = useState<ViewName>('perspective');
  const [viewMenu, setViewMenu] = useState(false);
  const [activeAnatomy, setActiveAnatomy] = useState<AnatomyKey | null>(null);
  const [toast, setToast] = useState('');
  const [stats, setStats] = useState<null | { triangles: number; vertices: number; parts: number; joints: number }>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLElement>(null);
  const viewerRef = useRef<SpecimenViewer | null>(null);
  const stateRef = useRef(state); stateRef.current = state;
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const patch = (values: Partial<ViewerState>) => setState(s => ({ ...s, ...values }));
  const showToast = (message: string) => { clearTimeout(toastTimer.current); setToast(message); toastTimer.current = setTimeout(() => setToast(''), 4200); };

  useEffect(() => {
    let disposed = false;
    // Let the initial interface paint before creating the high-detail geometry.
    const timer = setTimeout(() => {
      if (disposed || !containerRef.current) return;
      try {
        const viewer = new SpecimenViewer(containerRef.current, stateRef.current, info => {
          if (disposed) return;
          setTick(info);
          if (info.target) setTarget(current => JSON.stringify(current) === JSON.stringify(info.target!.settings) ? current : info.target!.settings);
          if (!stateRef.current.targetMode && !info.playing && stateRef.current.playing) setState(s => ({ ...s, playing: false }));
        }, setError);
        viewerRef.current = viewer;
        setStats(viewer.rig.stats); setReady(true);
        if (import.meta.env.DEV) Object.assign(window, { __specimen: viewer });
      } catch (e) { setError(e instanceof Error ? e.message : 'The 3D viewer could not start.'); }
    }, 80);
    return () => { disposed = true; clearTimeout(timer); viewerRef.current?.dispose(); viewerRef.current = null; };
  }, []);
  useEffect(() => { viewerRef.current?.setState(state); }, [state]);
  useEffect(() => {
    const listener = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', listener); return () => document.removeEventListener('fullscreenchange', listener);
  }, []);
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if (modal || event.altKey || event.ctrlKey || event.metaKey || ['INPUT', 'TEXTAREA', 'SELECT'].includes((event.target as HTMLElement).tagName)) return;
      if (event.code === 'Space' && !['BUTTON', 'A'].includes((event.target as HTMLElement).tagName)) { event.preventDefault(); if (stateRef.current.targetMode) viewerRef.current?.attackTarget(); else setState(s => ({ ...s, playing: !s.playing })); }
      if (['1', '2', '3', '4'].includes(event.key)) { setTab('animate'); setState(s => ({ ...s, targetMode: false, motion: motionOrder[Number(event.key) - 1], playing: true })); }
      if (event.key.toLowerCase() === 't') { setTab('target'); setState(s => ({ ...s, targetMode: true, playing: false })); }
      if (event.key.toLowerCase() === 'r') setState(s => ({ ...s, orbit: !s.orbit }));
      if (event.key.toLowerCase() === 'a') setState(s => ({ ...s, annotations: !s.annotations }));
      if (event.key.toLowerCase() === 'f') { viewerRef.current?.setView('perspective'); setView('perspective'); setState(s => ({ ...s, orbit: false })); }
    };
    window.addEventListener('keydown', handle); return () => window.removeEventListener('keydown', handle);
  }, [modal]);
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  const changeMotion = (motion: MotionName) => {
    if (state.motion === motion) viewerRef.current?.seek(0);
    setTab('animate'); patch({ motion, playing: true, targetMode: false });
  };
  const changeTab = (value: 'target' | 'animate' | 'inspect') => { setTab(value); if (value !== 'inspect') patch({ targetMode: value === 'target', playing: value === 'animate' }); };
  const updateTarget = (settings: TargetSettings) => { setTarget(settings); viewerRef.current?.setTarget(settings); };
  const attackTarget = () => { if (!viewerRef.current?.attackTarget()) showToast('Move the target into reach before attacking.'); };
  const exportTarget = async () => {
    if (!viewerRef.current || exporting) return; setExporting(true);
    try { const data = await viewerRef.current.exportGLB({ targetTake: true }); downloadBlob(new Blob([data], { type: 'model/gltf-binary' }), `scorpion-${target.kind}-target-take.glb`); showToast('Baked target take exported with the target object. The live controller remains in the app.'); }
    catch (e) { showToast(`Export failed: ${e instanceof Error ? e.message : 'Please try again.'}`); }
    finally { setExporting(false); }
  };
  const changeView = (name: ViewName) => { setView(name); setViewMenu(false); patch({ orbit: false }); viewerRef.current?.setView(name); };
  const exportModel = async () => {
    if (!viewerRef.current || exporting) return;
    setExporting(true);
    try { const data = await viewerRef.current.exportGLB(); downloadBlob(new Blob([data], { type: 'model/gltf-binary' }), 'emperor-scorpion-animated.glb'); showToast('Model exported · nine clips, including left/right targeted attacks.'); }
    catch (e) { showToast(`Export failed: ${e instanceof Error ? e.message : 'Please try again.'}`); }
    finally { setExporting(false); }
  };
  const screenshot = async () => {
    if (!viewerRef.current) return;
    try { const image = await viewerRef.current.capture(); downloadBlob(image, 'emperor-scorpion.png'); showToast('Specimen image saved.'); } catch { showToast('Image capture failed. Please try again.'); }
  };
  const fullscreen = async () => {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await stageRef.current?.requestFullscreen(); }
    catch { showToast('Fullscreen is not available in this embedded preview.'); }
  };
  const selectAnatomy = (key: AnatomyKey) => { setActiveAnatomy(key === activeAnatomy ? null : key); patch({ annotations: true }); };
  const duration = MOTIONS[state.motion].duration;
  const timelinePercent = tick.time / duration * 100;
  const displayedFPS = Math.min(60, Math.round(tick.fps / 5) * 5);

  return <div className="app-shell">
    <header className="topbar">
      <a className="brand" href="#" aria-label="Form and Field home" onClick={e => { e.preventDefault(); changeView('perspective'); changeMotion('idle'); }}>
        <span className="brand-mark"><svg viewBox="0 0 32 32" fill="none"><path d="M8 25V7h17M8 15h13M16 25V7" stroke="currentColor" strokeWidth="1.7" /><path d="M21 25h4v-4" stroke="currentColor" strokeWidth="1.7" /></svg></span><span>form<span className="brand-amp">&</span>field</span>
      </a>
      <div className="header-divider" />
      <span className="header-description">A closer look at the natural world.</span>
      <nav className="header-nav" aria-label="Primary navigation"><button className="text-button reference-nav" onClick={() => setModal('sources')}><BookOpen size={16} /><span>Reference library</span><span className="small-badge">07</span></button><span className="nav-divider" /><IconButton label="Viewer help & keyboard shortcuts" onClick={() => setModal('help')}><CircleHelp size={19} /></IconButton></nav>
    </header>

    <main>
      <section className="specimen-heading" aria-labelledby="specimen-title">
        <div className="heading-copy"><div className="eyebrow"><span className="collection-symbol">✳</span> THE ARTHROPOD COLLECTION <span className="eyebrow-slash">/</span> <span className="specimen-number">SPECIMEN 001</span></div>
          <h1 id="specimen-title">Emperor scorpion <span className="title-tag">3D STUDY</span></h1>
          <div className="taxonomy"><em>Pandinus imperator</em><span>·</span><span>Arachnida</span><span>·</span><span>Scorpionidae</span></div>
        </div>
        <div className="heading-actions"><button className="button button-secondary details-button" onClick={() => setModal('details')}><Info size={16} />Specimen details</button><button className="button button-primary" disabled={!ready || exporting || !!error} onClick={exportModel}>{exporting ? <LoaderCircle className="spin" size={17} /> : <ArrowDownToLine size={17} />}<span>{exporting ? 'Preparing model…' : 'Download 3D model'}</span><span className="button-filetype">GLB</span></button></div>
      </section>

      <div className="workspace">
        <section className={`viewer-stage ${state.lighting === 'uv' ? 'uv-stage' : ''}`} ref={stageRef} aria-label="3D specimen viewport">
          <div className="three-canvas" ref={containerRef} />
          {!ready && !error && <div className="loading-panel"><div className="loading-emblem"><Box size={29} /></div><span className="eyebrow">ASSEMBLING THE SPECIMEN</span><h3>A little closer to nature.</h3><p>Building detailed geometry & articulated joints</p><div className="loading-track"><span /></div></div>}
          {error && <div className="viewer-error"><Box size={32} /><h3>3D rendering is unavailable</h3><p>{error}</p><button className="button button-primary" onClick={() => window.location.reload()}>Reload viewer</button><span>Use a browser with WebGL 2 and hardware acceleration enabled.</span></div>}
          <div className="stage-topbar"><div className="stage-status"><span className={`status-dot ${ready && !error ? '' : 'loading'}`} /><strong>{ready && !error ? 'LIVE 3D' : 'LOADING'}</strong><span className="stage-status-divider" /><span>{state.targetMode ? 'Live target control' : state.lighting === 'studio' ? 'Studio light' : state.lighting === 'habitat' ? 'Warm daylight' : 'UV visualization'}</span></div>
            <div className="stage-tools"><IconButton label="Show anatomy labels (A)" active={state.annotations} onClick={() => patch({ annotations: !state.annotations })}><ScanLine size={18} /></IconButton><IconButton label="Auto-rotate specimen (R)" active={state.orbit} onClick={() => patch({ orbit: !state.orbit })}><Orbit size={18} /></IconButton><span className="tool-separator" /><IconButton label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'} onClick={fullscreen}><Expand size={18} /></IconButton></div>
          </div>

          {state.targetMode && ready && tick.target?.screen.visible && <div className={`target-label ${tick.target.result === 'hit' ? 'is-hit' : ''}`} style={{ left: tick.target.screen.x, top: tick.target.screen.y }}><Crosshair size={11} /><span>CONTROLLER<span>drag · shift to lift</span></span></div>}
          {state.targetMode && ready && <div className="target-viewport-note"><span className="target-live-dot" /><span>{tick.target?.committed ? 'Strike committed · target may miss' : 'Live aim · drag the amber object'}</span><kbd>Space</kbd></div>}
          {state.annotations && ready && <div className="annotation-layer">{Object.entries(tick.pins).map(([key, pin]) => pin.visible && <button key={key} className={`anatomy-pin ${activeAnatomy === key ? 'selected' : ''}`} style={{ left: pin.x, top: pin.y }} onClick={() => selectAnatomy(key as AnatomyKey)} aria-label={`Inspect ${anatomy[key as AnatomyKey].name}`}><span>{anatomy[key as AnatomyKey].number}</span><span className="pin-name">{anatomy[key as AnatomyKey].name}</span></button>)}</div>}
          {activeAnatomy && state.annotations && <div className="anatomy-popover"><div className="anatomy-popover-title"><span>{anatomy[activeAnatomy].number} / ANATOMY</span><IconButton label="Close anatomy note" onClick={() => setActiveAnatomy(null)}><X size={14} /></IconButton></div><h3>{anatomy[activeAnatomy].name}<em>{anatomy[activeAnatomy].subtitle}</em></h3><p>{anatomy[activeAnatomy].description}</p><button className="inline-link" onClick={() => setModal('sources')}>See reference notes <ArrowUpRight size={13} /></button></div>}
          {state.lighting === 'uv' && <span className="uv-note">Illustrative fluorescence · not a spectral simulation</span>}
          <div className="stage-bottom">
            <div className="view-selector-wrap"><button className="view-selector" aria-expanded={viewMenu} aria-haspopup="menu" onClick={() => setViewMenu(v => !v)}><Box size={16} /><span>{view === 'perspective' ? 'Perspective' : `${view[0].toUpperCase()}${view.slice(1)} view`}</span><ChevronDown size={13} /></button>{viewMenu && <div className="view-menu" role="menu">{(['perspective', 'top', 'side', 'front'] as ViewName[]).map(v => <button role="menuitem" key={v} onClick={() => changeView(v)}>{v === 'perspective' ? 'Perspective' : `${v[0].toUpperCase()}${v.slice(1)} view`}{view === v && <Check size={14} />}</button>)}</div>}</div>
            <div className="orbit-hint"><MousePointer2 size={13} /><span>{state.targetMode ? 'Drag empty space to orbit' : 'Drag to orbit'}</span><i /><span>Scroll to zoom</span></div>
            <div className="zoom-tools"><IconButton label="Zoom out" onClick={() => viewerRef.current?.zoom(1.16)}><Minus size={16} /></IconButton><IconButton label="Reset view (F)" onClick={() => changeView('perspective')}><Focus size={17} /></IconButton><IconButton label="Zoom in" onClick={() => viewerRef.current?.zoom(.86)}><Plus size={16} /></IconButton></div>
          </div>
          <div className="stage-caption"><span>P. IMPERATOR</span><span>REFERENCE-INFORMED RECONSTRUCTION</span></div>
        </section>

        <aside className="inspector" aria-label="Specimen controls">
          <div className="inspector-tabs" role="tablist" aria-label="Control panel"><button role="tab" id="target-tab" aria-controls="target-panel" aria-selected={tab === 'target'} className={tab === 'target' ? 'selected' : ''} onClick={() => changeTab('target')}><Crosshair size={14} />Target</button><button role="tab" id="animate-tab" aria-controls="animate-panel" aria-selected={tab === 'animate'} className={tab === 'animate' ? 'selected' : ''} onClick={() => changeTab('animate')}><Play size={14} />Animate</button><button role="tab" id="inspect-tab" aria-controls="inspect-panel" aria-selected={tab === 'inspect'} className={tab === 'inspect' ? 'selected' : ''} onClick={() => changeTab('inspect')}><Layers3 size={15} />Inspect</button></div>
          <div className="inspector-body">
            {tab === 'target' ? <TargetPanel settings={target} feedback={tick.target} ready={ready} speed={state.speed} exporting={exporting} onChange={updateTarget} onSpeed={speed => patch({ speed })} onAttack={attackTarget} onExport={exportTarget} /> : tab === 'animate' ? <div role="tabpanel" id="animate-panel" aria-labelledby="animate-tab">
              <div className="section-label">BEHAVIOR LIBRARY<span>04 CLIPS</span></div>
              <div className="motion-list">{motionOrder.map((name, index) => {
                const Icon = motionIcons[name];
                return <button key={name} className={`motion-card ${state.motion === name ? 'selected' : ''}`} onClick={() => changeMotion(name)} aria-pressed={state.motion === name}>
                  <span className="motion-icon"><Icon size={19} strokeWidth={1.65} /></span><span className="motion-copy"><strong>{MOTIONS[name].name}</strong><span>{motionNotes[name]}</span></span><span className="motion-index">{state.motion === name ? <span className="motion-playing"><i /><i /><i /></span> : `0${index + 1}`}</span>
                </button>;
              })}</div>
              <div className="control-divider" />
              <div className="speed-label"><label htmlFor="speed">Playback speed</label><output htmlFor="speed">{state.speed.toFixed(state.speed % .5 === 0 ? 1 : 2)}<span>×</span></output></div>
              <input id="speed" className="range speed-range" type="range" min="0.25" max="2" step="0.25" value={state.speed} onChange={e => patch({ speed: Number(e.target.value) })} style={{ '--progress': `${(state.speed - .25) / 1.75 * 100}%` } as React.CSSProperties} />
              <div className="range-labels"><span>0.25×</span><span>1×</span><span>2×</span></div>
              <div className="setting-row"><span><Repeat2 size={15} />Loop animation</span><Toggle label="Loop animation" checked={state.loop} onChange={() => patch({ loop: !state.loop })} /></div>
            </div> : <div role="tabpanel" id="inspect-panel" aria-labelledby="inspect-tab">
              <div className="section-label">ANATOMY EXPLORER<span>05 REGIONS</span></div>
              <p className="inspector-description">Select a region to locate it on the specimen.</p>
              <div className="anatomy-list">{Object.entries(anatomy).map(([key, item]) => <button className={activeAnatomy === key ? 'selected' : ''} onClick={() => selectAnatomy(key as AnatomyKey)} key={key}><span>{item.number}</span><div><strong>{item.name}</strong><small>{item.subtitle}</small></div><ArrowUpRight size={14} /></button>)}</div>
              <div className="material-controls"><div className="section-label">SURFACE DISPLAY</div><div className="segmented material-segmented">{(['natural', 'clay', 'wireframe'] as Appearance[]).map(a => <button key={a} aria-pressed={state.appearance === a} className={state.appearance === a ? 'active' : ''} onClick={() => patch({ appearance: a })}>{a === 'natural' ? 'Textured' : a === 'clay' ? 'Clay' : 'Wireframe'}</button>)}</div></div>
            </div>}
            {tab !== 'target' && <><div className="control-divider scene-divider" />
            <div className="section-label">LIGHTING</div>
            <div className="segmented lighting-segmented">{([{ key: 'studio', label: 'Studio', icon: Sun }, { key: 'habitat', label: 'Natural', icon: Leaf }, { key: 'uv', label: 'UV', icon: Sparkles }] as const).map(({ key, label, icon: Icon }) => <button key={key} className={state.lighting === key ? 'active' : ''} aria-pressed={state.lighting === key} onClick={() => patch({ lighting: key })}><Icon size={14} />{label}</button>)}</div>
            <div className="setting-row anatomy-toggle-row"><span><ScanLine size={15} />Anatomy labels</span><Toggle label="Anatomy labels" checked={state.annotations} onChange={() => patch({ annotations: !state.annotations })} /></div></>}
          </div>
          <button className="reference-callout" onClick={() => setModal('sources')}><span className="reference-callout-icon"><Leaf size={18} /></span><span><strong>Grounded in reference.</strong><small>Explore the research & sources</small></span><ArrowUpRight size={16} /></button>
        </aside>

        {state.targetMode ? <section className="timeline target-timeline" aria-label="Targeted attack playback">
          <button className="play-button" aria-label="Run target attack" disabled={!ready || !tick.target?.reachable || tick.target?.busy} onClick={attackTarget}><Crosshair size={19} /></button>
          <div className="timeline-clip"><strong>{target.kind === 'sting' ? 'Directed sting' : `${tick.target?.side ?? 'Auto'} pincer`}</strong><span>{tick.target?.phase ?? 'Preparing'}</span></div>
          <div className="target-action-track"><div><span style={{ width: `${(tick.target?.time ?? 0) / (tick.target?.duration ?? 1) * 100}%` }} /></div><span>{tick.target?.busy ? (tick.target.committed ? 'COMMITTED' : 'AIMING') : 'POSITION THE OBJECT · THEN ATTACK'}</span></div>
          <span className={`target-contact-result ${tick.target?.result === 'hit' ? 'hit' : ''}`}>{tick.target?.result === 'hit' ? <><Check size={13} />HIT</> : tick.target?.result === 'miss' ? 'MISS' : 'LIVE IK'}</span>
        </section> : <>
        <section className="timeline" aria-label="Animation playback">
          <button className="play-button" aria-label={state.playing ? 'Pause animation' : 'Play animation'} onClick={() => patch({ playing: !state.playing })} disabled={!ready}>{state.playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}</button>
          <div className="timeline-clip"><strong>{MOTIONS[state.motion].name}</strong><span>{motionPhase(state.motion, tick.time)}</span></div>
          <div className="timeline-track"><div className="timeline-ruler">{[0, 1, 2, 3, 4].map(i => <span key={i}>{(duration * i / 4).toFixed(1)}<small>s</small></span>)}</div><input aria-label="Animation timeline" className="range timeline-range" type="range" min="0" max={duration} step="0.001" value={Math.min(tick.time, duration)} onChange={e => { const time = Number(e.target.value); viewerRef.current?.seek(time); setTick(t => ({ ...t, time })); patch({ playing: false }); }} style={{ '--progress': `${timelinePercent}%` } as React.CSSProperties} /><div className="timeline-ticks">{Array.from({ length: 41 }, (_, i) => <i key={i} className={i % 10 === 0 ? 'major' : ''} />)}</div></div>
          <span className="timeline-time"><strong>{tick.time.toFixed(2)}</strong><span>/ {duration.toFixed(2)}s</span></span>
          <IconButton label="Restart animation" onClick={() => { viewerRef.current?.seek(0); patch({ playing: true }); }}><SkipBack size={17} /></IconButton>
        </section>
        </>}
        <div className="export-note"><FileBox size={16} /><span>Real geometry. Ready for your workflow.</span><IconButton label="Save current view as PNG" onClick={screenshot} disabled={!ready}><Camera size={17} /></IconButton></div>
      </div>

      <footer className="specimen-footer"><div className="model-metadata"><span><Box size={13} />{stats ? `${(stats.triangles / 1000).toFixed(1)}k triangles` : 'Building mesh'}</span><i /><span><Move3D size={13} />Articulated node rig</span><i /><span><Layers3 size={13} />PBR materials</span><button className="footer-info" onClick={() => setModal('details')} aria-label="About this model"><Info size={13} /></button></div><div className="render-status"><span className="status-dot" /><span>{ready ? 'WebGL 2' : 'Initializing'}</span>{ready && <span className="fps-label">{state.targetMode && !tick.target?.busy && !state.orbit ? 'TRACKING' : !state.targetMode && !state.playing && !state.orbit ? 'PAUSED' : `${displayedFPS} FPS`}</span>}</div></footer>
      <div className="bottom-note"><span>OBSERVE. UNDERSTAND. EXPLORE.</span><p>A digital study of an extraordinary little creature.</p><button onClick={() => setModal('help')}>Make yourself at home <ArrowRight size={13} /></button></div>
    </main>
    {toast && <div className="toast" role="status"><Check size={17} /><span>{toast}</span><button onClick={() => setToast('')} aria-label="Dismiss notification"><X size={15} /></button></div>}
    {modal && <Modal name={modal === 'sources' ? 'Reference library' : modal === 'details' ? 'Specimen details' : 'Viewer help'} onClose={() => setModal(null)}>{modal === 'sources' ? <ReferenceLibrary /> : modal === 'details' ? <ModelDetails stats={stats} /> : <>
      <div className="modal-eyebrow"><MousePointer2 size={17} /> A FIELD GUIDE TO THE VIEWER</div><h2>Take a closer look.</h2><p className="modal-intro">This is a real 3D specimen. Go around it, slow it down, and explore what makes it move.</p>
      <div className="help-grid"><div><Orbit /><strong>Orbit</strong><p>Drag empty space to orbit. Drag the amber object to move the target; Shift-drag changes height.</p></div><div><Maximize /><strong>Zoom</strong><p>Scroll the mouse wheel, or pinch with two fingers.</p></div><div><Hand /><strong>Pan</strong><p>Right-drag, or move two fingers together.</p></div><div><ScanLine /><strong>Inspect</strong><p>Turn on anatomy labels or open the Inspect tab.</p></div></div>
      <h3 className="modal-section-title">Keyboard shortcuts</h3><div className="shortcuts">{[['Space', 'Attack target / play clip'], ['T', 'Open target controller'], ['1–4', 'Choose an animation'], ['A', 'Toggle anatomy labels'], ['R', 'Auto-rotate'], ['F', 'Reset perspective']].map(([key, label]) => <div key={key}><span>{label}</span><kbd>{key}</kbd></div>)}</div><div className="honesty-note"><Info size={19} /><p>The Target tab follows a movable object; a committed attack can miss if you move it. The current-target export includes the object and a baked take, not the interactive code. The walking preview is intentionally in place. Download the GLB for both in-place and forward-moving clips. You can drag the timeline to inspect any pose.</p></div>
    </>}</Modal>}
  </div>;
}
