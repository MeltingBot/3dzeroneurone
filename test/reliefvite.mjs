// Vitesse du relief en dézoomant : réseau imité (6 demandes à la fois, 300 ms chacune), vraies altitudes gardées sur le disque
import { chromium } from 'playwright-core'; import { existsSync, mkdirSync, readFileSync } from 'node:fs'; import { execFile } from 'node:child_process'; import { promisify } from 'node:util'; import { zipSync, strToU8 } from 'fflate';
const [, , url, dir, out] = process.argv; mkdirSync(dir, { recursive: true }); mkdirSync(out, { recursive: true }); const run = promisify(execFile), b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1000, height: 600 } }); let asked = 0, live = 0; const queue = [], wait = (n) => new Promise((r) => setTimeout(r, n)); p.on('pageerror', (e) => console.log('PAGEERR', e.stack.slice(0, 400)));
await p.route(/elevation-tiles-prod/, async (r) => {
  asked++; if (live >= 6) await new Promise((ok) => queue.push(ok)); live++; const u = r.request().url(), f = `${dir}/${u.split('terrarium/')[1].replaceAll('/', '_')}`;
  if (!existsSync(f)) await run('curl', ['-sf', '-o', f, u]).catch(() => {}); await wait(300); live--; queue.shift()?.(); await r.fulfill({ body: readFileSync(f), contentType: 'image/png', headers: { 'access-control-allow-origin': '*' } }).catch(() => {});
});
await p.goto(url); await p.waitForFunction(() => window.zn3d); const el = [[45.92, 6.87, 'Chamonix'], [45.8, 6.97, 'Courmayeur']].map(([lat, lng, id], i) => ({ id, label: id, geo: { type: 'point', lat, lng }, position: { x: i * 100, y: 0 } }));
await p.evaluate((z) => zn3d.open(Uint8Array.from(atob(z), (c) => c.charCodeAt(0)).buffer), Buffer.from(zipSync({ 'dossier.json': strToU8(JSON.stringify({ elements: el, links: [] })) })).toString('base64')); await p.keyboard.press('2'); await p.waitForTimeout(1500);
await p.evaluate(() => { window.slow = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) slow = Math.max(slow, e.duration); }).observe({ type: 'longtask' }); });
const go = (half) => p.evaluate((half) => { const lat = 45.9, s = Math.sin(lat * Math.PI / 180); zn3d.view.showRegion({ cx: (6.9 + 180) / 360, cy: 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI), half }); }, half);
// Premier relief qui couvre la vue, puis relief complet
const time = async (n, act) => {
  asked = 0; const t = Date.now(); await act(); await p.waitForTimeout(50); const seen = () => { const V = zn3d.view, T = V.basemap.terrain, q = T.patch; return T.on && q && [-1.5, 1.5].every((e) => { const X = (V.region.cx + e * V.region.half) * 2 ** q.z, Y = (V.region.cy + e * V.region.half) * 2 ** q.z; return X >= q.x && X <= q.x + q.w / 256 && (Y >= q.y || q.y === 0) && Y <= q.y + q.h / 256; }); };
  await p.waitForFunction(seen, null, { timeout: 60000, polling: 30 }); const first = Date.now() - t; await p.waitForFunction(() => !zn3d.view.basemap.terrain.busy, null, { timeout: 60000, polling: 30 }); console.log(n, 'visible', first, 'ms, complet', Date.now() - t, 'ms, tuiles', asked, ', plus long blocage', Math.round(await p.evaluate(() => { const s = slow; slow = 0; return s; })), 'ms');
  await p.waitForTimeout(900); await p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg' });
};
await time('1-allumage', () => p.click('button[aria-label="Relief"]')); let i = 2; for (const h of [2e-3, 8e-3, 3e-2, 9e-2]) await time(`${i++}-dezoom`, () => go(h)); await time('6-zoom', () => go(2e-3)); await b.close();
