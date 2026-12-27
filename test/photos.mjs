// Postures lues par MediaPipe sur de vraies photos de mains, droites puis penchées
import { chromium } from 'playwright-core'; import { readFileSync, readdirSync } from 'node:fs';
const [, , url, dir] = process.argv; const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=/tmp/hand.mjpeg'] });
const p = await b.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message)); await p.goto(url); await p.evaluate(() => document.querySelector('#hands').onclick()); await p.waitForFunction(() => zn3d.hands, null, { timeout: 40000 });
await p.evaluate(() => { window.lm = zn3d.hands.lm; zn3d.hands.read = () => null; });
for (const f of readdirSync(dir).filter((f) => f.endsWith('.jpg'))) console.log(f, JSON.stringify(await p.evaluate(async (src) => {
  const im = new Image(); im.src = src; await im.decode(); const out = {}, c = document.createElement('canvas'); c.width = 640; c.height = 480; const g = c.getContext('2d'); window.T ??= performance.now() + 1e5;
  for (const deg of [0, -25, 25]) { const show = (on) => { g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#999'; g.fillRect(0, 0, 640, 480); if (on) { const k = Math.min(560 / im.width, 420 / im.height); g.translate(320, 240); g.rotate(deg * Math.PI / 180); g.scale(k, k); g.drawImage(im, -im.width / 2, -im.height / 2); } }; show(false); for (let i = 0; i < 2; i++) window.lm.detectForVideo(c, (T += 33)); show(true); let r; for (let i = 0; i < 3; i++) r = window.lm.detectForVideo(c, (T += 33)); out[deg] = r.worldLandmarks.map((w) => zn3d.posture(w)); }
  return out;
}, `data:image/jpeg;base64,${readFileSync(`${dir}/${f}`).toString('base64')}`)));
await b.close();
