// Les dispositions, en volume et à plat, sur le dossier d'essai
import { chromium } from 'playwright-core'; import { readFileSync } from 'node:fs';
const [, , url, zipPath, out] = process.argv, zip = readFileSync(zipPath).toString('base64');
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1200, height: 700 } }); p.on('pageerror', (e) => console.log('PAGEERR', e.stack.slice(0, 500)));
await p.goto(url); await p.evaluate((z) => zn3d.open(Uint8Array.from(atob(z), (c) => c.charCodeAt(0)).buffer), zip); await p.waitForTimeout(1500); let n = 0;
const sel = '#options select[aria-label="Disposition"]', inside = () => p.evaluate(() => { const v = zn3d.view; let bad = 0; for (let i = 0; i < zn3d.model.nodes.length; i++) { const q = v.root.localToWorld(v.pointOf({ kind: 'node', i })).project(zn3d.camera); if (Math.abs(q.x) > 0.98 || Math.abs(q.y) > 0.98) bad++; } return bad; });
for (const flat of [false, true]) {
  if (flat) { await p.click('#flat'); await p.waitForTimeout(1200); }
  console.log(flat ? '2D' : '3D', JSON.stringify(await p.$$eval(`${sel} option`, (o) => o.map((x) => x.textContent))));
  for (const k of ['space', 'clusters', 'tree', 'circle', 'none']) { await p.selectOption(sel, k); await p.waitForTimeout(1900); await p.screenshot({ path: `${out}/${++n}.jpg`, type: 'jpeg' }); console.log(flat ? '2D' : '3D', k, 'hors écran', await inside(), 'réglage', await p.inputValue(sel)); }
}
await p.click('#flat'); await p.waitForTimeout(1200); console.log('retour 3D', await p.inputValue(sel)); await b.close();
