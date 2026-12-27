import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import { webcrypto as C } from 'node:crypto';
import { zipSync, strToU8 } from 'fflate';
const [, , url, zipPath, out] = process.argv, raw = readFileSync(zipPath);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1280, height: 760 } }); p.on('pageerror', (e) => console.log('PAGEERR', e.stack.slice(0, 500)));
const urls = []; const png = readFileSync('/tmp/tile.png');
await p.route(/tile\.openstreetmap|arcgisonline/, (r) => { urls.push(r.request().url()); r.fulfill({ body: png, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' } }); });
await p.goto(url); const open = (buf) => p.evaluate((z) => zn3d.open(Uint8Array.from(atob(z), (c) => c.charCodeAt(0)).buffer), Buffer.from(buf).toString('base64'));
// Chiffrée, au format .znzip
const salt = C.getRandomValues(new Uint8Array(16)), iv = C.getRandomValues(new Uint8Array(12)), k0 = await C.subtle.importKey('raw', strToU8('secret'), 'PBKDF2', false, ['deriveKey']);
const key = await C.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 200000, hash: 'SHA-256' }, k0, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
await open(Buffer.concat([Buffer.from('ZNEZ'), salt, iv, Buffer.from(await C.subtle.encrypt({ name: 'AES-GCM', iv }, key, raw))]));
await p.fill('#pw', 'faux'); await p.press('#pw', 'Enter'); await p.waitForTimeout(700); console.log('faux mdp :', await p.textContent('#error'));
await p.fill('#pw', 'secret'); await p.press('#pw', 'Enter'); await p.waitForTimeout(900); console.log('bon mdp :', await p.evaluate(() => zn3d.model?.nodes.length));
await p.keyboard.press('2'); await p.waitForTimeout(1500); await p.selectOption('#options select', 'osm'); await p.waitForTimeout(800); console.log('tuiles', urls.length, urls[0]); await p.click('#theme'); await p.waitForTimeout(400); await p.screenshot({ path: `${out}/1.jpg`, type: 'jpeg' });
await p.keyboard.press('4'); await p.waitForTimeout(1500); await p.click('button[aria-label="Proximités"]'); await p.waitForTimeout(200); console.log((await p.textContent('#detail')).slice(0, 420)); await p.click('#detail .item'); await p.waitForTimeout(500); await p.screenshot({ path: `${out}/2.jpg`, type: 'jpeg' });
for (const bad of [Buffer.from('bonjour tout le monde'), Buffer.from(zipSync({ 'x.txt': strToU8('x') }))]) { await open(bad); console.log('refus :', await p.textContent('#error')); }
// Souris : clic sur un élément
await open(raw); await p.waitForTimeout(400); const xy = await p.evaluate(() => { const v = zn3d.view.root.localToWorld(zn3d.view.pointOf({ kind: 'node', i: 16 })).project(zn3d.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; });
await p.mouse.click(...xy); await p.waitForTimeout(200); console.log('clic :', await p.textContent('#detail h2')); await p.mouse.move(640, 420); await p.mouse.wheel(0, -300); await p.mouse.down(); await p.mouse.move(760, 460, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(400); await p.screenshot({ path: `${out}/3.jpg`, type: 'jpeg' });
await b.close();
