/** Où se place chaque objet dans chaque mode. Mètres, centre de la scène à l'origine. */
import type { Geo, Model, Node, Occ } from './model';
import { formatDate } from './model';

export type Mode = 'graph' | 'map' | 'time' | 'cube';
/** Dispositions calculées : `space` (force), `clusters`, `tree` (hiérarchique), `circle`. Les autres gardent le canevas de ZN, avec ou sans relief */
export type Depth = 'space' | 'clusters' | 'tree' | 'circle' | 'none' | 'family' | 'degree' | 'date';
export type Scale = 'real' | 'order';

export interface Region { cx: number; cy: number; half: number }
export interface Layout {
  node: Float32Array; nodeR: Float32Array;
  occ: Float32Array; occR: Float32Array;
  link: Float32Array; linkOn: Uint8Array;
  lines: number[];
  /** Graduation du temps sur la carte ouverte : elle reste face à l'écran, derrière la scène */
  back: number[];
  /** Marches de la hiérarchie : demi-largeur, y, z arrière, z avant */
  plates: number[];
  /** Trajets et durées : a, b et indice de l'élément */
  trails: { p: number[]; node: number }[];
  labels: { text: string; p: [number, number, number] }[];
  /** Éléments proches réunis sous une même pastille, sur la carte. `of` : groupe de chaque élément, ou -1 */
  groups: Group[]; of: Int32Array;
  missing: number;
  /** Situés, mais hors de la partie de carte affichée */
  outside: number;
  /** Au-delà de cette liste vide, rien à montrer dans ce mode */
  empty: boolean;
}

export interface Group { ids: number[]; p: [number, number, number]; r: number }
export const TABLE = 2.4;
/** La carte est plus large que haute, comme un écran */
export const WIDE = 1.7;
/** À l'écran la carte n'a pas de bord visible : elle s'étend jusque-là, en demi-hauteurs de table */
export const OPEN = 4.4;
/** Au-delà, un objet serait posé sur un sol déjà fondu dans le décor */
export const RIM = 3.9;
/** Sous cette étendue (600 m environ), plus de groupes : les objets s'écartent d'eux-mêmes */
export const DEEP = 8e-6;
const CUBE_H = 1.7;
export const WALL_W = 3.8, WALL_H = 2.1; const CURVE = 4.5;

export const mercX = (lng: number) => (lng + 180) / 360;
export const mercY = (lat: number) => {
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
};

export function regionOf(points: Geo[]): Region {
  if (!points.length) return { cx: 0.5, cy: 0.5, half: 0.5 };
  let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
  for (const p of points) {
    const x = mercX(p.lng), y = mercY(p.lat);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  // Au moins 2 km de large environ, avec une marge autour des points
  return clampRegion({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, half: Math.min(0.5, Math.max((Math.max((x1 - x0) / WIDE, y1 - y0) / 2) * 1.25, 2.5e-5)) });
}
export const allGeo = (m: Model): Geo[] => [...m.nodes.map((n) => n.geo), ...m.occs.map((o) => o.geo), ...m.nodes.flatMap((n) => (n.zone ?? []).map(([lng, lat]) => ({ lat, lng })))].filter((g): g is Geo => !!g);
/** De 100 m de large environ au monde entier */
export const MIN_HALF = 1.8e-6;
/** `free` : carte sans bord, le monde se répète et seul le centre doit rester sur terre */
export function clampRegion(r: Region, wide = WIDE, free = false): Region {
  const half = Math.max(MIN_HALF, Math.min(0.5, r.half)); // Pas de vide au bord du monde tant qu'il est plus grand que le cadre
  if (free) { const h = Math.min(half, 0.35), m = Math.min(0.45, h * 0.9); return { half: h, cx: Math.max(0, Math.min(1, r.cx)), cy: Math.max(m, Math.min(1 - m, r.cy)) }; }
  const keep = (v: number, h: number) => (h >= 0.5 ? 0.5 : Math.max(h, Math.min(1 - h, v))); return { half, cx: keep(r.cx, half * wide), cy: keep(r.cy, half) };
}
const place = (g: Geo, r: Region): [number, number] => [((mercX(g.lng) - r.cx) / r.half) * (TABLE / 2), ((mercY(g.lat) - r.cy) / r.half) * (TABLE / 2)];
const within = (ex: number, ez: number) => ([x, z]: [number, number]) => Math.abs(x) <= ex + 1e-6 && Math.abs(z) <= ez + 1e-6;

/** Réunit les points à moins de `r`, de proche en proche, jusqu'à ce que les pastilles ne se touchent plus */
export function gather(pts: { i: number; x: number; y: number }[], r: number): { ids: number[]; x: number; y: number }[] {
  let list = pts.map((p) => ({ ids: [p.i], x: p.x, y: p.y }));
  for (let pass = 0; pass < 6; pass++) {
    const cells = new Map<string, number[]>(), key = (x: number, y: number) => `${Math.floor(x / r)}:${Math.floor(y / r)}`, done = new Uint8Array(list.length), next: typeof list = [];
    list.forEach((g, k) => { const c = key(g.x, g.y), l = cells.get(c); if (l) l.push(k); else cells.set(c, [k]); });
    list.forEach((g, k) => {
      if (done[k]) return; done[k] = 1; const all = [g];
      for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const j of cells.get(key(g.x + u * r, g.y + v * r)) ?? []) if (!done[j] && Math.hypot(list[j].x - g.x, list[j].y - g.y) < r) { done[j] = 1; all.push(list[j]); }
      if (all.length === 1) { next.push(g); return; }
      const n = all.reduce((s, a) => s + a.ids.length, 0);
      next.push({ ids: all.flatMap((a) => a.ids), x: all.reduce((s, a) => s + a.x * a.ids.length, 0) / n, y: all.reduce((s, a) => s + a.y * a.ids.length, 0) / n });
    });
    const same = next.length === list.length; list = next; if (same) break;
  }
  return list;
}

/** Déplacer la carte ne change ni les points ni le palier de zoom : le regroupement se garde, il coûte cher sur un gros dossier */
const kept = new Map<string, ReturnType<typeof gather>>();
function gathering(pts: { i: number; x: number; y: number }[], r: number) {
  if (pts.length < 500) return gather(pts, r);
  let a = 7, b = 11; for (const p of pts) { a = (Math.imul(a, 31) + p.i) | 0; b = (Math.imul(b, 31) + Math.round((p.x + p.y * 3) * 2e8)) | 0; }
  const key = `${r}:${pts.length}:${a}:${b}`; let g = kept.get(key); if (g) { kept.delete(key); kept.set(key, g); return g; }
  g = gather(pts, r); kept.set(key, g); if (kept.size > 40) kept.delete(kept.keys().next().value!); return g;
}

/** Au-delà de ce nombre de rangées, la timeline range les éléments par famille */
export const LANES = 250;

export interface TimeScale { at(ms: number): number; ticks: { s: number; text: string }[]; empty: boolean }

const STEPS: [number, 'minute' | 'day' | 'month' | 'year'][] = [
  [3_600_000, 'minute'], [6 * 3_600_000, 'minute'], [86_400_000, 'day'], [2 * 86_400_000, 'day'], [7 * 86_400_000, 'day'], [14 * 86_400_000, 'day'],
];
/** Une naissance en 1979 écrase deux semaines de faits : les dates des fiches sont en option */
export const shown = (o: Occ, props: boolean) => props || o.kind !== 'property';
export function timeScale(m: Model, scale: Scale, props: boolean, located = false): TimeScale {
  const ts = new Set<number>();
  for (const o of m.occs) if (located ? o.geo : shown(o, props)) { ts.add(o.start); if (o.hasEnd) ts.add(o.end); }
  if (!located) for (const l of m.links) if (l.start !== null) ts.add(l.start);
  const sorted = [...ts].sort((a, b) => a - b);
  if (!sorted.length) return { at: () => 0, ticks: [], empty: true };
  const t0 = sorted[0], t1 = sorted[sorted.length - 1], span = t1 - t0;
  if (!span) return { at: () => 0.5, ticks: [{ s: 0.5, text: formatDate(t0, 'day', m.timeZone) }], empty: false };
  if (scale === 'order') {
    const at = (ms: number) => {
      let lo = 0, hi = sorted.length - 1;
      while (hi - lo > 1) { const c = (lo + hi) >> 1; if (sorted[c] <= ms) lo = c; else hi = c; }
      const f = Math.max(0, Math.min(1, (ms - sorted[lo]) / (sorted[hi] - sorted[lo])));
      return (lo + f) / (sorted.length - 1);
    };
    const step = Math.max(1, Math.ceil(sorted.length / 9));
    const ticks = sorted.filter((_, i) => i % step === 0).map((t) => ({ s: at(t), text: formatDate(t, 'day', m.timeZone) }));
    return { at, ticks, empty: false };
  }
  const at = (ms: number) => Math.max(0, Math.min(1, (ms - t0) / span));
  const ticks: TimeScale['ticks'] = [];
  const fine = STEPS.find(([s]) => span / s <= 9);
  if (fine) {
    const off = new Date(t0).getTimezoneOffset() * 60_000;
    for (let t = Math.ceil((t0 - off) / fine[0]) * fine[0] + off; t <= t1; t += fine[0]) ticks.push({ s: at(t), text: formatDate(t, fine[1] === 'minute' ? 'minute' : 'day', m.timeZone) });
  } else {
    const months = span / (30.44 * 86_400_000);
    const every = [1, 3, 6, 12, 24, 60, 120, 240, 600, 1200].find((k) => months / k <= 9) ?? 2400;
    const d = new Date(t0); let k = Math.ceil((d.getFullYear() * 12 + d.getMonth() + (d.getDate() > 1 ? 1 : 0)) / every) * every;
    for (; ; k += every) {
      const t = new Date(Math.floor(k / 12), k % 12, 1).getTime();
      if (t > t1) break;
      ticks.push({ s: at(t), text: formatDate(t, every >= 12 ? 'year' : 'month', m.timeZone) });
    }
  }
  return { at, ticks, empty: false };
}

const bend = (x: number) => CURVE - Math.sqrt(Math.max(0, CURVE * CURVE - x * x));

/** Range en grille, en retrait, ce que le mode ne sait pas placer */
function shelf(out: Layout, ids: number[], x0: number, y: number, z: number, width: number, flat: boolean, title: string) {
  out.missing = ids.length;
  if (!ids.length) return;
  const cols = Math.max(1, Math.ceil(Math.sqrt(ids.length * 5))), step = Math.min(0.2, width / cols);
  ids.forEach((i, k) => {
    const c = k % cols, r = Math.floor(k / cols);
    out.node.set([x0 + c * step, flat ? y : y - r * step, flat ? z + r * step : z], i * 3);
    out.nodeR[i] = Math.min(0.032, step * 0.32);
  });
  out.labels.push({ text: `${title} : ${ids.length.toLocaleString('fr-FR')}`, p: [x0, y + (flat ? 0.15 : 0.16), z] });
}

/** Timeline d'un gros dossier : une bande par famille, chaque élément à sa première date. Une rangée par élément serait illisible */
function crowd(m: Model, out: Layout, opt: { props: boolean; flat?: boolean }, ts: TimeScale, lanes: Node[], has: Set<number>, away: (i: number) => boolean): Layout {
  const curve = opt.flat ? () => 0 : bend, X = (s: number) => -1.45 + s * 3.3, at = new Float64Array(m.nodes.length).fill(Infinity);
  for (const n of lanes) for (const k of n.occs) { const o = m.occs[k]; if (shown(o, opt.props)) { at[n.i] = o.start; break; } }
  for (const l of m.links) if (l.start !== null) for (const i of [l.a, l.b]) if (l.start < at[i] && !m.nodes[i].occs.some((k) => shown(m.occs[k], opt.props))) at[i] = l.start;
  const tally = new Map<string, Node[]>(); for (const n of lanes) { const t = n.tags[0] ?? 'Sans tag', l = tally.get(t); if (l) l.push(n); else tally.set(t, [n]); }
  const all = [...tally].sort((a, b) => b[1].length - a[1].length), bands = all.slice(0, 11), rest = all.slice(11).flatMap(([, l]) => l); if (rest.length) bands.push(['Autres', rest]);
  const gap = 0.06, tall = WALL_H - gap * bands.length, sum = bands.reduce((s, [, l]) => s + Math.sqrt(l.length), 0), y0 = new Float32Array(m.nodes.length), base = -WALL_H / 2; let top = WALL_H / 2;
  for (const [name, list] of bands) {
    const h = (tall * Math.sqrt(list.length)) / sum, r = Math.max(0.0025, Math.min(0.02, Math.sqrt((h * 3.3) / list.length) * 0.35)); list.sort((a, b) => at[a.i] - at[b.i]);
    // Hauteur au nombre d'or : deux dates voisines ne se recouvrent pas
    list.forEach((n, k) => { const x = X(ts.at(at[n.i])), y = top - r - ((k * 0.618034) % 1) * Math.max(0, h - 2 * r); y0[n.i] = y; out.node.set([x, y, curve(x)], n.i * 3); out.nodeR[n.i] = r; });
    for (const y of [top, top - h]) for (let s = 0; s < 12; s++) { const a = X(s / 12), b = X((s + 1) / 12); out.lines.push(a, y, curve(a), b, y, curve(b)); }
    out.labels.push({ text: `${name} : ${list.length.toLocaleString('fr-FR')}`, p: [-1.75, top - h / 2, curve(-1.75)] }); top -= h + gap;
  }
  for (const t of ts.ticks) { const x = X(t.s); out.lines.push(x, WALL_H / 2 + 0.08, curve(x), x, base, curve(x)); out.labels.push({ text: t.text, p: [x, WALL_H / 2 + 0.16, curve(x)] }); }
  shelf(out, m.nodes.filter((n) => !has.has(n.i) && !away(n.i)).map((n) => n.i), -1.75, base - 0.3, 0.35, 3.4, false, 'Sans date');
  for (const o of m.occs) out.occ.set(out.node.subarray(o.node * 3, o.node * 3 + 3), o.i * 3);
  for (const o of m.occs) {
    if (!shown(o, opt.props) || away(o.node)) continue; const y = y0[o.node], x = X(ts.at(o.start)); out.occ.set([x, y, curve(x)], o.i * 3);
    // Le premier événement est l'élément lui-même
    if (o.start !== at[o.node]) out.occR[o.i] = out.nodeR[o.node] * 0.6; if (o.hasEnd) { const e = X(ts.at(o.end)); out.trails.push({ p: [x, y, curve(x), e, y, curve(e)], node: o.node }); }
  }
  // Des milliers de verticales feraient un rideau : on ne montre alors que celles de la sélection
  const few = m.links.reduce((s, l) => s + +(l.start !== null), 0) < 1500;
  for (const l of m.links) {
    out.link.set(out.node.subarray(l.a * 3, l.a * 3 + 3), l.i * 6); out.link.set(out.node.subarray(l.b * 3, l.b * 3 + 3), l.i * 6 + 3); if (l.start === null || away(l.a) || away(l.b)) continue;
    const x = X(ts.at(l.start)); out.linkOn[l.i] = +few; out.link.set([x, y0[l.a], curve(x), x, y0[l.b], curve(x)], l.i * 6);
  }
  return out;
}

/** Écarte à plat les objets qui se touchent, en les bougeant le moins possible */
export function spread(p: Float32Array, ids: number[], gap: number, ex = (TABLE / 2) * WIDE, ez = TABLE / 2) {
  const seen = new Map<string, number>();
  for (const i of ids) {
    // Même point exact : départ en spirale, sinon rien ne dit dans quel sens s'écarter
    const k = `${p[i * 3].toFixed(4)}:${p[i * 3 + 1].toFixed(3)}:${p[i * 3 + 2].toFixed(4)}`, n = seen.get(k) ?? 0; seen.set(k, n + 1);
    if (n) { const r = gap * 0.5 * Math.sqrt(n), a = n * 2.39996; p[i * 3] += Math.cos(a) * r; p[i * 3 + 2] += Math.sin(a) * r; }
  }
  const rounds = ids.length > 3000 ? 8 : 60;
  for (let round = 0; round < rounds; round++) {
    const cells = new Map<number, number[]>(), at = (x: number, z: number) => (Math.floor(x / gap) + 5000) * 20000 + Math.floor(z / gap) + 5000;
    for (const i of ids) { const k = at(p[i * 3], p[i * 3 + 2]), l = cells.get(k); if (l) l.push(i); else cells.set(k, [i]); }
    let moved = false;
    for (const i of ids) for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const j of cells.get(at(p[i * 3] + u * gap, p[i * 3 + 2] + v * gap)) ?? []) {
      if (j <= i || Math.abs(p[i * 3 + 1] - p[j * 3 + 1]) > gap) continue;
      const dx = p[j * 3] - p[i * 3], dz = p[j * 3 + 2] - p[i * 3 + 2], d = Math.hypot(dx, dz); if (d >= gap * 0.995) continue;
      const push = (gap - d) / 2, a = i * 2.39996, ux = d > 1e-6 ? dx / d : Math.cos(a), uz = d > 1e-6 ? dz / d : Math.sin(a);
      p[i * 3] -= ux * push; p[i * 3 + 2] -= uz * push; p[j * 3] += ux * push; p[j * 3 + 2] += uz * push; moved = true;
    }
    for (const i of ids) { p[i * 3] = Math.max(-ex, Math.min(ex, p[i * 3])); p[i * 3 + 2] = Math.max(-ez, Math.min(ez, p[i * 3 + 2])); }
    if (!moved) break;
  }
}

export function computeLayout(m: Model, mode: Mode, opt: { depth: Depth; scale: Scale; props: boolean; region: Region; space?: { p: Float32Array; r: number; rings: number[]; plates?: number[] } | null; from?: number; until?: number; open?: boolean; group?: boolean; apart?: Set<number>; seen?: (i: number) => boolean; roof?: (x: number, y: number) => number; ground?: (x: number, z: number) => number; flat?: boolean; scope?: Uint8Array | null }): Layout {
  /** Hors de l'onglet ouvert */
  const away = (i: number) => opt.scope?.[i] === 0;
  const curve = opt.flat ? () => 0 : bend;
  const N = m.nodes.length;
  const out: Layout = {
    node: new Float32Array(N * 3), nodeR: new Float32Array(N), occ: new Float32Array(m.occs.length * 3), occR: new Float32Array(m.occs.length),
    link: new Float32Array(m.links.length * 6), linkOn: new Uint8Array(m.links.length), lines: [], back: [], plates: [], trails: [], labels: [], groups: [], of: new Int32Array(N).fill(-1), missing: 0, outside: 0, empty: false,
  };
  const follow = () => { for (const o of m.occs) out.occ.set(out.node.subarray(o.node * 3, o.node * 3 + 3), o.i * 3); };
  const linkNodes = (on: (i: number) => boolean) => {
    for (const l of m.links) {
      const ok = on(l.i); out.linkOn[l.i] = ok ? 1 : 0;
      const k = l.i * 6, a = l.a * 3, b = l.b * 3; for (let j = 0; j < 3; j++) { out.link[k + j] = out.node[a + j]; out.link[k + 3 + j] = out.node[b + j]; }
    }
  };

  if (mode === 'graph' && opt.space) {
    out.node.set(opt.space.p);
    for (const n of m.nodes) out.nodeR[n.i] = opt.space.r * Math.max(0.6, Math.min(1.6, n.size / 56));
    // Le contour des îlots, couché en volume et debout à plat
    const q = opt.space.rings; for (let k = 0; k < q.length; k += 4) for (let a = 0; a < 48; a++) for (const t of [a, a + 1]) { const c = Math.cos((t * Math.PI) / 24) * q[k + 3], v = Math.sin((t * Math.PI) / 24) * q[k + 3]; out.lines.push(q[k] + c, q[k + 1] + (opt.flat ? v : 0), q[k + 2] + (opt.flat ? 0 : v)); }
    const s = opt.space.plates ?? []; out.plates = s;
    for (let k = 0; k < s.length; k += 4) {
      const [w, y, b, f] = s.slice(k, k + 4); out.lines.push(-w, y, b, w, y, b, w, y, b, w, y, f, w, y, f, -w, y, f, -w, y, f, -w, y, b);
    }
    follow(); linkNodes(() => true);
    return out;
  }

  if (mode === 'graph') {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const n of m.nodes) { x0 = Math.min(x0, n.x); x1 = Math.max(x1, n.x); y0 = Math.min(y0, n.y); y1 = Math.max(y1, n.y); }
    const k = Math.min(WALL_W / Math.max(1, x1 - x0), WALL_H / Math.max(1, y1 - y0), 0.0025);
    const families = [...new Set(m.nodes.map((n) => n.tags[0] ?? ''))];
    const maxDeg = m.nodes.reduce((s, n) => Math.max(s, n.degree), 1), rank = new Map(families.map((f, k) => [f, k]));
    const ts = opt.depth === 'date' ? timeScale(m, opt.scale, opt.props) : null;
    for (const n of m.nodes) {
      const x = (n.x - (x0 + x1) / 2) * k, y = -(n.y - (y0 + y1) / 2) * k;
      let z = curve(x);
      if (opt.depth === 'family') z += (rank.get(n.tags[0] ?? '')! / Math.max(1, families.length - 1) - 0.5) * -1.6;
      if (opt.depth === 'degree') z += (n.degree / maxDeg) * 1.4 - 0.7;
      if (ts && !ts.empty) {
        const o = n.occs.map((i) => m.occs[i]).find((q) => shown(q, opt.props));
        z += o ? ts.at(o.start) * 1.6 - 0.5 : -0.9;
      }
      out.node.set([x, y, z], n.i * 3);
      out.nodeR[n.i] = Math.max(0.006, Math.min(0.075, (n.size / 2) * k * 1.15));
    }
    follow(); linkNodes(() => true);
    return out;
  }

  if (mode === 'time') {
    const ts = timeScale(m, opt.scale, opt.props);
    const first = (n: Node) => n.occs.map((i) => m.occs[i]).find((o) => shown(o, opt.props))?.start;
    out.empty = ts.empty;
    const lanes = m.nodes.filter((n) => first(n) !== undefined && !away(n.i)).sort((a, b) => first(a)! - first(b)!);
    // Une rangée aussi pour les deux bouts d'un lien daté
    const has = new Set(lanes.map((n) => n.i));
    for (const l of m.links) if (l.start !== null && !away(l.a) && !away(l.b)) for (const i of [l.a, l.b]) if (!has.has(i)) { has.add(i); lanes.push(m.nodes[i]); }
    if (lanes.length > LANES) return crowd(m, out, opt, ts, lanes, has, away);
    const step = Math.min(0.2, WALL_H / Math.max(1, lanes.length)), top = (step * (lanes.length - 1)) / 2;
    const X = (s: number) => -1.45 + s * 3.3, laneY = new Map<number, number>();
    lanes.forEach((n, k) => {
      const y = top - k * step; laneY.set(n.i, y);
      out.node.set([-1.75, y, curve(-1.75)], n.i * 3); out.nodeR[n.i] = Math.min(0.045, step * 0.4);
      for (let s = 0; s < 12; s++) { const a = X(s / 12), b = X((s + 1) / 12); out.lines.push(a, y, curve(a), b, y, curve(b)); }
    });
    for (const t of ts.ticks) {
      const x = X(t.s); out.lines.push(x, top + 0.12, curve(x), x, -top - 0.08, curve(x));
      out.labels.push({ text: t.text, p: [x, top + 0.2, curve(x)] });
    }
    shelf(out, m.nodes.filter((n) => !has.has(n.i) && !away(n.i)).map((n) => n.i), -1.75, -top - 0.45, 0.35, 3.4, false, 'Sans date');
    follow();
    for (const o of m.occs) {
      if (!shown(o, opt.props) || away(o.node)) continue;
      const y = laneY.get(o.node)!, x = X(ts.at(o.start)); out.occ.set([x, y, curve(x)], o.i * 3); out.occR[o.i] = Math.min(0.026, step * 0.28);
      if (o.hasEnd) { const e = X(ts.at(o.end)); out.trails.push({ p: [x, y, curve(x), e, y, curve(e)], node: o.node }); }
    }
    for (const l of m.links) {
      if (l.start === null || away(l.a) || away(l.b)) { out.link.set(out.node.subarray(l.a * 3, l.a * 3 + 3), l.i * 6); out.link.set(out.node.subarray(l.b * 3, l.b * 3 + 3), l.i * 6 + 3); continue; }
      const x = X(ts.at(l.start)); out.linkOn[l.i] = 1; out.link.set([x, laneY.get(l.a)!, curve(x), x, laneY.get(l.b)!, curve(x)], l.i * 6);
    }
    return out;
  }

  // Carte à plat, ou carte au sol et temps en hauteur
  const cube = mode === 'cube', H = cube ? CUBE_H : 0, floor = -H / 2;
  const ts = cube ? timeScale(m, opt.scale, true, true) : null;
  const lift = 0.05, c = TABLE / 2, cx = c * WIDE, ex = opt.open ? c * OPEN : cx, ez = opt.open ? c * OPEN : c, inside = opt.open ? ([x, z]: [number, number]) => Math.hypot(x, z) <= c * RIM : within(ex, ez), from = opt.from ?? -Infinity, until = opt.until ?? Infinity;
  const gone: number[] = [], homeless: number[] = [], here: number[] = [], beyond = new Set<number>(), truth = new Map<number, [number, number]>();
  const grouping = !!opt.group && opt.region.half > DEEP * 1.05, spots = new Map<number, { i: number; x: number; y: number; up: number }[]>();
  const put = (n: number, x: number, y: number, z: number) => {
    if (!inside([x, z])) {
      // Hors du cadre : l'objet s'efface, ses liens partent du bord de la carte, dans sa direction
      const k = opt.open ? (c * RIM) / Math.hypot(x, z) : 1 / Math.max(Math.abs(x) / ex, Math.abs(z) / ez); x *= k; z *= k; beyond.add(n);
    }
    out.node.set([x, y, z], n * 3);
  };
  for (const n of m.nodes) {
    const located = n.occs.map((i) => m.occs[i]).filter((o) => o.geo);
    // À plat : la dernière position connue, comme dans ZeroNeurone, ou celle du moment choisi
    const last = cube ? null : located.filter((o) => o.moves && o.start <= until).pop();
    const g = (cube && located[0]?.geo) || last?.geo || n.geo || located[0]?.geo;
    if (away(n.i)) { gone.push(n.i); if (g) { const [x, z] = place(g, opt.region); out.node.set([x, floor + lift, z], n.i * 3); } continue; }
    if (!g) { homeless.push(n.i); continue; }
    if (grouping && !opt.apart?.has(n.i) && opt.seen?.(n.i) !== false) {
      // Avec le temps en hauteur, on ne réunit que ce qui est au même endroit vers la même date
      const up = cube && located.length ? floor + 0.08 + ts!.at(located[0].start) * (H - 0.1) : floor + lift, band = up > floor + lift ? 1 + Math.floor((up - floor) / 0.2) : 0, l = spots.get(band), s = { i: n.i, x: mercX(g.lng), y: mercY(g.lat), up };
      if (l) l.push(s); else spots.set(band, [s]); continue;
    }
    const [x, z] = place(g, opt.region);
    const y = cube && located.length ? floor + 0.08 + ts!.at(located[0].start) * (H - 0.1) : floor + lift;
    put(n.i, x, y, z); if (!beyond.has(n.i)) { here.push(n.i); truth.set(n.i, [x, z]); }
  }
  // Le regroupement ne change que par paliers de zoom : déplacer la carte ne le modifie pas
  for (const list of spots.values()) { const up = new Map(list.map((s) => [s.i, s.up])); for (const g of gathering(list, (0.2 / c) * 2 ** (Math.round(Math.log2(opt.region.half) * 2) / 2))) {
    const x = ((g.x - opt.region.cx) / opt.region.half) * c, z = ((g.y - opt.region.cy) / opt.region.half) * c, one = g.ids.length === 1, r = Math.min(0.09, 0.05 + 0.01 * Math.log2(g.ids.length)), mean = g.ids.reduce((s, i) => s + up.get(i)!, 0) / g.ids.length, y = one ? mean : Math.max(floor + r, mean);
    for (const i of g.ids) put(i, x, y, z);
    if (beyond.has(g.ids[0])) continue;
    if (one) { here.push(g.ids[0]); truth.set(g.ids[0], [x, z]); } else { for (const i of g.ids) out.of[i] = out.groups.length; out.groups.push({ ids: g.ids, p: [x, y, z], r }); }
  } }
  out.outside = beyond.size;
  const R = grouping ? 0.042 : Math.max(0.01, Math.min(0.042, 0.5 / Math.sqrt(here.length + 1)));
  for (const i of here) out.nodeR[i] = R;
  spread(out.node, here, R * 2.3, ex, ez);
  // Les objets passent au-dessus des toits, reliés au sol par un trait
  const over = (x: number, z: number) => (opt.roof ? opt.roof(opt.region.cx + (x / c) * opt.region.half, opt.region.cy + (z / c) * opt.region.half) : 0);
  // Sur le relief, tout se pose au sol ; avec le temps en hauteur, seul un pied descend jusqu'au terrain
  const soil = opt.ground ?? (() => 0), rise = (x: number, z: number) => over(x, z) + (cube ? 0 : soil(x, z));
  if (opt.ground && !cube) {
    for (const i of beyond) out.node[i * 3 + 1] += soil(out.node[i * 3], out.node[i * 3 + 2]);
    for (const g of out.groups) { g.p[1] += soil(g.p[0], g.p[2]); for (const i of g.ids) out.node[i * 3 + 1] = g.p[1]; }
  }
  // Un sommet ne doit pas engloutir ce qui est posé en bas de l'échelle du temps
  if (opt.ground && cube) {
    for (const i of here) out.node[i * 3 + 1] = Math.max(out.node[i * 3 + 1], floor + lift + soil(out.node[i * 3], out.node[i * 3 + 2]));
    for (const g of out.groups) { g.p[1] = Math.max(g.p[1], floor + g.r + soil(g.p[0], g.p[2])); for (const i of g.ids) out.node[i * 3 + 1] = g.p[1]; }
  }
  if (opt.roof || opt.ground) {
    for (const i of here) out.node[i * 3 + 1] += rise(out.node[i * 3], out.node[i * 3 + 2]);
    for (const g of out.groups) { const h = over(g.p[0], g.p[2]); if (!h) continue; g.p[1] += h; out.lines.push(g.p[0], floor + soil(g.p[0], g.p[2]), g.p[2], ...g.p); for (const i of g.ids) out.node[i * 3 + 1] = g.p[1]; }
  }
  for (const i of here) {
    // Un trait relie l'objet écarté à son point réel
    const [x, z] = truth.get(i)!, [nx, y, nz] = out.node.subarray(i * 3, i * 3 + 3);
    if (Math.hypot(nx - x, nz - z) > R * 0.8 || (opt.roof && y > floor + lift + 0.01 + soil(nx, nz))) out.lines.push(x, cube ? y : floor + 0.004 + soil(x, z), z, nx, y, nz);
    if (cube && opt.ground && here.length < 3000) out.lines.push(x, floor, z, x, floor + soil(x, z), z);
  }
  // Sur la carte ouverte, une étagère semblerait posée à un vrai endroit : la barre d'état donne le nombre
  if (opt.open) out.missing = homeless.length; else shelf(out, homeless, -cx, floor + lift, c + 0.22, TABLE * WIDE, true, 'Sans lieu');
  follow();
  for (const n of m.nodes) {
    if (away(n.i)) continue; const trail: number[] = [];
    for (const i of n.occs) {
      const o = m.occs[i], p = o.geo ? place(o.geo, opt.region) : null;
      if (!p || !inside(p) || o.start > until || o.end < from) continue;
      const y = cube ? floor + 0.08 + ts!.at(o.start) * (H - 0.1) : floor + 0.015 + rise(p[0], p[1]);
      out.occ.set([p[0], y, p[1]], i * 3); out.occR[i] = cube ? 0.02 : 0.014;
      trail.push(p[0], y, p[1]);
      if (cube && o.hasEnd) out.trails.push({ p: [p[0], y, p[1], p[0], floor + 0.08 + ts!.at(o.end) * (H - 0.1), p[1]], node: n.i });
    }
    if (trail.length > 3) out.trails.push({ p: trail, node: n.i });
  }
  if (cube) {
    const rule = opt.open ? out.back : out.lines; rule.push(-cx, floor, -c, -cx, floor + H, -c);
    for (const t of ts!.ticks) {
      const y = floor + 0.08 + t.s * (H - 0.1);
      rule.push(-cx, y, -c, cx, y, -c); if (!opt.open) rule.push(-cx, y, -c, -cx, y, c); out.labels.push({ text: t.text, p: [-cx, y, -c] });
    }
  }
  const off = new Set([...homeless, ...gone]), nowhere = new Set([...off, ...beyond]);
  // Un lieu sans date vaut pour toute la période : une verticale permet de voir qui passe à côté
  if (cube) for (const n of m.nodes.slice(0, 5000)) if (!nowhere.has(n.i) && (out.of[n.i] < 0 || out.groups[out.of[n.i]].ids[0] === n.i) && !n.occs.some((i) => m.occs[i].geo)) {
    const [x, y, z] = out.node.subarray(n.i * 3, n.i * 3 + 3); out.lines.push(x, y, z, x, floor + H, z);
  }
  linkNodes((i) => { const l = m.links[i]; return !off.has(l.a) && !off.has(l.b) && !(beyond.has(l.a) && beyond.has(l.b)); });
  out.empty = off.size === N || (cube && ts!.empty);
  return out;
}
