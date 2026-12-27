// Téléphone relié sans VR : ce qu'on touche dessus doit se voir sur le PC, et l'inverse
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
await pc.evaluate((z) => zn3d.open(Uint8Array.from(atob(z), (c) => c.charCodeAt(0)).buffer), zip); await pc.waitForTimeout(700);
const t0 = Date.now();
await pc.click('#link'); await pc.screenshot({ path: `${out}/0.jpg`, type: 'jpeg' }); await pc.click('#aspc'); await pc.waitForSelector('#qr:not([hidden])'); await pc.waitForTimeout(300); await pc.screenshot({ path: `${out}/1.jpg`, type: 'jpeg' });
console.log('code du PC :', (await pc.inputValue('#mycode')).length, 'caractères');
await tel.tap('#link0'); await tel.evaluate((u) => show(u), await pc.evaluate(() => document.getElementById('qr').toDataURL()));
await tel.waitForSelector('#qr:not([hidden])'); await tel.screenshot({ path: `${out}/2.jpg`, type: 'jpeg' }); await tel.waitForTimeout(Number(process.env.WAIT ?? 1000));
await pc.evaluate((u) => show(u), await tel.evaluate(() => document.getElementById('qr').toDataURL()));
await pc.waitForFunction(() => zn3d.link.synced); await tel.waitForFunction(() => zn3d.link.synced); console.log('reliés en', Date.now() - t0, 'ms, dossier reçu :', await tel.textContent('#name'));
await pc.waitForTimeout(1500); const same = async () => { const f = () => [...zn3d.view.space]; const a = await pc.evaluate(f), c = await tel.evaluate(f); return Math.max(...a.map((v, i) => Math.abs(v - c[i]))); }; console.log('écart de forme', await same());

const ok = (name, v, more = '') => console.log(v ? 'ok  ' : 'RATÉ', name, JSON.stringify(more)), both = (f, a) => Promise.all([pc.evaluate(f, a), tel.evaluate(f, a)]), wait = (t) => pc.waitForTimeout(t);
const gap = async () => { const [a, c] = await both(() => zn3d.view.pose); return Math.max(...a.map((v, i) => Math.abs(i === 3 ? Math.atan2(Math.sin(v - c[i]), Math.cos(v - c[i])) : v - c[i]))); };
let n = 2; const shots = async () => { n++; await pc.screenshot({ path: `${out}/${n}a.jpg`, type: 'jpeg' }); await tel.screenshot({ path: `${out}/${n}b.jpg`, type: 'jpeg' }); };
const cdp = await tel.context().newCDPSession(tel); const touch = async (from, to, steps = 8) => { const at = (k) => from.map((f, i) => ({ x: f[0] + (to[i][0] - f[0]) * k, y: f[1] + (to[i][1] - f[1]) * k, id: i })); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) }); for (let i = 1; i <= steps; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i / steps) }); await wait(16); } await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
ok('état affiché', (await both(() => document.getElementById('link').textContent)).every((t) => t === 'Relié')); await shots();
const y0 = (await both(() => zn3d.view.yaw))[0]; await touch([[150, 350]], [[270, 380]]); await wait(700); ok('rotation au doigt suivie', Math.abs((await both(() => zn3d.view.yaw))[0] - y0) > 0.1 && await gap() < 0.01, await gap());
await touch([[170, 380], [220, 380]], [[110, 380], [280, 380]]); await wait(700); ok('zoom à deux doigts suivi', await gap() < 0.01, await gap()); await shots();
await tel.evaluate(() => zn3d.select({ kind: 'node', i: 3 })); await wait(700); ok('sélection et fiche sur le PC', (await pc.textContent('#detail h2')) === (await tel.textContent('#detail h2'))); await shots();
// L'objet choisi reste visible, hors des panneaux, sur les deux écrans
const spot = () => both(() => { const v = zn3d.view.root.localToWorld(zn3d.view.pointOf({ kind: 'node', i: 3 })).project(zn3d.camera), x = ((v.x + 1) / 2) * innerWidth, y = ((1 - v.y) / 2) * innerHeight; return [x, y, document.elementFromPoint(x, y)?.id]; }); console.log('objet choisi', JSON.stringify(await spot()));
const y1 = (await both(() => zn3d.view.yaw))[1]; await pc.mouse.move(500, 400); await pc.mouse.down(); await pc.mouse.move(650, 420, { steps: 10 }); await pc.mouse.up(); await wait(900); ok('rotation à la souris suivie par le téléphone', Math.abs((await both(() => zn3d.view.yaw))[1] - y1) > 0.1 && await gap() < 0.01, await gap());
await pc.keyboard.press('0'); await wait(1500); ok('vue réinitialisée des deux côtés', await gap() < 0.01, await gap());
for (const k of ['clusters', 'tree', 'circle', 'space']) { await tel.evaluate((k) => { const s = document.querySelector('#options select[aria-label="Disposition"]'); s.value = k; s.dispatchEvent(new Event('change')); }, k); await wait(2200); const [a, c] = await both(() => [zn3d.view.shape, ...zn3d.view.layout.node]); ok(`disposition ${k} identique`, a[0] === k && c[0] === k && a.every((v, i) => i === 0 || v === c[i]) && await gap() < 0.01, await gap()); if (k === 'tree') await shots(); }
await tel.evaluate(() => zn3d.select(null)); await tel.tap('#modes button:nth-child(2)'); await wait(1600); const reg = () => both(() => JSON.stringify(zn3d.view.region)); await touch([[200, 420]], [[120, 330]]); await wait(1500); let r = await reg(); ok('carte déplacée au doigt', r[0] === r[1] && await gap() < 0.01, [r[0], await gap()]);
await touch([[150, 450], [250, 450]], [[150, 350], [250, 350]], 12); await touch([[190, 400], [220, 400]], [[120, 400], [290, 400]], 12); await wait(1500); r = await reg(); ok('carte inclinée et zoomée', r[0] === r[1] && await gap() < 0.01 && await pc.evaluate(() => zn3d.view.open), await gap()); await shots();
await pc.mouse.move(600, 400); await pc.mouse.down(); await pc.mouse.move(500, 350, { steps: 8 }); await pc.mouse.up(); await wait(1500); const r2 = await reg(); ok('carte déplacée à la souris', r2[0] === r2[1] && r2[0] !== r[0]);
await tel.tap('#more'); await tel.tap('#flat'); await wait(1200); ok('2D transmise', (await both(() => zn3d.view.flat)).every(Boolean)); await pc.click('#flat'); await wait(1200); ok('retour en 3D depuis le PC', (await both(() => zn3d.view.flat)).every((v) => !v));
await tel.tap('#modes button:nth-child(4)'); await wait(1500); await shots(); await tel.tap('#modes button:nth-child(5)'); await wait(700); ok('matrice', await pc.isVisible('#list')); await tel.tap('#modes button:nth-child(3)'); await wait(1500); ok('timeline', await pc.evaluate(() => zn3d.view.mode === 'time') && await gap() < 0.01, await gap()); await shots();
await tel.setViewportSize({ width: 780, height: 390 }); await wait(700); await shots(); ok('paysage', await gap() < 0.01);
await tel.tap('#link'); await wait(200); await shots(); await tel.tap('#linkcut'); await pc.waitForFunction(() => !zn3d.link.open, null, { timeout: 30000 }); await wait(300); ok('liaison coupée', (await both(() => document.getElementById('link').textContent)).every((t) => t === 'Lier') && (await pc.evaluate(() => zn3d.camera.fov)) === 50); await b.close();
