/** Ajoute le suivi des mains aux deux versions : dossier hands/ pour l'une, base64 compressé pour l'autre. */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
const files = {
  'vision_wasm_internal.js': 'node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js',
  'vision_wasm_internal.wasm': 'node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm',
  'hand_landmarker.task': 'assets/hand_landmarker.task',
};
mkdirSync('dist/web/hands', { recursive: true });
let tags = '';
for (const [name, path] of Object.entries(files)) {
  copyFileSync(path, `dist/web/hands/${name}`);
  tags += `<script type="text/plain" id="asset-${name}">${gzipSync(readFileSync(path), { level: 9 }).toString('base64')}</script>\n`;
}
// Ouverte par double-clic, la page n'a pas de fichiers voisins : ni manifeste ni icônes à part
const html = readFileSync('dist/single/index.html', 'utf8').replace(/<link rel="(manifest|apple-touch-icon)"[^>]*>\n?/g, ''), at = html.lastIndexOf('</body>');
writeFileSync('dist/zn3d.html', html.slice(0, at) + tags + html.slice(at));
