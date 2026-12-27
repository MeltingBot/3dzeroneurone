// Vue 2D du dossier d'essai, dans chaque mode
import { chromium } from 'playwright-core'; import { readFileSync } from 'node:fs';
const [, , url, zip, out] = process.argv; const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1200, height: 700 } }); p.on('pageerror', (e) => console.log('PAGEERR', e.stack.slice(0, 300)));
await p.goto(url); await p.evaluate((z) => zn3d.open(Uint8Array.from(atob(z), (c) => c.charCodeAt(0)).buffer), readFileSync(zip).toString('base64')); await p.waitForTimeout(800); await p.keyboard.press('d');
for (const [i, k] of ['1', '2', '3'].entries()) { await p.keyboard.press(k); await p.waitForTimeout(1500); await p.screenshot({ path: `${out}/${i + 1}.jpg`, type: 'jpeg' }); }
await p.keyboard.press('1'); await p.waitForTimeout(1300); const z = await p.evaluate(() => zn3d.view.layout.node.filter((_, i) => i % 3 === 2).every((v) => v === 0)); await p.keyboard.press('d'); await p.waitForTimeout(1500); console.log('à plat', z, '| retour en volume', await p.evaluate(() => zn3d.view.volume)); await p.screenshot({ path: `${out}/4.jpg`, type: 'jpeg' }); await b.close();
