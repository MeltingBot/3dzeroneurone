/** Lit et dessine les tuiles vectorielles hors de la page : elle reste fluide pendant ce temps */
import { LAST, paintTile } from './vector';

export interface Ask { id: string; z: number; x: number; y: number; size: number; dark: boolean; names: boolean }
const HOST = 'https://tiles.openfreemap.org/planet';
let template: Promise<string> | null = null; const kept = new Map<string, Promise<Uint8Array | null>>();
// L'adresse des tuiles change à chaque mise à jour des données : le service la donne
const address = () => (template ??= fetch(HOST).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then((j) => { const u = String(j.tiles?.[0] ?? ''); if (!u.startsWith('https://tiles.openfreemap.org/')) throw new Error('adresse inattendue'); return u; }).catch((e) => { template = null; throw e; }));
function data(z: number, x: number, y: number): Promise<Uint8Array | null> {
  const key = `${z}/${x}/${y}`, had = kept.get(key); if (had) return had;
  const t = address().then((u) => fetch(u.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)))).then(async (r) => { if (r.status === 404 || r.status === 204) return null; if (!r.ok) throw new Error(String(r.status)); return new Uint8Array(await r.arrayBuffer()); });
  t.catch(() => { kept.delete(key); template = null; }); kept.set(key, t); if (kept.size > 40) kept.delete(kept.keys().next().value!); return t;
}
onmessage = async (e: MessageEvent<Ask>) => {
  const { id, z, x, y, size, dark, names } = e.data, up = Math.max(0, z - LAST), post = (m: object, move: Transferable[] = []) => (self as unknown as Worker).postMessage(m, move);
  try {
    const d = await data(z - up, x >> up, y >> up), c = new OffscreenCanvas(size, size), g = c.getContext('2d', { alpha: false })!;
    // Dessinée tête en bas : une image déjà décodée ne peut plus être retournée par la carte graphique
    g.setTransform(1, 0, 0, -1, 0, size); paintTile(g as any, d, z, x, y, size, dark, names); const image = c.transferToImageBitmap(); post({ id, image }, [image]);
  } catch (err) { post({ id, error: String(err) }); }
};
