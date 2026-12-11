import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { expect } from '@playwright/test';
import { openBrowser } from './browser.mjs';

const browser = await openBrowser();
const page = await browser.newPage({ viewport: { width: 1360, height: 940 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
page.setDefaultTimeout(90000);
const pageErrors = [];
page.on('pageerror', error => pageErrors.push(error.message));
await fs.mkdir('research/screenshots', { recursive: true });
await fs.mkdir('exports', { recursive: true });

async function pause() {
  if (await page.getByRole('button', { name: 'Pause animation', exact: true }).count()) await page.getByRole('button', { name: 'Pause animation', exact: true }).click();
  await page.waitForFunction(() => !window.__specimen.state.playing);
}
async function captureModel(name, view, motion, time) {
  const uri = await page.evaluate(async ([view, motion, time]) => {
    const v = window.__specimen;
    v.setState({ ...v.state, motion, playing: false }); v.setView(view, true); v.seek(time);
    const { poseScorpion } = await import('/src/model/motion.ts');
    poseScorpion(v.rig, motion, time);
    const blob = await v.capture();
    return new Promise(resolve => { const r = new FileReader(); r.onload = () => resolve(r.result); r.readAsDataURL(blob); });
  }, [view, motion, time]);
  await fs.writeFile(`research/screenshots/${name}.png`, Buffer.from(uri.split(',')[1], 'base64'));
}

try {
  await page.goto(process.env.BASE_URL || 'http://localhost:5173', { waitUntil: 'networkidle', timeout: 120000 });
  await page.waitForFunction(() => !!window.__specimen);
  await page.getByRole('tab', { name: 'Animate', exact: true }).click();
  await page.waitForFunction(() => !window.__specimen.state.targetMode);
  await pause();
  const stats = await page.evaluate(() => window.__specimen.rig.stats);
  console.log('Rendered mesh:', stats);
  assert.equal(await page.locator('.viewer-error').count(), 0);

  // Export through the actual user-facing download control.
  const pending = page.waitForEvent('download', { timeout: 120000 });
  await page.getByRole('button', { name: /Download 3D model/ }).click();
  await (await pending).saveAs('exports/emperor-scorpion-animated.glb');
  execFileSync(process.execPath, ['scripts/validate-glb.mjs'], { stdio: 'inherit' });
  console.log('Actual download and Khronos validation passed.');

  // Independently decode the saved file and evaluate its baked animations.
  // Compare distal anatomical landmarks against the authoring rig in metres.
  const replay = await page.evaluate(async () => {
    const { GLTFLoader } = await import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js');
    const { AnimationMixer, LoopOnce, Vector3, Mesh } = await import('/node_modules/three/build/three.module.js');
    const { poseScorpion } = await import('/src/model/motion.ts');
    const loaded = await new GLTFLoader().loadAsync('/exports/emperor-scorpion-animated.glb');
    const mixer = new AnimationMixer(loaded.scene), v = window.__specimen;
    const { createTargetPlan, poseTargetAction, DEFAULT_TARGET, targetPresets, TARGET_ACTION_RATE, TARGET_CONTACT_TIME } = await import('/src/model/targeting.ts');
    const clipMap = { Idle: ['idle', 2.2, false], Walk_in_place: ['walk', .65, false], Pincer_attack: ['pinch', TARGET_CONTACT_TIME.pinch, false], Directed_sting: ['sting', TARGET_CONTACT_TIME.sting, false], Walk_root_motion: ['walk', .65, true] };
    const results = [];
    for (const clip of loaded.animations) {
      const example = clip.name.endsWith('_target');
      const kind = clip.name.startsWith('Pincer') ? 'pinch' : 'sting';
      const side = clip.name.includes('_left_') ? 'left' : 'right';
      const [motion, defaultTime, root] = example ? [kind, TARGET_CONTACT_TIME[kind], false] : clipMap[clip.name];
      const plan = example ? createTargetPlan(v.rig, { ...DEFAULT_TARGET, kind, position: [...targetPresets(kind)[side]], claw: kind === 'pinch' ? side : 'auto' }) : null;
      const samples = motion === 'sting' ? [.40, .82, 1.1].map(t => t / TARGET_ACTION_RATE) : motion === 'pinch' ? [.25, .72, 1.3].map(t => t / TARGET_ACTION_RATE) : [defaultTime];
      for (const time of samples) {
        mixer.stopAllAction(); mixer.setTime(0);
        const action = mixer.clipAction(clip); action.reset().setLoop(LoopOnce, 1); action.clampWhenFinished = true; action.play();
        mixer.update(time); loaded.scene.updateMatrixWorld(true);
        if (plan) poseTargetAction(v.rig, plan, time); else poseScorpion(v.rig, motion, time, root);
        let maxError = 0;
        for (const name of ['Foot_L1', 'Foot_L4', 'Foot_R2', 'Foot_R3', 'Aculeus_tip', 'Fixed_contact_L', 'Moving_contact_L', 'Fixed_contact_R', 'Moving_contact_R', 'Tergite_4', 'Metasomal_socket']) {
          const target = v.rig.root.getObjectByName(name), actual = loaded.scene.getObjectByName(name);
          if (!target || !actual) throw new Error(`Missing exported landmark ${name}`);
          const expected = target.getWorldPosition(new Vector3()).multiplyScalar(.02);
          maxError = Math.max(maxError, expected.distanceTo(actual.getWorldPosition(new Vector3())));
        }
        for (const marker of ['left', 'front', 'right']) {
          const object = loaded.scene.getObjectByName(`Example_target_${marker}`);
          const shouldShow = example ? marker === side : ['pinch', 'sting'].includes(motion) && marker === 'front';
          if (!object || object.scale.x !== (shouldShow ? 1 : 0)) throw new Error(`Wrong target visibility for ${clip.name}: ${marker}`);
        }
        results.push({ clip: clip.name, sampleTime: time, duration: clip.duration, maxLandmarkErrorMetres: maxError });
      }
    }
    let triangles = 0; loaded.scene.getObjectByName('Pandinus_imperator').traverse(o => { if (o.isMesh) triangles += (o.geometry.index?.count || o.geometry.attributes.position.count) / 3; });
    mixer.stopAllAction(); mixer.uncacheRoot(loaded.scene);
    loaded.scene.traverse(o => { if (o.isMesh) { o.geometry.dispose(); const mats = Array.isArray(o.material) ? o.material : [o.material]; mats.forEach(m => m.dispose()); } });
    v.seek(0); v.setState({ ...v.state, motion: 'idle', playing: false });
    return { results, triangles };
  });
  assert.equal(replay.triangles, stats.triangles);
  assert.equal(new Set(replay.results.map(r => r.clip)).size, 9);
  assert.equal(replay.results.length, 21);
  replay.results.forEach(result => assert.ok(result.maxLandmarkErrorMetres < 5e-5, JSON.stringify(result)));
  console.log('Independent GLB animation replay:', replay.results);

  if (process.argv.includes('--export-only')) { console.log('PASS: export and independent nine-clip replay.'); await browser.close(); process.exit(0); }
  await page.screenshot({ path: 'research/screenshots/final-desktop.png', timeout: 120000 });
  await captureModel('final-beauty', 'perspective', 'idle', 0);
  // Only this software-rendered test browser skips costly shadow passes during
  // the interaction checks. The real viewer's defaults and main beauty render do not.
  await page.evaluate(() => { window.__specimen.renderer.shadowMap.enabled = false; });
  await captureModel('final-sting', 'side', 'sting', .41);
  await captureModel('final-pinch', 'top', 'pinch', .36);
  await page.evaluate(() => { const v = window.__specimen; v.setState({ ...v.state, motion: 'idle', playing: false }); v.seek(0); v.setView('perspective', true); });

  // Playback, speed, timeline, and non-looping completion.
  await page.locator('.motion-card').nth(1).click();
  await page.waitForFunction(() => window.__specimen.state.motion === 'walk' && window.__specimen.time > .15);
  await pause();
  await page.locator('#speed').focus(); await page.locator('#speed').press('Home'); await page.locator('#speed').press('ArrowRight');
  await page.waitForFunction(() => window.__specimen.state.speed === .5);
  await page.getByRole('slider', { name: 'Animation timeline' }).focus();
  await page.getByRole('slider', { name: 'Animation timeline' }).press('End');
  await page.waitForFunction(() => window.__specimen.time >= 1.79 && !window.__specimen.state.playing);
  await page.getByRole('switch', { name: 'Loop animation', exact: true }).click();
  await page.getByRole('button', { name: 'Restart animation', exact: true }).click();
  await page.waitForFunction(() => window.__specimen.state.playing);
  await page.evaluate(() => window.__specimen.seek(1.795));
  await page.waitForFunction(() => !window.__specimen.state.playing);
  await expect(page.getByRole('button', { name: 'Play animation', exact: true })).toBeVisible();
  console.log('Playback, speed, timeline, loop-off and restart passed.');

  // Real material changes and projected anatomical labels.
  await page.getByRole('tab', { name: 'Inspect', exact: true }).click();
  await page.getByRole('button', { name: 'Wireframe', exact: true }).click();
  await page.waitForFunction(() => window.__specimen.rig.materials.shell.wireframe);
  await page.getByRole('button', { name: 'Clay', exact: true }).click();
  await page.waitForFunction(() => !window.__specimen.rig.materials.shell.normalMap && !window.__specimen.rig.materials.shell.map);
  await page.getByRole('button', { name: 'Textured', exact: true }).click();
  await page.getByRole('button', { name: 'UV', exact: true }).click();
  await page.waitForFunction(() => window.__specimen.rig.materials.shell.emissiveIntensity > .3);
  await page.getByRole('button', { name: 'Studio', exact: true }).click();
  await page.getByRole('switch', { name: 'Anatomy labels', exact: true }).click();
  await expect(page.locator('.anatomy-pin')).toHaveCount(5);
  await page.getByRole('button', { name: 'Inspect Telson', exact: true }).click();
  await expect(page.locator('.anatomy-popover')).toContainText('aculeus');
  await page.getByRole('button', { name: 'Close anatomy note', exact: true }).click();
  await page.getByRole('switch', { name: 'Anatomy labels', exact: true }).click();
  console.log('Wireframe, clay, UV, texture restoration and anatomical labels passed.');

  await page.getByRole('button', { name: /Reference library/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  assert.equal(await page.locator('.reference-card').count(), 7);
  assert.equal(await page.locator('.reference-card[href*="youtube.com"]').count(), 2);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.locator('.view-selector').click();
  await page.getByRole('menuitem', { name: 'Top view', exact: true }).click();
  await page.waitForFunction(() => window.__specimen.camera.position.y > 10);
  await page.getByRole('button', { name: 'Reset view (F)', exact: true }).click();
  await page.getByRole('button', { name: 'Auto-rotate specimen (R)', exact: true }).click();
  await page.waitForFunction(() => window.__specimen.controls.autoRotate);
  await page.getByRole('button', { name: 'Auto-rotate specimen (R)', exact: true }).click();
  await page.keyboard.press('Tab');
  // Shortcuts also work with a non-text control focused.
  await page.keyboard.press('1');
  await page.waitForFunction(() => window.__specimen.state.motion === 'idle');
  await pause();
  console.log('References, dialog dismissal, view presets, orbit and keyboard shortcuts passed.');

  const pngPending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save current view as PNG', exact: true }).click();
  await (await pngPending).saveAs('research/screenshots/capture-control.png');
  const png = await fs.readFile('research/screenshots/capture-control.png');
  assert.equal(png.readUInt32BE(0), 0x89504e47);
  assert.ok(png.length > 10000);

  await page.getByRole('tab', { name: 'Animate', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => document.querySelector('canvas').clientWidth < 400);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'No horizontal overflow on mobile');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: 'research/screenshots/final-mobile.png', timeout: 120000 });
  console.log('PNG capture and mobile layout passed.');
  assert.deepEqual(pageErrors, []);
  console.log('PASS: no browser runtime errors.');
} finally { await browser.close(); }
