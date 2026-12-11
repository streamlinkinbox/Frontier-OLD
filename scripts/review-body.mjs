import fs from 'node:fs/promises';
import { openBrowser } from './browser.mjs';
const browser = await openBrowser();
const page = await browser.newPage({ viewport: { width: 1360, height: 940 }, reducedMotion: 'reduce' });
page.setDefaultTimeout(90000); page.on('pageerror', e => console.log('PAGE ERROR', e.message));
await fs.mkdir('research/body-review', { recursive: true });
try {
  await page.goto('http://localhost:5173', { waitUntil: 'networkidle', timeout: 120000 });
  await page.waitForFunction(() => !!window.__specimen);
  await page.getByRole('tab', { name: 'Animate', exact: true }).click();
  await page.getByRole('button', { name: 'Pause animation', exact: true }).click();
  for (const name of ['overall', 'head', 'abdomen']) {
    const data = await page.evaluate(async name => {
      const v = window.__specimen;
      v.setState({ ...v.state, targetMode: false, playing: false, motion: 'idle' }); v.seek(0);
      const { poseScorpion } = await import('/src/model/motion.ts'); poseScorpion(v.rig, 'idle', 0);
      v.controls.enableDamping = false;
      if (name === 'overall') v.setView('perspective', true);
      else {
        v.camera.position.set(...(name === 'head' ? [2.65, 3.9, 3.15] : [2.0, 5.9, .0]));
        v.controls.target.set(...(name === 'head' ? [0, .87, .58] : [0, .82, -1.08]));
        v.camera.fov = name === 'head' ? 24 : 23; v.camera.updateProjectionMatrix(); v.controls.update();
      }
      const blob = await v.capture();
      return new Promise(resolve => { const r = new FileReader(); r.onload = () => resolve(r.result); r.readAsDataURL(blob); });
    }, name);
    await fs.writeFile(`research/body-review/${name}.png`, Buffer.from(data.split(',')[1], 'base64')); console.log(name);
  }
} finally { await browser.close(); }
