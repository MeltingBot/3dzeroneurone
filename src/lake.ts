/** Datalake d'un dossier ZN (docs de ZN : services/massArchive.ts) : le dossier `imported` du ZIP, une ligne JSON par élément ou par lien.
 *  Lu au fil de l'eau : seul ce qui sert à dessiner reste en mémoire, le détail d'une ligne est relu à la demande. */
import { BadArchive, type Archive } from './archive';

/** Au-delà, on garde les éléments les plus liés */
export const LIMIT = { pc: { nodes: 100_000, links: 200_000 }, phone: { nodes: 20_000, links: 30_000 } };
/** Lignes lues au plus : au-delà, même les identifiants pèseraient trop */
const READ = { nodes: 3_000_000, pairs: 3_000_000 };

export interface LakeNode { id: string; label: string; kind: string; x: number; y: number; geo: { lat: number; lng: number } | null; t: number | null; day: boolean }
/** Les liens de même sens entre deux éléments sont réunis. `times` : leurs dates, triées */
export interface LakeLink { a: string; b: string; label: string; count: number; times: Float64Array | null; day: boolean }
export interface Lake { name: string; nodes: LakeNode[]; links: LakeLink[]; total: { nodes: number; links: number }; row(id: string): Promise<any>; linkRows(a: string, b: string): Promise<any[]> }

interface Manifest { collections: { name: string; docs: number; files: string[] }[] }
async function manifestOf(a: Archive): Promise<Manifest | null> {
  if (!a.has('imported/manifest.json')) return null; let m: any; try { m = JSON.parse(new TextDecoder().decode(await a.file('imported/manifest.json'))); } catch { return null; }
  if (m?.format !== 1 || !Array.isArray(m.collections)) return null;
  return { collections: m.collections.filter((c: any) => typeof c?.name === 'string' && Array.isArray(c.files)).map((c: any) => ({ name: c.name, docs: Number(c.docs) || 0, files: c.files.filter((f: any) => typeof f === 'string') })) };
}
const part = (m: Manifest, name: string) => m.collections.find((c) => c.name === name);
/** Nombre d'éléments annoncé, sans rien lire d'autre */
export async function lakeSize(a: Archive): Promise<number> { const m = await manifestOf(a); return m ? part(m, 'importedElements')?.docs ?? 0 : 0; }

/** Lignes d'une collection. `take` rend faux pour arrêter ; `sift` écarte une ligne d'après son texte, avant de l'analyser */
async function rows(a: Archive, files: string[], take: (d: any) => boolean | void, sift?: (line: string) => boolean): Promise<void> {
  let rested = performance.now();
  for (const f of files) {
    const r = (await a.stream(f, true)).getReader(), text = new TextDecoder(); let rest = '';
    const line = (s: string) => { if (!s || (sift && !sift(s))) return true; let d: any; try { d = JSON.parse(s); } catch { return true; } return !(d && typeof d === 'object') || take(d) !== false; };
    for (;;) {
      const { value, done } = await r.read(); rest += done ? text.decode() : text.decode(value, { stream: true }); let from = 0;
      for (let k = rest.indexOf('\n'); k >= 0; k = rest.indexOf('\n', from)) { if (!line(rest.slice(from, k))) { r.cancel().catch(() => {}); return; } from = k + 1; }
      rest = rest.slice(from); if (rest.length > 5e7) throw new BadArchive('Une ligne du Datalake est trop longue.'); if (done) { if (!line(rest)) return; break; }
      if (performance.now() - rested > 30) { await new Promise((ok) => setTimeout(ok)); rested = performance.now(); }
    }
  }
}
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export async function readLake(a: Archive, limit: { nodes: number; links: number }, onProgress: (text: string) => void, stop: () => boolean = () => false): Promise<Lake | null> {
  const m = await manifestOf(a); if (!m) return null; const E = part(m, 'importedElements'), L = part(m, 'importedLinks'); if (!E) return null;
  let name = 'Datalake'; try { if (a.has('datalake.json')) name = String(JSON.parse(new TextDecoder().decode(await a.file('datalake.json'))).name || name); } catch { /* nom absent */ }
  const count = (n: number) => n.toLocaleString('fr-FR'), all: LakeNode[] = [], kinds = new Map<string, string>(), at = new Map<string, number>(); let said = 0, seen = 0; const say = (what: string, n: number, of: number) => { if (performance.now() - said > 200) { said = performance.now(); onProgress(`${what} : ${count(n)} sur ${count(Math.max(n, of))}`); } };
  await rows(a, E.files, (d) => {
    if (stop()) return false; if (typeof d.id !== 'string') return; seen++; if (all.length >= READ.nodes || at.has(d.id)) return;
    const k = typeof d.kind === 'string' ? d.kind : ''; if (!kinds.has(k)) kinds.set(k, k); const lat = num(d.geo?.lat), lng = num(d.geo?.lng), t = num(d.t); at.set(d.id, all.length); say('Éléments du Datalake', seen, E.docs);
    all.push({ id: d.id, label: typeof d.label === 'string' && d.label ? d.label : d.id, kind: kinds.get(k)!, x: num(d.position?.x) ?? 0, y: num(d.position?.y) ?? 0, geo: lat !== null && lng !== null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null, t, day: d.tDay === true });
  });
  // Une paire peut porter des milliers d'appels : un seul trait, qui garde toutes leurs dates
  const pair = new Map<number, number>(), A: number[] = [], B: number[] = [], N: number[] = [], type: string[] = [], day: boolean[] = [], first: number[] = [], when = new Map<number, number[]>(), degree = new Uint32Array(all.length), names = new Map<string, string>(); let links = 0;
  if (L) await rows(a, L.files, (d) => {
    if (stop()) return false; links++; say('Liens du Datalake', links, L.docs); const i = at.get(d.fromId), j = at.get(d.toId); if (i === undefined || j === undefined || i === j) return;
    const key = i * all.length + j; let k = pair.get(key); const t = num(d.at) ?? num(d.t), y = typeof d.type === 'string' ? d.type : ''; if (!names.has(y)) names.set(y, y);
    if (k === undefined) { if (A.length >= READ.pairs) return; k = A.length; pair.set(key, k); A.push(i); B.push(j); N.push(1); type.push(names.get(y)!); day.push(d.atDay === true); first.push(t ?? NaN); degree[i]++; degree[j]++; return; }
    N[k]++; if (type[k] !== y) type[k] = ''; if (t === null) return; const l = when.get(k); if (l) l.push(t); else when.set(k, [t]);
  });
  if (stop()) return null; onProgress('Préparation du Datalake');
  let keep: Uint8Array | null = null;
  if (all.length > limit.nodes) { keep = new Uint8Array(all.length); for (const i of Uint32Array.from(all.keys()).sort((p, q) => degree[q] - degree[p] || p - q).subarray(0, limit.nodes)) keep[i] = 1; }
  let ks = Uint32Array.from(A.keys()); if (keep) ks = ks.filter((k) => keep![A[k]] && keep![B[k]]) as typeof ks; if (ks.length > limit.links) ks = ks.sort((p, q) => N[q] - N[p] || p - q).slice(0, limit.links);
  return {
    name, nodes: keep ? all.filter((_, i) => keep![i]) : all, total: { nodes: Math.max(seen, all.length), links },
    links: Array.from(ks, (k) => { const more = when.get(k), t = more ? Float64Array.from(Number.isNaN(first[k]) ? more : [first[k], ...more]).sort() : Number.isNaN(first[k]) ? null : Float64Array.of(first[k]); return { a: all[A[k]].id, b: all[B[k]].id, label: (type[k] || 'Liens') + (N[k] > 1 ? ` ×${N[k]}` : ''), count: N[k], times: t, day: day[k] }; }),
    async row(id) { let out: any = null; const s = JSON.stringify(id); await rows(a, E.files, (d) => { if (d.id !== id) return; out = d; return false; }, (l) => l.includes(s)); return out; },
    async linkRows(p, q) { const out: any[] = [], s = JSON.stringify(p), t = JSON.stringify(q); if (L) await rows(a, L.files, (d) => { if (d.fromId === p && d.toId === q) out.push(d); return out.length < 100; }, (l) => l.includes(s) && l.includes(t)); return out; },
  };
}
