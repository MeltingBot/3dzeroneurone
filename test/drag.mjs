// Carte sans bord : le sol suit le pointeur, à toute inclinaison, sur la carte et sur « Carte + temps »
import { chromium } from 'playwright-core'; import { readFileSync } from 'node:fs'; import { zipSync, strToU8 } from 'fflate';
const [, , url, out, only] = process.argv;
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1280, height: 760 } }); p.on('pageerror', (e) => console.log('PAGEERR', e.stack.slice(0, 300))); p.on('console', (m) => m.type() === 'error' && console.log('ERR', m.text().slice(0, 300)));
const png = readFileSync('/tmp/tile.png'); await p.route(/tile\.openstreetmap|arcgisonline/, (r) => r.fulfill({ body: png, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' } }));
const pts = [['Beyrouth', 33.9, 35.5], ['Tbilissi', 41.7, 44.8], ['Beira', -19.8, 34.8], ['Le Pirée', 37.9, 23.6], ['Séville', 37.4, -6], ['Chypre', 35.1, 33.4]];
const el = pts.map(([label, lat, lng], i) => ({ id: `e${i}`, label, position: { x: i * 200, y: 0 }, visual: { color: '#93c5fd', shape: 'circle' }, geo: { type: 'point', lat, lng }, events: [{ id: `v${i}`, label: 'Fait', date: `20${12 + i * 2}-05-01T10:00:00.000Z`, geo: { type: 'point', lat, lng } }] }));
await p.goto(url); await p.evaluate(async (z) => { await zn3d.open(Uint8Array.from(atob(z), (c) => c.charCodeAt(0)).buffer); }, Buffer.from(zipSync({ 'dossier.json': strToU8(JSON.stringify({ dossier: { name: 'Port' }, elements: el, links: [{ id: 'l', fromId: 'e0', toId: 'e4', visual: { color: '#ef4444' } }] })) })).toString('base64'));
const shot = (n) => p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg' });
// Lieu du monde sous un pixel
const under = (x, y) => p.evaluate(([x, y]) => { const V = zn3d.view, f = V.floorAt(zn3d.ray(x, y)), r = V.region; return f && [r.cx + f[0] * r.half, r.cy + f[1] * r.half, r.half]; }, [x, y]);
const settle = async () => { await p.evaluate(() => zn3d.view.stop()); await p.waitForTimeout(250); };
const drag = async (x0, y0, x1, y1, button = 'left', keep = false) => { await p.mouse.move(x0, y0); const a = await under(x0, y0); await p.mouse.down({ button }); await p.mouse.move(x1, y1, { steps: 12 }); await p.waitForTimeout(250); const z = await under(x1, y1); await p.mouse.up({ button }); if (!keep) await settle(); return a && z ? +((Math.hypot(a[0] - z[0], a[1] - z[1]) / a[2])).toFixed(4) : null; };
const st = () => p.evaluate(() => { const v = zn3d.view, r = v.root.position; return { lacet: +v.yaw.toFixed(2), incl: +v.pitch.toFixed(2), pos: r.toArray().map((q) => +q.toFixed(2)), cx: +v.region.cx.toFixed(4), cy: +v.region.cy.toFixed(4), half: +v.region.half.toFixed(4) }; });
let n = 0;
for (const [tab, key] of [['map', '2'], ['cube', '4']].filter(([t]) => !only || t === only)) {
  await p.keyboard.press(key); await p.waitForTimeout(1500); if (tab === 'map' || only) await p.selectOption(tab === 'map' ? '#options select' : '#options label:nth-child(2) select', 'osm'); await p.waitForTimeout(900); await shot(`${++n}`); console.log(tab, JSON.stringify(await st()));
  console.log(' écart du point saisi, vue de départ', await drag(760, 520, 500, 420));
  await drag(640, 600, 840, 560, 'right'); console.log(' clic droit', JSON.stringify(await st())); console.log(' écart, vue tournée', await drag(700, 500, 500, 600)); await shot(`${++n}`);
  await drag(640, 120, 640, 500, 'right'); await drag(640, 700, 640, 100, 'right'); console.log(' rasante', JSON.stringify(await st())); console.log(' écart, vue rasante', await drag(640, 560, 480, 640)); await shot(`${++n}`);
  for (let i = 0; i < 5; i++) await drag(200, 600, 1100, 600); console.log(' très loin', JSON.stringify(await st())); await shot(`${++n}`);
  await p.click('button[aria-label="Réinitialiser la vue"]'); await p.waitForTimeout(1300);
  // Lancer : la carte finit sur son élan. Vitesse fixée, le rendu logiciel est trop lent pour un vrai geste
  await p.evaluate(() => { const v = zn3d.view; v.cost = 0; v.speed = [-0.002, 0]; v.release(); }); const a = await st(); await p.waitForTimeout(1800); const c = await st(); await p.waitForTimeout(300); console.log(' élan', ((c.cx - a.cx) / a.half).toFixed(3), 'puis arrêt', (await st()).cx === c.cx);
  await p.mouse.move(640, 500); for (let i = 0; i < 12; i++) { await p.mouse.wheel(0, 100); await p.waitForTimeout(25); } await p.waitForTimeout(700); await shot(`${++n}`); console.log(' dézoom', JSON.stringify(await st())); await p.keyboard.press('0'); await p.waitForTimeout(1200);
}
await b.close();
