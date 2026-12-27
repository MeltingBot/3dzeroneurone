import { chromium } from 'playwright-core'; import { readFileSync } from 'node:fs'; import { zipSync, strToU8 } from 'fflate';
const [, , url, zipPath, out, big] = process.argv;
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1280, height: 760 } }); p.on('pageerror', (e) => console.log('PAGEERR', e.stack.slice(0, 400)));
const N = 10000, buf = big ? zipSync({ 'dossier.json': strToU8(JSON.stringify({ version: '1.2.0', dossier: { name: 'Gros' }, elements: Array.from({ length: N }, (_, i) => ({ id: `e${i}`, label: `Élément ${i}`, position: { x: (i % 125) * 200, y: Math.floor(i / 125) * 150 }, visual: { color: ['#93c5fd', '#fca5a5', '#86efac', '#fde047'][i % 4], shape: 'circle' } })), links: Array.from({ length: 15000 }, (_, i) => ({ id: `l${i}`, fromId: `e${i % N}`, toId: `e${i < N ? Math.floor(i / 6) : (i * 7919) % N}`, visual: { color: '#9ca3af' } })) })) }) : readFileSync(zipPath);
await p.goto(url); await p.evaluate(async (z) => { zn3d.renderer.setAnimationLoop(null); await zn3d.open(Uint8Array.from(atob(z), (c) => c.charCodeAt(0)).buffer); window.T0 = performance.now(); }, Buffer.from(buf).toString('base64'));
await p.waitForFunction(() => zn3d.view.space, null, { timeout: 45000, polling: 100 }); console.log(big ? '10 000 éléments :' : 'Fictiville :', await p.evaluate(() => Math.round(performance.now() - T0)), 'ms');
const run = (ms) => p.evaluate((ms) => { window.T ??= performance.now(); for (let i = 0; i < ms / 100; i++) zn3d.frame((T += 100)); }, ms);
const shot = async (n) => { await run(1500); await p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg' }); };
await shot('1'); if (!big) { await p.evaluate(() => zn3d.view.rotate(1.2, 0)); await shot('2'); await p.evaluate(() => zn3d.select({ kind: 'node', i: 3 })); await shot('3'); await p.evaluate(() => zn3d.select(null)); await p.click('#theme'); await p.selectOption('#options select', 'degree'); await shot('4'); }
await b.close();
