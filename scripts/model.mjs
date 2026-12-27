/** Télécharge le modèle de suivi des mains de MediaPipe s'il manque, et vérifie son empreinte. */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
const url = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const path = 'assets/hand_landmarker.task', want = 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1';
const good = (b) => createHash('sha256').update(b).digest('hex') === want;
if (!existsSync(path) || !good(readFileSync(path))) {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url} : HTTP ${r.status}`);
  const b = Buffer.from(await r.arrayBuffer()); if (!good(b)) throw new Error('hand_landmarker.task : empreinte inattendue, fichier refusé.');
  writeFileSync(path, b); console.log(`${path} téléchargé`);
}
