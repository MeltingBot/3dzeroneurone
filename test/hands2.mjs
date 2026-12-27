import { chromium } from 'playwright-core'; import { readFileSync } from 'node:fs';
const [, , url, zipPath, mjpeg, out, theme] = process.argv, zip = readFileSync(zipPath).toString('base64');
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${mjpeg}`] });
const p = await b.newPage({ viewport: { width: 1280, height: 760 } }); p.on('pageerror', (e) => console.log('PAGEERR', e.stack.slice(0, 400)));
await p.goto(url); await p.evaluate((z) => zn3d.open(Uint8Array.from(atob(z), (c) => c.charCodeAt(0)).buffer), zip); if (theme) await p.click('#theme');
await p.click('#hands'); await p.waitForFunction(() => zn3d.hands?.frames > 8, null, { timeout: 30000 }); await p.waitForTimeout(500); console.log(await p.textContent('#guide p'), await p.evaluate(() => [...document.querySelectorAll('.cur')].length));
await p.screenshot({ path: out, type: 'jpeg' }); await p.click('#help'); console.log('guide masqué', await p.isHidden('#guide')); await p.click('#hands'); console.log('arrêt', await p.isHidden('#cam')); await b.close();
