// Fond OpenFreeMap : vraies tuiles en ligne, éléments inventés. DARK=1 thème sombre, PANNE=1 service en panne
import { chromium } from 'playwright-core'; import { mkdirSync } from 'node:fs'; import { zipSync, strToU8 } from 'fflate';
const [, , url, out] = process.argv, { DARK, PANNE, VR } = process.env; mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] }), c = await b.newContext({ viewport: process.env.TEL ? { width: 390, height: 800 } : { width: 1200, height: 700 }, hasTouch: !!process.env.TEL, isMobile: !!process.env.TEL, colorScheme: DARK ? 'dark' : 'light' }), p = await c.newPage();
let bad = 0, asked = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'ok' : 'RATÉ', n, x); };
p.on('pageerror', (e) => { bad++; console.log('PAGEERR', e.stack.slice(0, 400)); }); p.on('console', (m) => /error|warn/.test(m.type()) && !/GPU stall|Automatic fallback/.test(m.text()) && console.log(m.type(), m.text().slice(0, 300)));
c.on('request', (r) => { if (/openfreemap/.test(r.url())) asked++; }); if (PANNE) await c.route(/openfreemap/, (r) => r.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' } }));
if (VR) { await p.addInitScript({ path: 'node_modules/iwer/build/iwer.min.js' }); await p.addInitScript(() => { window.dev = new IWER.XRDevice(IWER.metaQuest3); dev.installRuntime({ forceInstall: true }); dev.stereoEnabled = true; dev.position.set(0, 0, 0); }); }
await p.goto(url); await p.waitForFunction(() => window.zn3d);
const el = [[45.7626, 4.8225, 'Basilique'], [45.76, 4.827, 'Vieux Lyon'], [48.8577, 2.342, 'Paris'], [43.3, 5.37, 'Marseille']].map(([lat, lng, id], i) => ({ id, label: id, geo: { type: 'point', lat, lng }, position: { x: i * 100, y: 0 }, visual: { color: '#fca5a5' }, events: [{ id: id + 'e', label: 'vu', date: `2024-03-0${i + 1}T10:00:00Z` }] }));
await p.evaluate((z) => zn3d.open(Uint8Array.from(atob(z), (c) => c.charCodeAt(0)).buffer), Buffer.from(zipSync({ 'dossier.json': strToU8(JSON.stringify({ elements: el, links: [{ id: 'l', fromId: 'Basilique', toId: 'Paris' }] })) })).toString('base64'));
await p.keyboard.press('2'); await p.waitForTimeout(1200); ok('rien de demandé avant le choix', asked === 0); const pick = (v) => p.evaluate((v) => { const V = zn3d.view; const s = document.querySelector('#options select'); if (s && [...s.options].some((o) => o.value === v)) { s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); } else { V.tiles = v; V.refreshBasemap(); } }, v); await pick('ofm');
const map = () => p.evaluate(() => { const B = zn3d.view.basemap, k = [...B.cache.entries()]; return { drawn: k.filter(([, t]) => t).length, kinds: [...new Set(k.map(([k]) => k.split('/')[0]))].join(' '), quads: B.tiles.children.length, busy: B.sent + B.line.length }; });
const done = async () => { await p.waitForTimeout(700); await p.waitForFunction(() => !zn3d.view.basemap.sent, null, { timeout: 60000 }); await p.waitForTimeout(500); return map(); }, shot = (n) => p.screenshot({ path: `${out}/${DARK ? 'n' : 'c'}${VR ? 'v' : ''}${process.env.TEL ? 't' : ''}-${n}.jpg`, type: 'jpeg' });
let m = await done();
if (PANNE) { ok('panne annoncée, carte hors ligne gardée', m.drawn === 0 && m.quads === 0 && /pas pu être chargé/.test(await p.textContent('body')), JSON.stringify(m)); await b.close(); process.exit(bad ? 1 : 0); }
ok('plan dessiné', m.drawn > 4 && m.quads > 4 && m.kinds.includes(DARK ? 'ofm-nuit' : 'ofm'), JSON.stringify(m)); ok('mentions', /OpenFreeMap.*OpenMapTiles.*OpenStreetMap/.test(await p.evaluate(() => zn3d.view.basemap.credit))); await shot('1-pays');
const go = (lat, lng, half) => p.evaluate(([lat, lng, half]) => { const s = Math.sin(lat * Math.PI / 180); zn3d.view.showRegion({ cx: (lng + 180) / 360, cy: 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI), half }); }, [lat, lng, half]);
for (const [n, h] of [['2-ville', 1e-4], ['3-rue', 6e-6]]) { await go(45.76, 4.827, h); m = await done(); ok(n, m.quads > 4 && !m.busy, JSON.stringify(m)); await shot(n); }
if (VR) { await p.addStyleTag({ content: 'body.vr>div:not([id]){display:block!important}' }); await p.click('[aria-label*="VR"]'); await p.click('text=Entrer en VR'); await p.waitForTimeout(4000); ok('en VR', await p.evaluate(() => zn3d.view.vr)); m = await done(); ok('plan en VR', m.quads > 0, JSON.stringify(m)); await shot('4-vr'); }
else {
  if (!process.env.TEL) { await p.click('#flat'); m = await done(); ok('vue 2D', m.quads > 2, JSON.stringify(m)); await shot('4-2d'); await p.click('#flat'); }
  await p.keyboard.press('4'); m = await done(); ok('carte + temps', m.quads > 2, JSON.stringify(m)); await shot('5-temps');
  await p.evaluate(() => document.querySelector('#theme')?.click()); m = await done(); ok('le plan suit le thème', m.kinds.includes('ofm-nuit') && /ofm( |$|-muet)/.test(m.kinds), m.kinds); await shot('6-theme');
}
await pick('none'); await p.waitForTimeout(500); ok('retour hors ligne', (await map()).quads === 0); await b.close(); process.exit(bad ? 1 : 0);
