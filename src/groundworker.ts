/** Demande, lit et assemble les altitudes hors de la page : elle reste fluide pendant ce temps */
import { assemble, cover, PX, readHeights, readPng, type Area, type Heights } from './heights';

/** `area` nul : plus rien à chercher */
export interface Dig { run: number; area: Area | null; light: boolean }
export interface Dug extends Partial<Heights> { run: number; done: boolean; lost?: boolean }
const HOST = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';
interface Tile { data: Float32Array | null; stop: AbortController | null; job: Promise<void> }
const tiles = new Map<string, Tile>(); let run = 0;
const name = (z: number, x: number, y: number) => { const n = 2 ** z; return `${z}/${((x % n) + n) % n}/${y}`; }, get = (z: number, x: number, y: number) => tiles.get(name(z, x, y))?.data;
function tile([z, x, y]: [number, number, number]): Promise<void> {
  const key = name(z, x, y), had = tiles.get(key); if (had) { tiles.delete(key); tiles.set(key, had); return had.job; }
  const stop = new AbortController(), t: Tile = { data: null, stop, job: Promise.resolve() }; tiles.set(key, t);
  t.job = (async () => {
    try {
      const a = await fetch(`${HOST}/${key}.png`, { signal: stop.signal }); if (!a.ok) throw new Error(String(a.status));
      const p = readPng(new Uint8Array(await a.arrayBuffer())); if (!p || p.w !== PX || p.h !== PX) throw new Error('image inattendue'); t.data = readHeights(p.rgba);
    } catch { if (tiles.get(key) === t) tiles.delete(key); } finally { t.stop = null; }
  })();
  if (tiles.size > 200) for (const [k, old] of tiles) { if (tiles.size <= 160) break; if (old.data) tiles.delete(k); } return t.job;
}
onmessage = async (e: MessageEvent<Dig>) => {
  const { area, light } = e.data, mine = (run = e.data.run), late = () => mine !== run;
  const need = new Set(area ? [0, 2].flatMap((up) => cover(area, up)).map((t) => name(...t)) : []);
  // Ce qu'on ne regarde plus laisse la place : le navigateur ne mène que six demandes à la fois
  for (const [k, t] of tiles) if (t.stop && !need.has(k)) { tiles.delete(k); t.stop.abort(); }
  if (!area) return;
  const send = (done: boolean) => { const h = assemble(area, get); (self as unknown as Worker).postMessage({ run: mine, done, ...h } satisfies Dug, [h.m.buffer, h.slopes.buffer, h.mean.buffer]); };
  const fine = cover(area), full = () => fine.every((t) => get(...t));
  if (!full()) {
    // D'abord un sol grossier sur toute la vue : quelques tuiles quatre fois plus larges suffisent
    const wide = cover(area, Math.min(2, area.z)), known = () => wide.every((t) => get(...t)); if (known()) send(false);
    const first = known() ? null : Promise.all(wide.map(tile)), rest = Promise.all(fine.map(tile)); if (first) { await first; if (late()) return; if (!full() && wide.some((t) => get(...t))) send(false); }
    await rest; if (late()) return;
  }
  if (!fine.some((t) => get(...t)) && !cover(area, Math.min(2, area.z)).some((t) => get(...t))) { (self as unknown as Worker).postMessage({ run: mine, done: true, lost: true } satisfies Dug); return; }
  send(true);
  // Page au repos : les tuiles larges du voisinage, pour que le prochain dézoom ait déjà son sol grossier
  if (!light) for (let up = 3; up <= 5 && up <= area.z; up++) { await Promise.all(cover({ ...area, x0: area.x0 - (1 << (up - 1)), x1: area.x1 + (1 << (up - 1)), y0: Math.max(0, area.y0 - (1 << (up - 1))), y1: Math.min(2 ** area.z - 1, area.y1 + (1 << (up - 1))) }, up).map(tile)); if (late()) return; }
};
