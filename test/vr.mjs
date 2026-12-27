import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
const [, , url, zipPath, out] = process.argv, zip = readFileSync(zipPath).toString('base64');
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 900, height: 450 } });
p.on('console', (m) => m.type() === 'error' && console.log('console', m.text().slice(0, 300))); p.on('pageerror', (e) => console.log('PAGEERR', e.stack.slice(0, 200)));
await p.addInitScript({ path: 'node_modules/iwer/build/iwer.min.js' });
await p.addInitScript(() => { window.dev = new IWER.XRDevice(IWER.metaQuest3); dev.installRuntime({ forceInstall: true }); dev.stereoEnabled = true; dev.position.set(0, 0, 0); });
await p.goto(url); await p.addStyleTag({ content: "body.vr>div:not([id]){display:block!important}" });
await p.evaluate((z) => zn3d.open(Uint8Array.from(atob(z), (c) => c.charCodeAt(0)).buffer), zip);
await p.click('#vr'); await p.waitForTimeout(300); console.log('note:', await p.textContent('#vrnote')); await p.click('#vrxr'); await p.waitForTimeout(1500);
const state = () => p.evaluate(() => ({ vr: !!zn3d.vr, pres: zn3d.renderer.xr.isPresenting, sel: zn3d.view.selected, mode: zn3d.view.mode, key: zn3d.vr?.dwell.key, hov: zn3d.view.hovered }));
console.log(await state()); await p.screenshot({ path: `${out}/1.jpg`, type: 'jpeg' });
/** Tourne la tête vers un point du monde */
const look = (fn) => p.evaluate((src) => {
  const t = new Function('return ' + src)()(), v = t.clone().sub(zn3d.camera.getWorldPosition(t.clone().set(0, 0, 0))), yaw = Math.atan2(-v.x, -v.z), pitch = Math.atan2(v.y, Math.hypot(v.x, v.z));
  const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cx = Math.cos(pitch / 2), sx = Math.sin(pitch / 2); dev.quaternion.set(cy * sx, sy * cx, -sy * sx, cy * cx);
}, fn.toString());
await look(() => zn3d.view.root.localToWorld(zn3d.view.pointOf({ kind: 'node', i: 3 }))); await p.waitForTimeout(900); console.log('à 0,9 s', await state());
await p.screenshot({ path: `${out}/2.jpg`, type: 'jpeg' }); await p.waitForTimeout(1800); console.log('à 2,7 s', await state()); await p.screenshot({ path: `${out}/3.jpg`, type: 'jpeg' });
/** Regarde le bouton `key` du panneau `b`, s'il est affiché */
const press = async (b, key, ms = 2300) => {
  const src = `() => { const B = zn3d.vr[${JSON.stringify(b)}], z = zn3d.vr.zones.get(B).find((z) => z.key === ${JSON.stringify(key)}), m = B.mesh; return m.localToWorld(m.position.clone().set((z.x + z.w / 2 - 0.5) * B.w, (0.5 - z.y - z.h / 2) * B.h, 0)); }`;
  await look({ toString: () => src }); await p.waitForTimeout(ms); };
const ui = () => p.evaluate(() => { const v = zn3d.vr, q = dev.quaternion, pitch = Math.asin(2 * (q.w * q.x - q.y * q.z)) * 57.3; return { menu: v.opened, fiche: !!v.card, sel: zn3d.view.selected, mode: zn3d.view.mode, tete: Math.round(pitch), half: +zn3d.view.region.half.toPrecision(3), groupes: zn3d.view.layout.groups.length }; });
await press('card', 'close', 1700); console.log('fiche fermée', await ui()); await p.waitForTimeout(1800); console.log('rien ne se rouvre', await ui());
await press('pill', 'menu', 1500); console.log('menu', await ui()); await p.waitForTimeout(1800); console.log('rien ne part seul', await ui()); await p.screenshot({ path: `${out}/4.jpg`, type: 'jpeg' });
await press('bar', 'm-map', 2800); console.log('carte', await ui()); await p.waitForTimeout(700); await p.evaluate(() => dev.quaternion.set(-0.05, 0, 0, 1)); await p.waitForTimeout(500); await p.screenshot({ path: `${out}/5.jpg`, type: 'jpeg' });
// Le menu ouvert ne recouvre pas le graphe vu de face
await p.evaluate(() => zn3d.setTab('graph')); await p.waitForTimeout(1300); await press('pill', 'menu', 1500); await p.evaluate(() => dev.quaternion.set(0, 0, 0, 1)); await p.waitForTimeout(500); await p.screenshot({ path: `${out}/8.jpg`, type: 'jpeg' });
console.log('éléments cachés par le menu', await p.evaluate(() => { const v = zn3d.view, B = zn3d.vr.bar.mesh, e = zn3d.camera.getWorldPosition(B.position.clone()), az = (q) => Math.atan2(q.x - e.x, -(q.z - e.z)), edge = az(B.localToWorld(B.position.clone().set(0.46, 0, 0))); return zn3d.model.nodes.filter((n) => az(v.root.localToWorld(v.pointOf({ kind: 'node', i: n.i }))) < edge).length; }));
await p.evaluate(() => zn3d.select({ kind: 'node', i: 3 })); await p.evaluate(() => dev.quaternion.set(0.35, 0, 0, 0.94)); await p.waitForTimeout(700); await p.screenshot({ path: `${out}/9.jpg`, type: 'jpeg' }); await p.waitForTimeout(1500); console.log('vide fixé', await ui());
await p.evaluate(() => zn3d.setTab('map')); await p.evaluate(() => zn3d.vr.closeMenu()); await p.waitForTimeout(1300);
await press('pill', 'menu', 1500); await press('bar', 'near', 3600); console.log('approcher tenu', await ui()); await press('bar', 'near', 100); await p.screenshot({ path: `${out}/7.jpg`, type: 'jpeg' });
await p.evaluate(() => dev.quaternion.set(0.25, 0, 0, 0.97)); await p.waitForTimeout(6800); console.log('menu oublié', await ui());
await p.evaluate(() => zn3d.renderer.xr.getSession().end()); await p.waitForTimeout(500); console.log('sortie', await state()); await p.screenshot({ path: `${out}/6.jpg`, type: 'jpeg' });
await b.close();
