// Mains simulées : pince pour choisir, poing pour déplacer, cadre en L pour zoomer ou tourner, balayage pour changer de vue
import { chromium } from 'playwright-core'; import { readFileSync } from 'node:fs';
const [, , url, zipPath, out] = process.argv, zip = readFileSync(zipPath).toString('base64');
const src = readFileSync('src/handview.ts', 'utf8'), body = src.slice(src.indexOf('export function sample('), src.indexOf('export type Gesture')).replace('export function sample(kind: Sample): Pt[]', 'function sample(kind)').replace('(l: number[][])', '(l)');
const sample = new Function(`${body}; return sample;`)(), SAMPLE = { open: sample('open'), pinch: sample('pinch') };
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=/tmp/hand.mjpeg'] });
const p = await b.newPage({ viewport: { width: 1280, height: 760 } }); p.on('pageerror', (e) => console.log('PAGEERR', e.stack.slice(0, 300)));
await p.goto(url); await p.evaluate((z) => zn3d.open(Uint8Array.from(atob(z), (c) => c.charCodeAt(0)).buffer), zip);
await p.click('#hands'); await p.waitForFunction(() => zn3d.hands?.frames > 2, null, { timeout: 40000 });
// D'abord la vraie chaîne : une main qui se ferme en 0,4 s, avec la dérive de la paume et du tremblement
await p.evaluate(() => { zn3d.hands.read = () => null; zn3d.select(null); }); await p.waitForTimeout(500);
await p.evaluate(({ O, P }) => {
  const R = zn3d.hands.reader, v = zn3d.view, w = v.root.localToWorld(v.pointOf({ kind: 'node', i: 3 })).project(zn3d.camera), tx = (w.x + 1) / 2, ty = (1 - w.y) / 2; window.K = 0; window.LOG = [];
  const z = (u, a, b) => a + u * (b - a), t0 = performance.now();
  zn3d.hands.read = (now) => { const s = (now - t0) / 1000, k = Math.max(0, Math.min(1, (s - 1.2) / 0.4)); const kx = z(tx, 0.18, 0.82) + 0.05 * k, ky = z(ty, 0.22, 0.78) + 0.05 * k, n = () => (Math.random() - 0.5) * 0.004;
    const q = O.map((o, i) => ({ x: o.x + (P[i].x - o.x) * k, y: o.y + (P[i].y - o.y) * k })), pts = q.map((c) => ({ x: kx + ((c.x - q[5].x) / 48) * 0.2 / 1.33 + n(), y: ky + ((c.y - q[5].y) / 48) * 0.2 + n() }));
    const r = R.read([{ pts }], now, 1.33); LOG.push([+s.toFixed(2), r.hands[0].pose]); return r; };
}, { O: SAMPLE.open, P: SAMPLE.pinch });
await p.waitForTimeout(1000); console.log('visée', await p.evaluate(() => document.querySelector('.cur').dataset.say)); await p.waitForTimeout(1900);
console.log('pince complète :', await p.evaluate(() => JSON.stringify({ sel: zn3d.view.selected, dit: document.querySelector('.cur').dataset.say })));
await p.evaluate(() => { window.H = []; window.S = 0; const was = {}; zn3d.hands.read = () => { const s = window.S; window.S = 0; return { swipe: s, hands: window.H.map(([id, x, y, pose]) => { const w = was[id]; was[id] = pose; const X = x / innerWidth, Y = y / innerHeight, held = pose !== 'open'; return { id, x: X, y: Y, ax: X, ay: Y, pose, held, began: held && w !== pose, palm: 0.2, outside: false, pts: Array.from({ length: 21 }, (_, i) => ({ x: X * 1.33 + (i % 4) * 0.02, y: Y + 0.07 - i * 0.008 })) }; }) }; }; });
const set = (...h) => p.evaluate((h) => { window.H = h; }, h), wait = (ms) => p.waitForTimeout(ms);
const st = () => p.evaluate(() => { const v = zn3d.view, r = v.root.position; return JSON.stringify({ sel: v.selected?.i ?? null, lacet: +v.yaw.toFixed(2), incl: +v.pitch.toFixed(2), pos: [+r.x.toFixed(2), +r.y.toFixed(2)], ech: +v.root.scale.x.toFixed(2), cx: +v.region.cx.toFixed(6), half: +v.region.half.toFixed(7), mode: v.mode, dit: [...document.querySelectorAll('.cur')].map((c) => c.dataset.say) }); });
const at = (i) => p.evaluate((i) => { const v = zn3d.view.root.localToWorld(zn3d.view.pointOf({ kind: 'node', i })).project(zn3d.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }, i);
await p.evaluate(() => zn3d.select(null)); await wait(300); const n = await at(3);
await set(['R', ...n, 'open']); await wait(1500); console.log('main ouverte sur un objet : rien', await st());
await set(['R', ...n, 'pinch']); await wait(200); console.log('pince', await st()); await set(['R', n[0] + 150, n[1], 'pinch']); await wait(150); console.log('pince déplacée : rien ne bouge', await st());
await set(['R', 480, 690, 'open']); await wait(100); await set(['R', 480, 690, 'fist']); await wait(100); for (let i = 1; i <= 8; i++) { await set(['R', 480 + i * 20, 690 - i * 8, 'fist']); await wait(40); } console.log('poing', await st());
const both = async (f, k = 10) => { for (let i = 0; i <= k; i++) { const [a, b] = f(i); await set(['A', ...a, 'frame'], ['B', ...b, 'frame']); await wait(50); } };
await both((i) => [[520 - i * 14, 420], [680 + i * 14, 420]]); await p.screenshot({ path: `${out}/1.jpg`, type: 'jpeg' }); console.log('cadre écarté', await st()); await set(); await wait(150);
await both((i) => [[420 + i * 20, 420 - i * 4], [660 + i * 20, 420 - i * 4]]); console.log('cadre déplacé', await st()); await set(); await wait(150); const wheel = (i) => { const w = -i * 0.07, c = Math.cos(w) * 150, s = Math.sin(w) * 150; return [[540 - c, 420 + s], [540 + c, 420 - s]]; }; await both(wheel); console.log('volant vers la droite', await st()); await both((i) => { const [[x, y], [X, Y]] = wheel(10); return [[x - i * 12, y], [X + i * 12, Y]]; }); console.log('puis écarté sans pause', await st()); await set(['A', 400, 400, 'frame']); await wait(150); console.log('une seule main en L : ignorée', await st()); await set(); await wait(100);
await p.evaluate(() => { window.S = -1; }); await wait(1500); console.log('balayage', await st(), await p.textContent('#toast'));
await set(['R', 620, 640, 'open']); await wait(80); for (let i = 0; i <= 8; i++) { await set(['R', 620 - i * 25, 640, 'fist']); await wait(40); } await p.screenshot({ path: `${out}/2.jpg`, type: 'jpeg' }); console.log('poing sur la carte', await st()); await set(); await wait(100);
await both((i) => [[500 - i * 10, 420], [660 + i * 10, 420]]); await wait(700); console.log('cadre sur la carte', await st()); await set(); await wait(100);
const m = await p.locator('#modes button').nth(2).boundingBox(); await set(['R', m.x + 20, m.y + 12, 'open']); await wait(80); await set(['R', m.x + 20, m.y + 12, 'pinch']); await wait(1300); console.log('bouton Timeline pincé', await st());
await set(); await wait(200); await p.evaluate(() => { zn3d.setTab('graph'); zn3d.select(null); zn3d.view.overview(); }); await wait(1200); await p.click('#solo'); await wait(100);
const lone = async (dx, dy) => { await set(['Z', 500, 400, 'open']); await wait(120); for (let i = 0; i <= 14; i++) { await set(['Z', 500 + dx * i, 400 + dy * i, 'frame']); await wait(45); } const r = await st(); await set(['Z', 500 + dx * 14, 400 + dy * 14, 'open']); await wait(100); return r; };
console.log('1 main, départ', await st()); console.log('1 main, monter', await lone(1, -12)); console.log('1 main, descendre', await lone(1, 12)); console.log('1 main, côté', await lone(12, 1)); await p.screenshot({ path: `${out}/solo.jpg`, type: 'jpeg' }); await p.click('#solo'); console.log('2 mains : un L seul sans effet', await lone(12, 0) === await lone(12, 0));
await b.close();
