import { Crosshair, Grab, Zap, Move3D, Check, AlertCircle, Download, LoaderCircle } from 'lucide-react';
import type { TargetFeedback } from '../model/TargetController';
import { targetPresets, type ClawChoice, type TargetSettings } from '../model/targeting';
import type { V3 } from '../model/geometry';

export function TargetPanel({ settings, feedback, ready, speed, exporting, onChange, onSpeed, onAttack, onExport }: {
  settings: TargetSettings; feedback?: TargetFeedback; ready: boolean; speed: number; exporting: boolean;
  onChange: (value: TargetSettings) => void; onSpeed: (value: number) => void; onAttack: () => void; onExport: () => void;
}) {
  const presets = targetPresets(settings.kind);
  const patch = (value: Partial<TargetSettings>) => {
    // Switching tools may switch an explicit preset; never relocate a custom target.
    const preset = (Object.keys(presets) as (keyof typeof presets)[]).find(key => settings.position.every((v, i) => Math.abs(v - presets[key][i]) < .002));
    const position = value.kind && preset ? [...targetPresets(value.kind)[preset]] as V3 : settings.position;
    onChange({ ...settings, position, ...value });
  };
  const canAttack = ready && feedback?.reachable && !feedback.busy;
  const point = (axis: number, value: number) => { const position = [...settings.position] as V3; position[axis] = value; patch({ position }); };
  return <div className="target-panel" role="tabpanel" id="target-panel" aria-labelledby="target-tab">
    <div className="section-label">LIVE TARGET CONTROL<span><i className="target-live-dot" />FOLLOWING</span></div>
    <h3>Aim at something.</h3>
    <p className="target-intro"><Move3D size={14} />Drag the amber object. Shift-drag to lift it.</p>
    <div className="target-tools" aria-label="Attack tool">
      <button aria-label="Pincer tool" className={settings.kind === 'pinch' ? 'active' : ''} aria-pressed={settings.kind === 'pinch'} onClick={() => patch({ kind: 'pinch' })}><Grab size={17} /><span>Pincer<span>Grasp the object</span></span></button>
      <button aria-label="Stinger tool" className={settings.kind === 'sting' ? 'active' : ''} aria-pressed={settings.kind === 'sting'} onClick={() => patch({ kind: 'sting' })}><Zap size={17} /><span>Stinger<span>Directed contact</span></span></button>
    </div>
    {settings.kind === 'pinch' && <div className="target-claw-row"><span>Use claw</span><div className="segmented">{(['auto', 'left', 'right'] as ClawChoice[]).map(claw => <button key={claw} className={settings.claw === claw ? 'active' : ''} aria-pressed={settings.claw === claw} aria-label={`${claw} claw`} onClick={() => patch({ claw })}>{claw[0].toUpperCase() + claw.slice(1)}</button>)}</div></div>}
    <div className={`target-feedback ${feedback?.result === 'hit' ? 'is-hit' : feedback?.result === 'miss' ? 'is-miss' : feedback?.reachable === false ? 'is-out' : ''}`} role="status" aria-live="polite">
      <span className="target-feedback-icon">{feedback?.result === 'hit' ? <Check size={16} /> : feedback?.reachable === false || feedback?.result === 'miss' ? <AlertCircle size={16} /> : <Crosshair size={16} />}</span>
      <div><strong>{!ready ? 'Preparing controller…' : feedback?.result === 'hit' ? 'Contact verified' : feedback?.result === 'miss' ? 'Miss — target moved' : feedback?.busy ? feedback.phase : feedback?.reachable ? 'Target within reach' : 'Target out of reach'}</strong>
        <span>{feedback?.errorMm != null ? `Entry / grasp offset ${feedback.errorMm < .1 ? '< 0.1' : feedback.errorMm.toFixed(1)} mm` : settings.kind === 'pinch' ? `${feedback?.side ?? 'Auto'} pincer · object-sized closure` : 'Curved aculeus · surface contact'}</span></div>
    </div>
    <button className="target-attack-button" aria-label={settings.kind === 'sting' ? 'Sting target' : 'Grasp target'} disabled={!canAttack} onClick={onAttack}><Crosshair size={16} />{feedback?.busy ? feedback.phase : settings.kind === 'sting' ? 'Sting target' : 'Grasp target'}<kbd aria-hidden="true">Space</kbd></button>
    <button className="target-export" disabled={!ready || exporting || !feedback?.reachable} onClick={onExport}>{exporting ? <LoaderCircle size={13} className="spin" /> : <Download size={13} />}Export this target take <span>GLB</span></button>
    {feedback?.reachable === false && <p className="target-range-warning">{feedback.reason}</p>}
    <div className="target-position-title">POSITION<span>{settings.kind === 'pinch' ? 'Pincer reach presets' : 'Stinger reach presets'} · mm</span></div>
    <div className="target-presets">{(['left', 'front', 'right'] as const).map(name => <button key={name} aria-label={`Target ${name}`} className={settings.position.every((value, i) => Math.abs(value - presets[name][i]) < .02) ? 'active' : ''} onClick={() => patch({ position: [...presets[name]] })}>{name === 'left' ? '↖ Left' : name === 'front' ? '↑ Front' : 'Right ↗'}</button>)}</div>
    <div className="target-axes">{[
      { label: 'Left / right', axis: 0, min: -2.75, max: 2.75, letter: 'X' },
      { label: 'Height', axis: 1, min: .45, max: 2.5, letter: 'Y' },
      { label: 'Depth', axis: 2, min: .65, max: 3.9, letter: 'Z' },
    ].map(a => <div className="target-axis" key={a.axis}>
      <div><label htmlFor={`target-axis-${a.letter}`}><b>{a.letter}</b>{a.label}</label><output htmlFor={`target-axis-${a.letter}`}>{(settings.position[a.axis] * 20).toFixed(1)}</output></div>
      <input id={`target-axis-${a.letter}`} aria-label={`Target ${a.label.toLowerCase()}`} type="range" className="range" min={a.min} max={a.max} step=".01" value={settings.position[a.axis]} onChange={e => point(a.axis, Number(e.target.value))} style={{ '--progress': `${(settings.position[a.axis] - a.min) / (a.max - a.min) * 100}%` } as React.CSSProperties} />
    </div>)}</div>
    <div className="target-speed-row"><span>Playback</span><div className="segmented">{[.25, .5, 1].map(value => <button key={value} aria-pressed={speed === value} className={speed === value ? 'active' : ''} onClick={() => onSpeed(value)}>{value}×</button>)}</div></div>
    <p className="target-method">Tracks during aiming. The final drive commits; moving the object then can cause a miss. Unreachable targets do not stretch the rig.</p>

  </div>;
}
