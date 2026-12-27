// En VR simple : la commande « Forme » du menu change la disposition
import { chromium } from 'playwright-core'; import { readFileSync } from 'node:fs';
const [, , url, zipPath, out] = process.argv, zip = readFileSync(zipPath).toString('base64');
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await (await b.newContext({ viewport: { width: 780, height: 390 }, hasTouch: true, isMobile: true })).newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.stack.slice(0, 400)));
await p.goto(url); await p.evaluate((z) => zn3d.open(Uint8Array.from(atob(z), (c) => c.charCodeAt(0)).buffer), zip); await p.waitForTimeout(900);
await p.evaluate(() => { setInterval(() => dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 0, gamma: -90 })), 50); Object.defineProperty(screen.orientation, 'angle', { get: () => 90 }); });
await p.click('#more'); await p.click('#vr'); await p.waitForTimeout(300); await p.click('#vrsimple'); await p.waitForTimeout(1500);
for (let i = 0; i < 5; i++) { const t = await p.evaluate(() => { const v = zn3d.vr; v.openMenu(); const z = [...v.zones.values()].flat().find((q) => q.key === 'shape'); z.run(); return z.label; }); await p.waitForTimeout(1500); console.log(t, '->', await p.evaluate(() => zn3d.view.shape)); await p.screenshot({ path: `${out}/${i}.jpg`, type: 'jpeg' }); }
await p.evaluate(() => { zn3d.vr.openMenu(-0.2); }); await p.waitForTimeout(400); await p.screenshot({ path: `${out}/5.jpg`, type: 'jpeg' }); await b.close();
