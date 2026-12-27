// Groupes de la carte en VR, casque simulé puis vue double simple, sur un dossier dense
import { chromium } from 'playwright-core'; import { zipSync, strToU8 } from 'fflate'; import { readFileSync } from 'node:fs';
const [, , url, out] = process.argv;
const src = readFileSync('test/map.mjs', 'utf8'), body = src.slice(src.indexOf('const far ='), src.indexOf('await p.goto')), { el, links } = new Function(`${body}; return { el, links };`)();
const zip = Buffer.from(zipSync({ 'dossier.json': strToU8(JSON.stringify({ dossier: { name: 'Port' }, elements: el, links })) })).toString('base64');
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
let n = 0;
for (const kind of ['xr', 'simple']) {
  const p = await b.newPage({ viewport: { width: 900, height: 450 } }); p.on('pageerror', (e) => console.log('PAGEERR', e.stack.slice(0, 200)));
  if (kind === 'xr') { await p.addInitScript({ path: 'node_modules/iwer/build/iwer.min.js' }); await p.addInitScript(() => { window.dev = new IWER.XRDevice(IWER.metaQuest3); dev.installRuntime({ forceInstall: true }); dev.stereoEnabled = true; dev.position.set(0, 0, 0); }); }
  await p.goto(url); await p.addStyleTag({ content: 'body.vr>div:not([id]){display:block!important}' }); await p.evaluate((z) => zn3d.open(Uint8Array.from(atob(z), (c) => c.charCodeAt(0)).buffer), zip);
  const st = () => p.evaluate(() => { const v = zn3d.view, d = [...v.donuts.values()]; return JSON.stringify({ mode: v.mode, regrouper: v.grouping, groupes: v.layout.groups.map((g) => g.ids.length), pastilles: d.map((q) => [+(q.s.scale.x * v.root.scale.x).toFixed(3), q.s.visible, +q.s.material.opacity.toFixed(2)]), half: +v.region.half.toPrecision(3), isoles: v.layout.nodeR.filter((r) => r > 0).length }); });
  await p.evaluate(() => zn3d.setTab('map')); await p.waitForTimeout(1300); console.log(kind, 'PC', await st());
  await p.click('#vr'); await p.waitForTimeout(300); await p.click(kind === 'xr' ? '#vrxr' : '#vrsimple'); await p.waitForTimeout(1500); if (kind === 'xr') await p.evaluate(() => dev.quaternion.set(-0.05, 0, 0, 1)); await p.waitForTimeout(500);
  if (kind === 'simple') await p.evaluate(() => dispatchEvent(Object.assign(new Event('deviceorientation'), { alpha: 0, beta: 0, gamma: -90 })));
  console.log(kind, 'VR', await st()); await p.screenshot({ path: `${out}/${++n}.jpg`, type: 'jpeg' });
  for (let i = 0; i < 2; i++) { await p.evaluate(() => zn3d.view.zoomMap(6)); await p.waitForTimeout(900); } console.log(kind, 'VR approché', await st()); await p.screenshot({ path: `${out}/${++n}.jpg`, type: 'jpeg' });
  await p.evaluate(() => { zn3d.view.overview(); zn3d.setTab('cube'); }); await p.waitForTimeout(1500); console.log(kind, 'VR carte + temps', await st()); await p.screenshot({ path: `${out}/${++n}.jpg`, type: 'jpeg' }); if (kind === 'xr') { await p.evaluate(() => { zn3d.vr.openMenu(); }); await p.evaluate(() => { const z = zn3d.vr.zones.get(zn3d.vr.bar).find((z) => z.key === 'groups'); z.run(); }); await p.waitForTimeout(700); console.log('coupé depuis le menu VR', await st()); await p.evaluate(() => dev.quaternion.set(0, 0.3, 0, 0.954)); await p.waitForTimeout(400); await p.screenshot({ path: `${out}/${++n}.jpg`, type: 'jpeg' }); }
  await p.close();
}
await b.close();
