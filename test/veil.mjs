// Mode discret : aucun texte du dossier ne doit rester à l'écran, ni dans la fiche VR
import { chromium } from 'playwright-core'; import { readFileSync } from 'node:fs';
const [, , url, zip, out] = process.argv; const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1200, height: 700 } }); p.on('pageerror', (e) => console.log('PAGEERR', e.stack.slice(0, 300)));
await p.addInitScript({ path: 'node_modules/iwer/build/iwer.min.js' }); await p.addInitScript(() => { window.dev = new IWER.XRDevice(IWER.metaQuest3); dev.installRuntime({ forceInstall: true }); dev.stereoEnabled = true; dev.position.set(0, 0, 0); });
const load = async () => { await p.goto(url); await p.addStyleTag({ content: 'body.vr>div:not([id]){display:block!important}' }); await p.evaluate((z) => zn3d.open(Uint8Array.from(atob(z), (c) => c.charCodeAt(0)).buffer), readFileSync(zip).toString('base64')); await p.waitForTimeout(1500); };
await load(); await p.keyboard.press('m'); await p.waitForTimeout(500);
/** Textes du dossier encore visibles : noms, tags, faits, propriétés, notes */
const leaks = () => p.evaluate(() => {
  const m = zn3d.model, words = new Set(); const add = (s) => { const t = String(s ?? '').trim(); if (t.length > 3 && !/^\d+$/.test(t)) words.add(t.slice(0, 40)); };
  for (const n of m.nodes) { add(n.label); n.tags.forEach(add); add(n.raw.notes); add(n.raw.source); (n.raw.properties ?? []).forEach((q) => { add(q.value); }); } for (const l of m.links) add(l.label); for (const o of m.occs) add(o.label); add(m.name);
  const seen = [...document.querySelectorAll('body *')].filter((e) => e.checkVisibility() && e.id !== 'pw').flatMap((e) => [...e.childNodes].filter((c) => c.nodeType === 3).map((c) => c.textContent).concat(e.title ?? '', e.alt ?? '')).join(' | ');
  const cards = zn3d.vr ? JSON.stringify(zn3d.vr.host.rows()) + JSON.stringify(m.nodes.map((n) => zn3d.vr.host.card({ kind: 'node', i: n.i }))) + JSON.stringify(m.links.map((l) => zn3d.vr.host.card({ kind: 'link', i: l.i }))) + JSON.stringify(m.occs.map((o) => zn3d.vr.host.card({ kind: 'occ', i: o.i }))) : '';
  return { fuites: [...words].filter((w) => seen.includes(w) || cards.includes(w)), noms3d: zn3d.view.pool.filter((o) => o.s.sprite.visible).length };
});
const shot = (n) => p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg' });
await shot(1); console.log('graphe', await leaks()); const photo = await p.evaluate(() => [...zn3d.view.images.keys()][0]);
await p.evaluate((i) => zn3d.select({ kind: 'node', i }), photo); await p.waitForTimeout(400); await shot(2); console.log('fiche', await leaks());
await p.evaluate(() => zn3d.select({ kind: 'link', i: 0 })); console.log('lien', await leaks()); await p.evaluate(() => zn3d.select({ kind: 'occ', i: 0 })); console.log('fait', await leaks());
for (const k of ['2', '3', '4', '5']) { await p.keyboard.press(k); await p.waitForTimeout(1300); console.log('mode', k, await leaks()); if (k === '5') await shot(3); }
const gris = await p.evaluate((i) => { const c = zn3d.view.photo(i), d = c.getContext('2d').getImageData(c.width * 0.3, c.height * 0.3, c.width * 0.4, c.height * 0.4).data; let s = 0; for (let k = 0; k < d.length; k += 4) s = Math.max(s, Math.abs(d[k] - d[k + 1]), Math.abs(d[k] - d[k + 2])); return s; }, photo); console.log('écart au gris', gris);
await p.keyboard.press('2'); await p.waitForTimeout(1200); if (await p.locator('button[aria-label="Proximités"]').count()) { await p.click('button[aria-label="Proximités"]'); console.log('proximités', await leaks()); }
await p.keyboard.press('1'); await p.waitForTimeout(1000); await p.locator('#options label', { hasText: 'Images' }).locator('select').selectOption('none'); await p.waitForTimeout(400); await shot(4); console.log('images masquées', await p.evaluate(() => [...zn3d.view.images.values()].filter((s) => s.visible).length));
await load(); console.log('gardé après rechargement', await p.getAttribute('#discreet', 'aria-pressed'), await leaks());
await p.click('#vr'); await p.waitForTimeout(300); await p.click('#vrxr'); await p.waitForTimeout(1200); await p.evaluate((i) => zn3d.select({ kind: 'node', i }), photo); await p.waitForTimeout(700); await shot(5); console.log('VR', await leaks());
await p.evaluate(() => zn3d.renderer.xr.getSession().end()); await p.waitForTimeout(500); await p.evaluate(() => zn3d.select(null)); await p.keyboard.press('m'); await p.waitForTimeout(1000); console.log('rétabli', (await leaks()).noms3d > 5, await p.textContent('#name'), await p.evaluate(() => [...zn3d.view.images.values()].filter((s) => s.visible && s.material.map === s.userData.sharp).length)); const names = () => p.evaluate(() => zn3d.view.pool.filter((o) => o.on).map((o) => o.id));
await p.mouse.move(5, 690); await p.keyboard.press('l'); await p.waitForTimeout(900); console.log('à la demande, rien de choisi', await names()); await shot(6); await p.evaluate((i) => zn3d.select({ kind: 'node', i }), photo); await p.waitForTimeout(900); await shot(7);
console.log('choisi', photo, 'noms', await names(), 'étrangers', await p.evaluate((i) => zn3d.view.pool.filter((o) => o.on && o.hit.kind === 'node' && o.hit.i !== i && !zn3d.view.neighbours.has(o.hit.i)).length, photo));
await p.evaluate(() => zn3d.select(null)); await p.keyboard.press('l'); await p.waitForTimeout(700); console.log('tous', (await names()).length); await b.close();
