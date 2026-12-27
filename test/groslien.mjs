// Dossier et Datalake, sur téléphone puis relié au PC : les deux doivent montrer les mêmes éléments
import { chromium } from 'playwright-core'; import { readFileSync } from 'node:fs';
const [, , url, zipPath, out] = process.argv, zip = readFileSync(zipPath).toString('base64');
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-features=WebRtcHideLocalIpsWithMdns', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const page = async (name, viewport, more = {}) => {
  const p = await (await b.newContext({ viewport, ...more })).newPage();
  p.on('pageerror', (e) => console.log(name, 'PAGEERR', e.stack.slice(0, 500))); p.on('console', (m) => m.type() === 'error' && console.log(name, m.text().slice(0, 200)));
  await p.addInitScript(() => {
    const c = document.createElement('canvas'); c.width = 640; c.height = 480; const g = c.getContext('2d'); let img = null;
    window.show = (u) => { const i = new Image(); i.onload = () => { img = i; }; i.src = u; };
    // Le code est vu un peu de travers, sur fond gris
    setInterval(() => { g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#777'; g.fillRect(0, 0, 640, 480); if (img) { g.translate(320, 240); g.rotate(0.12); g.imageSmoothingEnabled = true; g.drawImage(img, -170, -170, 340, 340); } }, 60);
    navigator.mediaDevices.getUserMedia = async () => c.captureStream(15);
  });
  return p;
};
const pc = await page('PC', { width: 1200, height: 700 }), tel = await page('TEL', { width: 390, height: 780 }, { hasTouch: true, isMobile: true });
await pc.goto(url); await tel.goto(url);
for (const p of [pc, tel]) await p.evaluate(() => { const r = zn3d.renderer; window.real = r.render.bind(r); r.render = () => {}; });
let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'ok' : 'RATÉ', n, x); }, size = (p) => p.evaluate(() => zn3d.model?.nodes.length), wait = (p, f) => p.waitForFunction(f, null, { timeout: 60000 });
const shot = async (p, n) => { await p.evaluate(() => { zn3d.renderer.render = real; }); await p.waitForTimeout(900); await p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg' }); await p.evaluate(() => { zn3d.renderer.render = () => {}; }); };
await pc.evaluate((z) => zn3d.open(Uint8Array.from(atob(z), (c) => c.charCodeAt(0)).buffer), zip); await wait(pc, () => zn3d.model);
const alone = await pc.evaluate(() => !!zn3d.model.lake); if (!alone) { await pc.click('button[aria-label^="Ouvrir le Datalake"]'); await wait(pc, () => zn3d.model.lake); } console.log('PC', await size(pc));
const t0 = Date.now();
await pc.click('#link'); await pc.screenshot({ path: `${out}/0.jpg`, type: 'jpeg' }); await pc.click('#aspc'); await pc.waitForSelector('#qr:not([hidden])'); await pc.waitForTimeout(300); await pc.screenshot({ path: `${out}/1.jpg`, type: 'jpeg' });
console.log('code du PC :', (await pc.inputValue('#mycode')).length, 'caractères');
await tel.tap('#link0'); await tel.evaluate((u) => show(u), await pc.evaluate(() => document.getElementById('qr').toDataURL()));
await tel.waitForSelector('#qr:not([hidden])'); await tel.screenshot({ path: `${out}/2.jpg`, type: 'jpeg' }); await tel.waitForTimeout(Number(process.env.WAIT ?? 1000));
await pc.evaluate((u) => show(u), await tel.evaluate(() => document.getElementById('qr').toDataURL()));
await wait(pc, () => zn3d.link.synced); await wait(tel, () => zn3d.link.synced); console.log('reliés en', Date.now() - t0, 'ms'); await pc.waitForTimeout(1500);
const same = async (w) => ok(w, (await size(pc)) === (await size(tel)), `${await size(pc)} ${await size(tel)}`); await same('mêmes éléments'); ok('limite du téléphone', (await size(tel)) <= 20040);
await wait(tel, () => zn3d.view.space); await wait(pc, () => zn3d.view.space); await tel.waitForTimeout(2500); await shot(tel, 'tel'); await shot(pc, 'pc');
await tel.evaluate(() => zn3d.select({ kind: 'node', i: 12 })); await tel.waitForTimeout(1200); ok('choix suivi', (await pc.evaluate(() => zn3d.view.selected?.i)) === 12); await shot(tel, 'tel-choix'); await tel.evaluate(() => zn3d.select(null));
if (!alone) { await tel.evaluate(() => [...document.querySelectorAll('button')].find((b) => /Fermer le Datalake/.test(b.getAttribute('aria-label') ?? b.textContent)).click()); await tel.waitForTimeout(2500); await same('Datalake fermé depuis le téléphone'); ok('dossier seul', (await size(pc)) === 40); await pc.click('button[aria-label^="Ouvrir le Datalake"]'); await wait(tel, () => zn3d.model.lake); await tel.waitForTimeout(1500); await same('rouvert depuis le PC'); }
await tel.evaluate(() => zn3d.setTab('map')); await tel.waitForTimeout(2500); ok('vue suivie', (await pc.evaluate(() => zn3d.view.mode)) === 'map'); await shot(tel, 'tel-carte');
console.log(bad ? `${bad} RATÉ` : 'tout passe'); await b.close(); process.exit(bad ? 1 : 0);
