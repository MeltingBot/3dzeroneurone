// Compte les apparitions brusques, les sauts de position et les changements pendant une rotation puis un zoom
import { chromium } from 'playwright-core'; import { readFileSync } from 'node:fs';
const [, , url, zipPath, out] = process.argv; const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1000, height: 640 } }); p.on('pageerror', (e) => console.log('PAGEERR', e.stack.slice(0, 400)));
await p.goto(url); await p.evaluate((z) => zn3d.open(Uint8Array.from(atob(z), (c) => c.charCodeAt(0)).buffer), readFileSync(zipPath).toString('base64')); await p.waitForFunction(() => zn3d.view.space); await p.waitForTimeout(1500);
console.log(JSON.stringify(await p.evaluate(() => {
  const V = zn3d.view, r = zn3d.renderer; r.setAnimationLoop(null); const real = r.render; r.render = () => { V.scene.updateMatrixWorld(true); }; let T = performance.now() + 100, last = new Map(), pops = 0, jumps = 0, changes = 0, shown = 0, n = 0;
  const snap = () => { const m = new Map(); for (const o of V.pool) if (o.hit && o.s.sprite.visible) { const h = V.root.localToWorld(V.pointOf(o.hit)).project(zn3d.camera), q = o.s.sprite.getWorldPosition(h.clone()).project(zn3d.camera); m.set(o.hit.kind + o.hit.i, { a: o.s.sprite.material.opacity, x: (q.x - h.x) * 500, y: (q.y - h.y) * 320 }); } return m; };
  for (let i = 0; i < 480; i++) {
    if (i < 300) V.rotate(0.012, 0); else V.zoom(i < 390 ? 1.01 : 1 / 1.01); zn3d.frame((T += 16.7)); const now = snap(); n++; shown += now.size;
    if (i > 40) { for (const [k, v] of now) { const o = last.get(k); if (!o) { changes++; if (v.a > 0.25) pops++; } else if (Math.hypot(v.x - o.x, v.y - o.y) > 14) jumps++; } for (const [k, o] of last) if (!now.has(k)) { changes++; if (o.a > 0.25) pops++; } }
    last = now;
  }
  r.render = real; for (let i = 0; i < 10; i++) zn3d.frame((T += 16.7)); return { 'noms affichés en moyenne': +(shown / n).toFixed(1), 'apparitions ou disparitions': changes, 'dont brusques': pops, 'sauts de plus de 14 px': jumps };
})));
if (out) await p.screenshot({ path: `${out}/labels.jpg`, type: 'jpeg' }); await b.close();
