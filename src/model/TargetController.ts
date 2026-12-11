import type { ScorpionRig } from './scorpion';
import { createTargetPlan, poseTargetBase, poseTargetAction, measureTargetContact, pinchActuation, stingActuation, DEFAULT_TARGET, TARGET_CONTACT_TIME, TARGET_DURATION, TARGET_COMMIT_TIME, type TargetSettings, type TargetPlan, type TargetMeasurement } from './targeting';

export interface TargetFeedback {
  settings: TargetSettings;
  reachable: boolean;
  reason: string;
  side: 'left' | 'right';
  busy: boolean;
  committed: boolean;
  phase: string;
  time: number;
  duration: number;
  result: 'hit' | 'miss' | null;
  errorMm: number | null;
}

/** Controller state is deliberately independent of React and the renderer.
 * Planning may track a moving handle; the final drive is committed, not homing.
 * Contact is evaluated from the posed mesh's real needle/tooth landmarks. */
export class TargetController {
  settings: TargetSettings;
  plan: TargetPlan;
  action: { plan: TargetPlan; time: number; scored: boolean } | null = null;
  measurement: TargetMeasurement | null = null;
  constructor(public rig: ScorpionRig, settings: TargetSettings = DEFAULT_TARGET) {
    this.settings = { ...settings, position: [...settings.position] };
    this.plan = createTargetPlan(rig, this.settings);
    this.settings = this.plan.settings;
    this.pose();
  }
  setSettings(settings: TargetSettings) {
    if (JSON.stringify(settings) === JSON.stringify(this.settings)) return;
    const changedTool = settings.kind !== this.settings.kind || settings.claw !== this.settings.claw;
    this.settings = { ...settings, position: [...settings.position] };
    this.plan = createTargetPlan(this.rig, this.settings);
    this.settings = this.plan.settings;
    if (changedTool) this.cancel();
    else if (this.action && this.action.time < TARGET_COMMIT_TIME[this.action.plan.settings.kind]) {
      if (this.plan.reachable) this.action.plan = this.plan;
      else this.cancel();
    }
    if (!this.action) this.measurement = null;
    this.pose();
  }
  attack() {
    if (this.action || !this.plan.reachable) return false;
    this.action = { plan: this.plan, time: 0, scored: false };
    this.measurement = null;
    this.pose(); return true;
  }
  cancel() { this.action = null; this.measurement = null; }
  advance(delta: number) {
    const action = this.action;
    if (!action) return false;
    const kind = action.plan.settings.kind;
    const previous = action.time;
    action.time = Math.min(TARGET_DURATION[kind], action.time + Math.max(0, delta));
    const contact = TARGET_CONTACT_TIME[kind];
    // Evaluate the contact event even if a low rendering frame rate skips over
    // its exact sample. Never substitute the controller position for a mesh point.
    if (!action.scored && previous <= contact && action.time >= contact) {
      poseTargetAction(this.rig, action.plan, contact);
      this.measurement = measureTargetContact(this.rig, action.plan, this.settings.position);
      action.scored = true;
    }
    this.pose();
    if (action.time >= TARGET_DURATION[kind]) { this.action = null; this.pose(); }
    return true;
  }
  pose() {
    if (!this.action && !this.plan.reachable) poseTargetBase(this.rig, this.settings);
    else poseTargetAction(this.rig, this.action?.plan ?? this.plan, this.action?.time ?? null);
  }
  feedback(): TargetFeedback {
    const kind = this.action?.plan.settings.kind ?? this.settings.kind;
    const phase = this.action ? (kind === 'sting' ? stingActuation(this.action.time) : pinchActuation(this.action.time)).phase : this.plan.reachable ? 'Tracking' : 'Out of reach';
    return {
      settings: this.settings, reachable: this.plan.reachable, reason: this.plan.reason,
      side: (this.action?.plan.side ?? this.plan.side) < 0 ? 'left' : 'right',
      busy: !!this.action, committed: !!this.action && this.action.time >= TARGET_COMMIT_TIME[kind],
      phase, time: this.action?.time ?? 0, duration: TARGET_DURATION[kind],
      result: this.measurement ? this.measurement.hit ? 'hit' : 'miss' : null,
      errorMm: this.measurement ? this.measurement.error * 20 : null,
    };
  }
}
