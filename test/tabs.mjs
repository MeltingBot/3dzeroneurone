// Onglets du dossier : membres, voisins en retrait, reste caché, dans chaque mode
import { chromium } from 'playwright-core'; import { readFileSync } from 'node:fs';
const [, , url, zipPath, out] = process.argv, zip = readFileSync(zipPath).toString('base64');
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1400, height: 800 } }); p.on('pageerror', (e) => console.log('PAGEERR', e.stack.slice(0, 300)));
await p.goto(url); await p.evaluate((z) => zn3d.open(Uint8Array.from(atob(z), (c) => c.charCodeAt(0)).buffer), zip); await p.waitForTimeout(500);
const st = () => p.evaluate(() => { const v = zn3d.view, m = zn3d.model, s = v.scope, L = v.pool.filter((o) => o.on && o.hit?.kind === 'node').map((o) => o.hit.i); return { membres: s && [...s].filter((x) => x === 2).length, voisins: s && [...s].filter((x) => x === 1).length, visibles: m.nodes.filter((n) => v.live.nodeR[n.i] > 0 && v.vis[n.i] > 0).length, intrus: s ? m.nodes.filter((n) => !s[n.i] && v.live.nodeR[n.i] * v.vis[n.i] > 0).length + L.filter((i) => !s[i]).length : 0, liensIntrus: s ? m.links.filter((l) => v.linkShown(l.i) && (!s[l.a] || !s[l.b] || s[l.a] + s[l.b] < 3)).length : 0, faits: v.live.occR.filter((r) => r > 0).length, texte: document.querySelector('#status').textContent }; });
let n = 0; const shot = () => p.screenshot({ path: `${out}/${++n}.jpg`, type: 'jpeg' });
await shot(); console.log('tout', JSON.stringify(await st()));
await p.click('#tabs button:nth-child(2)'); await p.waitForTimeout(1500); await shot(); console.log('onglet 1', JSON.stringify(await st()));
for (const k of ['2', '3', '4']) { await p.keyboard.press(k); await p.waitForTimeout(1600); await shot(); console.log('mode', k, JSON.stringify(await st())); }
await p.keyboard.press('5'); await p.waitForTimeout(300); console.log('matrice, lignes', await p.locator('#list tbody tr').count());
await p.fill('#search', 'valmy'); console.log('recherche dans l\'onglet', await p.locator('#list tbody tr').count()); await p.fill('#search', ''); await p.evaluate(() => document.activeElement.blur());
await p.keyboard.press('1'); await p.click('#tabs button:nth-child(3)', { modifiers: ['Control'] }); await p.waitForTimeout(1500); await shot(); console.log('deux onglets', JSON.stringify(await st()));
await p.click('#tabs button:nth-child(3)'); await p.waitForTimeout(1400); await shot(); console.log('onglet 2', JSON.stringify(await st()));
const away = await p.evaluate(() => [...zn3d.view.scope].indexOf(0)); await p.evaluate((i) => zn3d.select({ kind: 'node', i }), away); await p.waitForTimeout(300); console.log('élément hors onglet choisi : filtre levé', await p.evaluate(() => zn3d.view.scope === null));
await p.click('#discreet'); console.log('discret', await p.locator('#tabs button').allTextContents());
await b.close();
