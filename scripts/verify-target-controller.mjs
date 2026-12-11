import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { expect } from '@playwright/test';
import validator from 'gltf-validator';
import { openBrowser } from './browser.mjs';

const browser = await openBrowser();
const page = await browser.newPage({ viewport: { width: 1360, height: 940 }, reducedMotion: 'reduce' });
page.setDefaultTimeout(90000);
const errors = []; page.on('pageerror', error => errors.push(error.message));
await fs.mkdir('research/targets', { recursive: true }); await fs.mkdir('exports', { recursive: true });
const feedback = () => page.evaluate(() => window.__specimen.targetController.feedback());
const finish = () => page.waitForFunction(() => !window.__specimen.targetController.feedback().busy);
async function hit(kind, side) {
  await finish();
  await page.getByRole('button', { name: kind === 'sting' ? 'Stinger tool' : 'Pincer tool', exact: true }).click();
  await page.getByRole('button', { name: `Target ${side}`, exact: true }).click();
  await page.waitForFunction(() => window.__specimen.targetController.feedback().reachable);
  await page.getByRole('button', { name: kind === 'sting' ? 'Sting target' : 'Grasp target', exact: true }).click();
  await page.waitForFunction(() => window.__specimen.targetController.feedback().result !== null);
  const result = await feedback(); assert.equal(result.result, 'hit'); assert.equal(result.side, side); assert.ok(result.errorMm < .1);
  console.log(`${side} ${kind}: ${result.result}, ${result.errorMm.toFixed(5)} mm error`);
  await finish();
}
async function contactImage(kind, name) {
  const uri = await page.evaluate(async kind => {
    const v = window.__specimen;
    const { poseTargetAction, TARGET_CONTACT_TIME } = await import('/src/model/targeting.ts');
    v.targetController.cancel(); poseTargetAction(v.rig, v.targetController.plan, TARGET_CONTACT_TIME[kind]); v.targetHandle.update(true);
    const blob = await v.capture();
    const result = await new Promise(resolve => { const r = new FileReader(); r.onload = () => resolve(r.result); r.readAsDataURL(blob); });
    v.targetController.pose(); return result;
  }, kind);
  await fs.writeFile(`research/targets/${name}.png`, Buffer.from(uri.split(',')[1], 'base64'));
}

try {
  await page.goto(process.env.BASE_URL || 'http://localhost:5173', { waitUntil: 'networkidle', timeout: 120000 });
  await page.waitForFunction(() => !!window.__specimen?.targetController);
  await expect(page.getByRole('tab', { name: 'Target', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.screenshot({ path: 'research/targets/controller-desktop.png', timeout: 120000 });
  await hit('sting', 'left'); await hit('sting', 'right'); await contactImage('sting', 'sting-contact');
  await hit('pinch', 'left'); await hit('pinch', 'right'); await contactImage('pinch', 'pincer-contact');

  // Explicit wrong-side selection is rejected, not silently replaced by auto.
  await page.getByRole('button', { name: 'left claw', exact: true }).click();
  await page.waitForFunction(() => !window.__specimen.targetController.feedback().reachable);
  await expect(page.getByRole('button', { name: 'Grasp target', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'auto claw', exact: true }).click();
  await page.waitForFunction(() => window.__specimen.targetController.feedback().reachable);

  // Drag the actual 3D object. The camera must not orbit with it.
  const before = await page.evaluate(() => {
    const v = window.__specimen, p = v.targetHandle.object.position.clone().project(v.camera), rect = v.renderer.domElement.getBoundingClientRect();
    return { x: rect.left + (p.x * .5 + .5) * rect.width, y: rect.top + (-p.y * .5 + .5) * rect.height, target: [...v.targetController.settings.position], camera: v.camera.position.toArray() };
  });
  await page.mouse.move(before.x, before.y); await page.mouse.down(); await page.mouse.move(before.x + 32, before.y + 13, { steps: 6 }); await page.mouse.up();
  const after = await page.evaluate(() => ({ target: window.__specimen.targetController.settings.position, camera: window.__specimen.camera.position.toArray(), enabled: window.__specimen.controls.enabled }));
  assert.ok(Math.hypot(...after.target.map((x, i) => x - before.target[i])) > .08, 'sphere drag moves the target');
  assert.ok(Math.hypot(...after.camera.map((x, i) => x - before.camera[i])) < 1e-6, 'drag does not orbit camera'); assert.equal(after.enabled, true);
  console.log('3D target drag and orbit isolation passed.');

  // Height is independently controllable; direct canvas keyboard interaction is accessible.
  await page.getByRole('slider', { name: 'Target height', exact: true }).focus();
  await page.getByRole('slider', { name: 'Target height', exact: true }).press('ArrowUp');
  const y = (await feedback()).settings.position[1];
  await page.locator('canvas').focus(); await page.keyboard.press('Shift+ArrowUp');
  await page.waitForFunction(y => window.__specimen.targetController.settings.position[1] > y + .04, y);

  const miss = await page.evaluate(async () => {
    const { TARGET_COMMIT_TIME, TARGET_CONTACT_TIME } = await import('/src/model/targeting.ts');
    const v = window.__specimen, c = v.targetController;
    v.setTarget({ ...c.settings, kind: 'sting', position: [-1.45, 1.35, 1.95], claw: 'auto' });
    c.attack(); c.advance((TARGET_COMMIT_TIME.sting + TARGET_CONTACT_TIME.sting) / 2); v.setTarget({ ...c.settings, position: [1.45, 1.35, 1.95] }); c.advance(.04);
    return c.feedback();
  });
  assert.equal(miss.result, 'miss'); assert.ok(miss.errorMm > 20); await finish();
  console.log('Moving a committed target produces a measured miss.');

  // Save a portable take through its actual UI control, including the object.
  await page.getByRole('button', { name: 'Pincer tool', exact: true }).click();
  await page.getByRole('button', { name: 'Target right', exact: true }).click();
  const pending = page.waitForEvent('download', { timeout: 120000 });
  await page.getByRole('button', { name: /Export this target take/ }).click();
  await (await pending).saveAs('exports/scorpion-pincer-target-take.glb');
  const data = await fs.readFile('exports/scorpion-pincer-target-take.glb');
  const report = await validator.validateBytes(new Uint8Array(data), { maxIssues: 1000 });
  assert.equal(report.issues.numErrors, 0); assert.equal(report.issues.numWarnings, 0);
  const replay = await page.evaluate(async () => {
    const { TARGET_CONTACT_TIME } = await import('/src/model/targeting.ts');
    const { GLTFLoader } = await import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js');
    const { AnimationMixer, LoopOnce, Vector3 } = await import('/node_modules/three/build/three.module.js');
    const file = await new GLTFLoader().loadAsync('/exports/scorpion-pincer-target-take.glb');
    if (file.animations.length !== 1) throw new Error('A current-target take should contain one animation.');
    const mixer = new AnimationMixer(file.scene); const action = mixer.clipAction(file.animations[0]); action.setLoop(LoopOnce, 1).play(); mixer.update(TARGET_CONTACT_TIME.pinch); file.scene.updateMatrixWorld(true);
    const object = file.scene.getObjectByName('Controller_target'); if (!object) throw new Error('The exported target object is missing.');
    const centre = object.getWorldPosition(new Vector3()), radius = object.userData.radiusMetres;
    const fixed = file.scene.getObjectByName('Fixed_contact_R').getWorldPosition(new Vector3());
    const moving = file.scene.getObjectByName('Moving_contact_R').getWorldPosition(new Vector3());
    return { fixedErrorMetres: Math.abs(fixed.distanceTo(centre) - radius), movingErrorMetres: Math.abs(moving.distanceTo(centre) - radius), clip: file.animations[0].name };
  });
  assert.ok(replay.fixedErrorMetres < .00005 && replay.movingErrorMetres < .00005); console.log('Target-take replay:', replay);

  await page.setViewportSize({ width: 390, height: 844 }); await page.evaluate(() => window.scrollTo(0, 0));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
  await page.screenshot({ path: 'research/targets/controller-mobile.png', timeout: 120000 });
  await expect(page.getByRole('tab', { name: 'Target', exact: true })).toHaveAttribute('aria-selected', 'true');
  assert.deepEqual(errors, []); console.log('PASS: controller, dragging, presets, contacts, export, mobile and runtime checks.');
} finally { await browser.close(); }
