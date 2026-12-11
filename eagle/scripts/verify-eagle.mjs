import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import validator from 'gltf-validator';
import { openBrowser } from './browser.mjs';

const browser = await openBrowser();
const page = await browser.newPage({ viewport: { width: 1380, height: 900 }, reducedMotion: 'reduce' });
page.setDefaultTimeout(120000);
const errors = []; page.on('pageerror', error => errors.push(error.message));
await fs.mkdir('research/screens', { recursive: true });
await fs.mkdir('exports', { recursive: true });

try {
  await page.goto(process.env.BASE_URL || 'http://localhost:5174', { waitUntil: 'networkidle', timeout: 120000 });
  await page.waitForFunction(() => window.__eagle?.renderer?.info);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const stats = await page.evaluate(() => window.__eagle.rig.stats);
  console.log('Rendered eagle:', stats);
  assert.ok(stats.triangles > 40000 && stats.feathers > 800);

  // Every clip must actually pose the rig and stay free of runtime errors.
  for (const [index, clip] of ['idle', 'walk', 'flap', 'glide', 'takeoff', 'landing', 'screech', 'headTurn'].entries()) {
    await page.keyboard.press(String(index + 1));
    await page.waitForFunction(c => window.__eagle.state.clip === c, clip);
    await page.waitForTimeout(250);
    const info = await page.evaluate(() => ({ triangles: window.__eagle.renderer.info.render.triangles, clip: window.__eagle.state.clip }));
    assert.ok(info.triangles > 10000, `${clip} renders geometry`);
    console.log(`${clip}: renders ${info.triangles} triangles`);
  }

  // Close-up inspections of the parts the user called out: beak/head, feet & talons, folded plumage, spread wing.
  const shots = [
    ['head-beak', 'head', 'idle', 0], ['feet-talons', 'ground', 'idle', 0], ['perched-folded', 'full', 'idle', 0],
    ['flap-mid', 'side', 'flap', .19], ['glide-spread', 'front', 'glide', 1.7], ['landing-flare', 'side', 'landing', 1.2],
    ['takeoff-leap', 'side', 'takeoff', .6], ['screech-gape', 'head', 'screech', .95],
  ];
  for (const [name, view, clip, time] of shots) {
    await page.evaluate(([clip, time, view]) => {
      const v = window.__eagle;
      v.setState({ ...v.state, clip, playing: false }); v.seek(time); v.setView(view, true);
    }, [clip, time, view]);
    await page.screenshot({ path: `research/screens/${name}.png`, timeout: 120000 });
  }

  // Export through the real UI button and validate the downloaded GLB.
  const pending = page.waitForEvent('download', { timeout: 180000 });
  await page.getByRole('button', { name: /Download GLB/ }).click();
  await (await pending).saveAs('exports/golden-eagle-animated.glb');
  execFileSync(process.execPath, ['scripts/validate-glb.mjs'], { stdio: 'inherit' });
  console.log('UI download and Khronos validation passed.');

  // Independent replay: load the exported file and compare landmark nodes to the live rig.
  const replay = await page.evaluate(async () => {
    const { GLTFLoader } = await import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js');
    const { AnimationMixer, LoopOnce, Vector3 } = await import('/node_modules/three/build/three.module.js');
    const { poseEagle, CLIPS } = await import('/src/model/motion.ts');
    const file = await new GLTFLoader().loadAsync('/exports/golden-eagle-animated.glb');
    const mixer = new AnimationMixer(file.scene), v = window.__eagle;
    const results = [];
    // Sample at exact baked frame times (fractions of each clip's duration).
    const map = { Idle: ['idle', 0, false], Walk_in_place: ['walk', .5, false], Flap: ['flap', .25, false], Glide: ['glide', 1.7 / 6, false], Take_off: ['takeoff', 2.4 / 2.8, false], Landing: ['landing', 1.2 / 3.2, false], Screech: ['screech', .95 / 3.5, false], Head_turn: ['headTurn', 1.4 / 4, false], Walk_root_motion: ['walk', .5, true] };
    for (const clip of file.animations) {
      const [live, fraction, rootMotion] = map[clip.name];
      const time = clip.duration * fraction;
      mixer.stopAllAction(); mixer.setTime(0);
      const action = mixer.clipAction(clip); action.reset().setLoop(LoopOnce, 1); action.clampWhenFinished = true; action.play();
      mixer.update(time); file.scene.updateMatrixWorld(true);
      poseEagle(v.rig, live, time, rootMotion);
      let worst = 0;
      // Compare distal landmarks: wingtip primary, tail fan, leg, toe and jaw.
      for (const liveNode of [v.rig.head, v.rig.neck[2], v.rig.wings[0].primaries[9].twist, v.rig.rectrices[5].root, v.rig.legs[0].tarsus, v.rig.legs[0].toes[1], v.rig.jaw]) {
        const exportedNode = file.scene.getObjectByName(liveNode.name);
        if (!exportedNode) throw new Error(`Missing node ${liveNode.name} in export`);
        worst = Math.max(worst, exportedNode.getWorldPosition(new Vector3()).distanceTo(liveNode.getWorldPosition(new Vector3())));
      }
      results.push({ clip: clip.name, duration: +clip.duration.toFixed(3), worstNodeErrorMetres: worst });
    }
    return results;
  });
  console.log('Independent GLB replay:', replay);
  for (const r of replay) assert.ok(r.worstNodeErrorMetres < 5e-4, JSON.stringify(r));

  // Mobile layout sanity.
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
  await page.screenshot({ path: 'research/screens/mobile.png', timeout: 120000 });
  assert.deepEqual(errors, []);
  console.log('PASS: all clips, screenshots, export, replay, mobile and runtime checks.');
} finally { await browser.close(); }
