import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
const url = process.argv[2], zip = readFileSync(process.argv[3]).toString('base64'), out = process.argv[4];
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1280, height: 760 } });
p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text()) && console.log(m.type(), m.text().slice(0, 300)));
p.on('pageerror', (e) => console.log('PAGEERR', e.stack.slice(0, 600)));
p.on('request', (r) => { if (!/^(file|data|blob)|localhost/.test(r.url())) console.log('RESEAU', r.url()); });
await p.goto(url);
await p.screenshot({ path: `${out}/0-start.jpg`, type: 'jpeg' });
await p.evaluate(async (z) => { zn3d.renderer.setAnimationLoop(null); await zn3d.open(Uint8Array.from(atob(z), (c) => c.charCodeAt(0)).buffer); }, zip);
await p.waitForTimeout(500);
const step = () => p.evaluate(() => { window.T ??= performance.now(); for (let i = 0; i < 24; i++) zn3d.frame((window.T += 100)); });
const shot = async (n) => { await step(); await p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg' }); };
await shot('1-graph');
await p.evaluate(() => zn3d.select({ kind: 'node', i: zn3d.model.nodes.findIndex((n) => /SOREL/.test(n.label)) })); await shot('2-select');
for (const [k, t] of [['3-map', 'map'], ['4-time', 'time'], ['5-cube', 'cube'], ['6-list', 'list']]) { await p.evaluate((t) => { zn3d.select(null); zn3d.setTab(t); }, t); await shot(k); }
await b.close();
