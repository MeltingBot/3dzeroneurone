// Deux pages reliées : le QR de l'une est montré à la caméra (simulée) de l'autre, casque émulé côté téléphone
import { chromium } from 'playwright-core'; import { readFileSync } from 'node:fs';
const [, , url, zipPath, out] = process.argv, zip = readFileSync(zipPath).toString('base64');
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-features=WebRtcHideLocalIpsWithMdns', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const page = async (name, viewport) => {
  const p = await (await b.newContext({ viewport })).newPage();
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
const pc = await page('PC', { width: 1200, height: 700 }), tel = await page('TEL', { width: 800, height: 400 });
await tel.addInitScript({ path: 'node_modules/iwer/build/iwer.min.js' });
await tel.addInitScript(() => { window.dev = new IWER.XRDevice(IWER.metaQuest3); dev.installRuntime({ forceInstall: true }); dev.stereoEnabled = true; dev.position.set(0, 0, 0); });
await pc.goto(url); await tel.goto(url); await tel.addStyleTag({ content: 'body.vr>div:not([id]){display:block!important}' });
await pc.evaluate((z) => zn3d.open(Uint8Array.from(atob(z), (c) => c.charCodeAt(0)).buffer), zip); await pc.waitForTimeout(700);
const t0 = Date.now();
await pc.click('#link'); await pc.screenshot({ path: `${out}/0.jpg`, type: 'jpeg' }); await pc.click('#aspc'); await pc.waitForSelector('#qr:not([hidden])'); await pc.waitForTimeout(300); await pc.screenshot({ path: `${out}/1.jpg`, type: 'jpeg' });
console.log('code du PC :', (await pc.inputValue('#mycode')).length, 'caractères');
await tel.click('#link0'); await tel.click('#asphone'); await tel.evaluate((u) => show(u), await pc.evaluate(() => document.getElementById('qr').toDataURL()));
await tel.waitForSelector('#qr:not([hidden])'); await tel.screenshot({ path: `${out}/2.jpg`, type: 'jpeg' }); await tel.waitForTimeout(Number(process.env.WAIT ?? 1000));
await pc.evaluate((u) => show(u), await tel.evaluate(() => document.getElementById('qr').toDataURL()));
await pc.waitForFunction(() => zn3d.link.synced); await tel.waitForFunction(() => zn3d.link.synced); console.log('reliés en', Date.now() - t0, 'ms, dossier reçu :', await tel.textContent('#name'));
await pc.waitForTimeout(1500); const same = async () => { const f = () => [...zn3d.view.space]; const a = await pc.evaluate(f), c = await tel.evaluate(f); return Math.max(...a.map((v, i) => Math.abs(v - c[i]))); }; console.log('écart de forme', await same());
await tel.click('#vr'); await tel.waitForTimeout(300); await tel.click('#vrxr'); await tel.waitForTimeout(1500);
await pc.keyboard.press('m'); await pc.waitForTimeout(500); console.log('discret transmis au téléphone', await tel.evaluate(() => [zn3d.view.names, zn3d.view.pics, document.getElementById('name').textContent])); await pc.keyboard.press('m'); await pc.waitForTimeout(300);
const look = (x, y) => tel.evaluate(([yaw, pitch]) => { const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cx = Math.cos(pitch / 2), sx = Math.sin(pitch / 2); dev.quaternion.set(cy * sx, sy * cx, -sy * sx, cy * cx); }, [x, y]);
const diff = async () => { const f = () => { const q = zn3d.camera.getWorldQuaternion(zn3d.camera.quaternion.clone()); return [...q.toArray(), ...zn3d.view.pose]; }; const [a, c] = await Promise.all([pc.evaluate(f), tel.evaluate(f)]); const s = Math.sign(a[0] * c[0] + a[1] * c[1] + a[2] * c[2] + a[3] * c[3]); return Math.max(...a.map((v, i) => Math.abs(v - (i < 4 ? s : 1) * c[i]))).toFixed(4); };
await look(0.25, -0.08); await tel.waitForTimeout(900); console.log('regard tourné, écart PC/téléphone', await diff()); await pc.screenshot({ path: `${out}/3.jpg`, type: 'jpeg' }); await tel.screenshot({ path: `${out}/4.jpg`, type: 'jpeg' });
// Le téléphone choisit un objet en le fixant
const at = await tel.evaluate(() => { const v = zn3d.view.root.localToWorld(zn3d.view.pointOf({ kind: 'node', i: 3 })).sub(zn3d.camera.getWorldPosition(zn3d.camera.position.clone())); return [Math.atan2(-v.x, -v.z), Math.atan2(v.y, Math.hypot(v.x, v.z))]; });
await look(...at); await tel.waitForTimeout(1000); await pc.screenshot({ path: `${out}/5.jpg`, type: 'jpeg' }); await tel.waitForTimeout(1500); console.log('choisi au regard :', JSON.stringify(await tel.evaluate(() => zn3d.view.selected)), 'vu sur le PC :', JSON.stringify(await pc.evaluate(() => zn3d.view.selected))); await pc.screenshot({ path: `${out}/6.jpg`, type: 'jpeg' });
// Le PC change de mode et zoome la carte
await pc.keyboard.press('2'); await pc.waitForTimeout(1500); await pc.mouse.move(600, 380); for (let i = 0; i < 6; i++) { await pc.mouse.wheel(0, -100); await pc.waitForTimeout(40); } await pc.waitForTimeout(500);
const r = () => [zn3d.view.mode, zn3d.view.region.half.toExponential(3)].join(' '); console.log('mode et zoom :', await pc.evaluate(r), '|', await tel.evaluate(r), '| écart', await diff()); await pc.screenshot({ path: `${out}/7.jpg`, type: 'jpeg' });
// Manette branchée sur le PC : c'est le téléphone qui avance et tourne
const pad = (o) => pc.evaluate((o) => { window.gp = { connected: true, mapping: 'standard', axes: o.axes ?? [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: (o.b ?? []).includes(i), value: (o.b ?? []).includes(i) ? 1 : 0 })) }; navigator.getGamepads = () => [gp]; }, o);
const ph = () => tel.evaluate(() => ({ z: +zn3d.view.root.position.z.toFixed(2), cap: +zn3d.heading.toFixed(2), mode: zn3d.view.mode })); console.log('manette PC, avant', JSON.stringify(await ph()));
await pad({ axes: [0, -1, 0, 0] }); await pc.waitForTimeout(800); await pad({ axes: [0, 0, 1, 0] }); await pc.waitForTimeout(400); await pad({ b: [5] }); await pc.waitForTimeout(400); await pad({}); await pc.waitForTimeout(1600); console.log('après', JSON.stringify(await ph()), 'écart', await diff());
await pc.click('button[aria-label="Suivre le téléphone"]'); await pc.waitForTimeout(1300); console.log('vue libre :', JSON.stringify(await pc.evaluate(() => zn3d.link))); const y0 = await pc.evaluate(() => zn3d.view.yaw); await pc.mouse.move(600, 400); await pc.mouse.down(); await pc.mouse.move(700, 400, { steps: 4 }); await pc.mouse.up(); console.log('rotation libre', (await pc.evaluate(() => zn3d.view.yaw) - y0).toFixed(2));
await tel.context().close(); await pc.waitForFunction(() => !zn3d.link.open, null, { timeout: 30000 }); console.log('téléphone fermé, liaison', JSON.stringify(await pc.evaluate(() => zn3d.link))); await b.close();
