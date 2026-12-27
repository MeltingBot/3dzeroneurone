import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import { webcrypto as C } from 'node:crypto';
import { zipSync, strToU8 } from 'fflate';
const [, , url] = process.argv;
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1280, height: 760 } }); p.on('pageerror', (e) => console.log('PAGEERR', e.stack.slice(0, 500)));
await p.goto(url); await p.evaluate(() => { zn3d.renderer.setAnimationLoop(null); zn3d.renderer.render = () => {}; }); const open = (buf) => p.evaluate((z) => zn3d.open(Uint8Array.from(atob(z), (c) => c.charCodeAt(0)).buffer), Buffer.from(buf).toString('base64'));
// 10 000 éléments
const N = 10000, tags = ['A', 'B', 'C', 'D'], el = Array.from({ length: N }, (_, i) => ({ id: `e${i}`, label: `Élément ${i}`, tags: [tags[i % 4]], position: { x: (i % 125) * 200, y: Math.floor(i / 125) * 150 }, visual: { color: ['#93c5fd', '#fca5a5', '#86efac', '#fde047'][i % 4], shape: ['circle', 'square', 'diamond', 'hexagon'][i % 4], size: 'medium' }, events: i % 2 ? [{ date: new Date(1.7e12 + i * 1e7).toISOString(), label: 'x', geo: { type: 'point', lat: 43 + (i % 97) / 20, lng: (i % 89) / 15 } }] : [] })), li = Array.from({ length: 15000 }, (_, i) => ({ id: `l${i}`, fromId: `e${i % N}`, toId: `e${(i * 7919 + 13) % N}`, direction: 'forward', visual: { color: '#9ca3af', style: 'solid' } }));
await open(zipSync({ 'dossier.json': strToU8(JSON.stringify({ version: '1.2.0', timeZone: 'Europe/Paris', dossier: { name: 'Gros' }, elements: el, links: li })) }));
for (const m of ['graph', 'time', 'cube', 'list']) console.log(m, await p.evaluate((m) => {
  zn3d.renderer.setAnimationLoop(null); const t0 = performance.now(); zn3d.setTab(m); const t1 = performance.now(); window.T ??= t1; const r = zn3d.renderer.render; zn3d.renderer.render = () => {}; let a = performance.now(); zn3d.frame((T += 50)); zn3d.frame((T += 50)); const mv = (performance.now() - a) / 2; for (let i = 0; i < 14; i++) zn3d.frame((T += 100)); a = performance.now(); for (let i = 0; i < 10; i++) zn3d.frame((T += 16)); const still = (performance.now() - a) / 10;
  return `bascule ${(t1 - t0) | 0} ms, image en mouvement ${mv.toFixed(1)} ms, au repos ${still.toFixed(1)} ms (CPU, hors dessin)`;
}, m));
await b.close();
