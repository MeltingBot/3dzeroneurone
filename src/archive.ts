/** Lecture d'une archive ZeroNeurone (.zip ou .znzip chiffrée). Rien n'est écrit nulle part.
 *  Le fichier reste sur le disque : on n'en lit que le sommaire, puis chaque pièce au moment où elle sert. */
export class PasswordNeeded extends Error {}
export class BadArchive extends Error {}

export interface Archive {
  /** null : un Datalake seul, sans dossier */
  json: any;
  has(path: string): boolean;
  file(path: string): Promise<Uint8Array>;
  /** Contenu décompressé au fil de la lecture ; `gzip` : la pièce est elle-même compressée */
  stream(path: string, gzip?: boolean): Promise<ReadableStream<Uint8Array>>;
}
interface Entry { at: number; packed: number; size: number; method: number }

const MAX_JSON = 400 * 1024 * 1024, MAX_ASSET = 40 * 1024 * 1024;

/** Même format que services/encryption/zipEncryption.ts de ZN : "ZNEZ", sel 16, iv 12, AES-256-GCM. */
async function decrypt(buf: ArrayBuffer, password: string): Promise<ArrayBuffer> {
  if (!crypto.subtle) throw new BadArchive('Le déchiffrement demande une page servie en HTTPS.');
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: new Uint8Array(buf, 4, 16), iterations: 200_000, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['decrypt'],
  );
  try {
    return await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(buf, 20, 12) }, key, new Uint8Array(buf, 32));
  } catch {
    throw new PasswordNeeded('Mot de passe incorrect.');
  }
}

const bytes = async (b: Blob, from: number, to: number) => new DataView(await b.slice(from, to).arrayBuffer());
/** Sommaire du ZIP, à la fin du fichier. Connaît le format étendu des archives de plus de 4 Go */
async function contents(zip: Blob): Promise<Map<string, Entry>> {
  const from = Math.max(0, zip.size - 65_557), tail = await bytes(zip, from, zip.size); let e = tail.byteLength - 22; while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new BadArchive('Archive ZIP illisible ou incomplète.');
  let size = tail.getUint32(e + 12, true), start = tail.getUint32(e + 16, true);
  if (start === 0xffffffff || size === 0xffffffff) {
    if (e < 20 || tail.getUint32(e - 20, true) !== 0x07064b50) throw new BadArchive('Archive ZIP illisible.'); const at = Number(tail.getBigUint64(e - 12, true)), wide = await bytes(zip, at, at + 56);
    size = Number(wide.getBigUint64(40, true)); start = Number(wide.getBigUint64(48, true));
  }
  const d = await bytes(zip, start, start + size), out = new Map<string, Entry>(), text = new TextDecoder();
  for (let p = 0; p + 46 <= d.byteLength && d.getUint32(p, true) === 0x02014b50;) {
    const name = d.getUint16(p + 28, true), extra = d.getUint16(p + 30, true), note = d.getUint16(p + 32, true), v: Entry = { method: d.getUint16(p + 10, true), packed: d.getUint32(p + 20, true), size: d.getUint32(p + 24, true), at: d.getUint32(p + 42, true) };
    for (let x = p + 46 + name, end = x + extra; x + 4 <= end;) {
      const id = d.getUint16(x, true), len = d.getUint16(x + 2, true); let q = x + 4; x += 4 + len; if (id !== 1) continue;
      for (const k of ['size', 'packed', 'at'] as const) if (v[k] === 0xffffffff) { v[k] = Number(d.getBigUint64(q, true)); q += 8; }
    }
    out.set(text.decode(new Uint8Array(d.buffer, d.byteOffset + p + 46, name)), v); p += 46 + name + extra + note;
  }
  if (!out.size) throw new BadArchive('Archive ZIP illisible ou vide.'); return out;
}

export async function openArchive(src: Blob | ArrayBuffer, password?: string): Promise<Archive> {
  let zip = src instanceof Blob ? src : new Blob([src]); const head = new Uint8Array(await zip.slice(0, 4).arrayBuffer());
  if (head[0] === 0x5a && head[1] === 0x4e && head[2] === 0x45 && head[3] === 0x5a) {
    if (!password) throw new PasswordNeeded('Archive chiffrée.');
    // Le chiffrement porte sur l'archive entière : il faut la charger pour la vérifier
    zip = new Blob([await decrypt(await zip.arrayBuffer(), password)]);
  } else if (head[0] !== 0x50 || head[1] !== 0x4b) {
    throw new BadArchive("Ce fichier n'est pas une archive ZIP.");
  }
  const files = await contents(zip);
  const stream = async (path: string, gzip = false) => {
    const f = files.get(path); if (!f) throw new BadArchive(`${path} manque dans l'archive.`); if (f.method !== 0 && f.method !== 8) throw new BadArchive(`${path} : compression inconnue.`);
    const h = await bytes(zip, f.at, f.at + 30); if (h.byteLength < 30 || h.getUint32(0, true) !== 0x04034b50) throw new BadArchive(`${path} est illisible.`); const at = f.at + 30 + h.getUint16(26, true) + h.getUint16(28, true);
    let s = zip.slice(at, at + f.packed).stream() as ReadableStream<Uint8Array>; const open = (kind: CompressionFormat) => { s = s.pipeThrough(new DecompressionStream(kind) as unknown as ReadableWritablePair<Uint8Array, Uint8Array>); };
    if (f.method === 8) open('deflate-raw'); if (gzip) open('gzip'); return s;
  };
  /** La taille annoncée peut mentir : on compte ce qui sort */
  const read = async (path: string, max: number) => {
    const parts: Uint8Array[] = []; let n = 0; const r = (await stream(path)).getReader();
    for (;;) { const { value, done } = await r.read(); if (done) break; n += value.length; if (n > max) { r.cancel().catch(() => {}); throw new BadArchive(`${path} est trop gros.`); } parts.push(value); }
    const out = new Uint8Array(n); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out;
  };
  const main = ['dossier.json', 'investigation.json'].find((n) => files.has(n)); let json: any = null;
  if (main) {
    let raw: Uint8Array; try { raw = await read(main, MAX_JSON); } catch (e) { if (e instanceof BadArchive) throw e; throw new BadArchive('Archive ZIP illisible.'); }
    try { json = JSON.parse(new TextDecoder().decode(raw)); } catch { throw new BadArchive(`${main} est illisible.`); }
    if (!Array.isArray(json?.elements)) throw new BadArchive('dossier.json ne contient aucun élément.');
  } else if (!files.has('imported/manifest.json')) throw new BadArchive("Pas de dossier.json : ce n'est pas un export ZIP de ZeroNeurone.");
  return { json, has: (p) => files.has(p), file: (p) => read(p, MAX_ASSET), stream };
}
