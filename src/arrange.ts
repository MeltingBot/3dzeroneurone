/** Dispositions du graphe, dans l'esprit de celles de ZeroNeurone : force, clusters, hiérarchique, circulaire.
 *  Chacune existe en volume et à plat. Sans hasard : un même dossier donne toujours la même forme. */
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, forceZ } from 'd3-force-3d';
import dagre from '@dagrejs/dagre';
import { WALL_H, WALL_W, type Depth } from './layout';
import type { Model } from './model';
import { BALL, spaceLayout } from './space';

export type Kind = 'space' | 'clusters' | 'tree' | 'circle';
export const KINDS: readonly Depth[] = ['space', 'clusters', 'tree', 'circle'];
export const isKind = (d: Depth): d is Kind => KINDS.includes(d);
/** `r` : rayon des objets. `rings` : contour de chaque îlot, en x, y, z, rayon. `plates` : marches de la hiérarchie, en demi-largeur, y, z arrière, z avant */
export interface Arranged { p: Float32Array; r: number; rings: number[]; plates?: number[] }
/** `same` : liens à double sens. Deux égaux, un couple par exemple, sont au même niveau */
export interface Graph { n: number; out: number[][]; all: number[][]; same: [number, number][] }
type Stop = () => boolean;
const FI = Math.PI * (3 - Math.sqrt(5));
/** Au-delà, simuler chaque élément prendrait des minutes : les groupes se placent par leurs liens, leurs membres en couches régulières autour du plus lié */
const MASS = 15_000;
// Math.max(...liste) déborde la pile sur une très longue liste
const high = (l: Iterable<number>, from: number) => { let v = from; for (const x of l) if (x > v) v = x; return v; };
const low = (l: Iterable<number>, from: number) => { let v = from; for (const x of l) if (x < v) v = x; return v; };
/** Éléments rangés par groupe */
function gathered(of: number[]): Map<number, number[]> { const sets = new Map<number, number[]>(); of.forEach((c, i) => { const l = sets.get(c); if (l) l.push(i); else sets.set(c, [i]); }); return sets; }

/** Sens des liens comme dans ZN : un lien inversé part de son arrivée, un lien sans sens part de son origine */
export function graphOf(m: Model): Graph {
  const n = m.nodes.length, both: [number, number][] = [], down = new Set<number>(), out: Set<number>[] = Array.from({ length: n }, () => new Set()), all: Set<number>[] = Array.from({ length: n }, () => new Set());
  for (const l of m.links) { if (l.a === l.b) continue; const [a, b] = l.dir === 'backward' ? [l.b, l.a] : [l.a, l.b]; if (l.dir === 'both') both.push([a, b]); else down.add(a * n + b); out[a].add(b); all[a].add(b); all[b].add(a); }
  // Un dossier où tous les liens sont à double sens n'a pas d'autre ordre que celui de leur tracé
  const same = down.size ? both.filter(([a, b]) => !down.has(a * n + b) && !down.has(b * n + a)) : [];
  return { n, same, out: out.map((s) => [...s]), all: all.map((s) => [...s]) };
}

/** Communautés par la méthode de Louvain (Blondel et al., 2008), celle de ZN : chaque élément rejoint le groupe voisin auquel il tient le plus, puis les groupes fusionnent de même */
export function communities(g: Graph): number[] {
  let near = g.all.map((l) => new Map(l.map((j) => [j, 1]))), own = near.map(() => 0); const of = g.all.map((_, i) => i);
  for (let level = 0; level < 12; level++) {
    const n = near.length, deg = near.map((m, i) => own[i] + [...m.values()].reduce((s, v) => s + v, 0)), sum = [...deg], c = near.map((_, i) => i), total = deg.reduce((s, v) => s + v, 0); if (!total) break;
    let changed = false;
    for (let turn = 0, moved = true; moved && turn < 30; turn++) {
      moved = false;
      for (let i = 0; i < n; i++) {
        const to = new Map<number, number>(); for (const [j, w] of near[i]) to.set(c[j], (to.get(c[j]) ?? 0) + w);
        sum[c[i]] -= deg[i]; let best = c[i], top = (to.get(c[i]) ?? 0) - (sum[c[i]] * deg[i]) / total;
        for (const [k, w] of to) { const v = w - (sum[k] * deg[i]) / total; if (v > top + 1e-9) { top = v; best = k; } }
        sum[best] += deg[i]; if (best !== c[i]) { c[i] = best; moved = changed = true; }
      }
    }
    if (!changed) break;
    const id = new Map<number, number>(); for (const k of c) if (!id.has(k)) id.set(k, id.size);
    const next = Array.from({ length: id.size }, () => new Map<number, number>()), mine = Array(id.size).fill(0);
    near.forEach((m, i) => { const a = id.get(c[i])!; mine[a] += own[i]; for (const [j, w] of m) { const b = id.get(c[j])!; if (a === b) mine[a] += w; else next[a].set(b, (next[a].get(b) ?? 0) + w); } });
    for (let i = 0; i < of.length; i++) of[i] = id.get(c[of[i]])!; near = next; own = mine;
  }
  return of;
}

/** Réunit les égaux. On laisse séparés deux éléments dont l'un commande déjà l'autre par une suite de flèches */
export function teams(g: Graph): { of: number[]; sets: number[][]; out: number[][] } {
  const of = [...g.all.keys()], sets: number[][] = of.map((i) => [i]), equal = new Set(g.same.map(([a, b]) => a * g.n + b)), down = g.out.map((l, i) => l.filter((j) => !equal.has(i * g.n + j)));
  const leads = (a: number, b: number) => { const seen = new Set([a]), q = [a]; for (let k = 0; k < q.length; k++) for (const i of sets[q[k]]) for (const j of down[i]) { const t = of[j]; if (t === b) return true; if (!seen.has(t)) { seen.add(t); q.push(t); } } return false; };
  const check = g.same.length * g.n < 2e7;
  for (const [i, j] of g.same) { const a = of[i], b = of[j]; if (a === b || (check && (leads(a, b) || leads(b, a)))) continue; for (const k of sets[b]) of[k] = a; sets[a].push(...sets[b]); sets[b] = []; }
  const id = new Map<number, number>(), full: number[][] = []; sets.forEach((s, k) => { if (s.length) { id.set(k, full.length); full.push(s); } });
  const team = of.map((k) => id.get(k)!); return { of: team, sets: full, out: full.map((s, k) => [...new Set(s.flatMap((i) => down[i].map((j) => team[j])))].filter((t) => t !== k)) };
}
/** Rang de chaque élément : une flèche descend toujours, sauf celles qui ferment une boucle, et les égaux sont au même rang. `up` : parent dont l'élément dépend dans l'arbre, ou -1 */
export function ranks(g: Graph, t = teams(g)): { rank: number[]; up: number[] } {
  const { rank: tops } = order({ n: t.sets.length, out: t.out }), rank = t.of.map((k) => tops[k]), up = Array(g.n).fill(-1);
  g.out.forEach((l, i) => { for (const j of l) if (rank[i] < rank[j] && (up[j] < 0 || rank[i] > rank[up[j]])) up[j] = i; });
  for (const s of t.sets) { const p = s.find((i) => up[i] >= 0); if (p !== undefined) for (const i of s) if (up[i] < 0) up[i] = up[p]; }
  return { rank, up };
}
function order(g: { n: number; out: number[][] }): { rank: number[]; up: number[] } {
  const into = Array(g.n).fill(0); for (const l of g.out) for (const j of l) into[j]++;
  // On entre dans chaque ensemble par ses sources, puis par l'élément qui commande le plus
  const start = [...into.keys()].sort((a, b) => +(into[a] > 0) - +(into[b] > 0) || (g.out[b].length - into[b]) - (g.out[a].length - into[a]) || a - b);
  const state = new Uint8Array(g.n), order: number[] = [], back = new Set<string>();
  for (const s of start) {
    if (state[s]) continue; const stack: [number, number][] = [[s, 0]]; state[s] = 1;
    while (stack.length) {
      const top = stack[stack.length - 1], [i, k] = top; if (k >= g.out[i].length) { state[i] = 2; order.push(i); stack.pop(); continue; }
      top[1]++; const j = g.out[i][k]; if (state[j] === 1) back.add(`${i},${j}`); else if (!state[j]) { state[j] = 1; stack.push([j, 0]); }
    }
  }
  const rank = Array(g.n).fill(0), up = Array(g.n).fill(-1);
  for (const i of order.reverse()) for (const j of g.out[i]) if (!back.has(`${i},${j}`) && rank[i] + 1 > rank[j]) { rank[j] = rank[i] + 1; up[j] = i; }
  // Une source reste au-dessus de ce qu'elle désigne, sans remonter tout en haut
  for (const i of g.out.keys()) if (up[i] < 0 && g.out[i].length) { const low = Math.min(...g.out[i].filter((j) => !back.has(`${i},${j}`)).map((j) => rank[j])); if (isFinite(low)) rank[i] = Math.max(0, low - 1); }
  return { rank, up };
}

/** Écart au plus proche voisin, chez les plus serrés */
function spacing(p: Float32Array): number {
  const n = p.length / 3, step = Math.max(1, Math.floor(n / 300)), near: number[] = [];
  for (let i = 0; i < n; i += step) { let d = Infinity; for (let j = 0; j < n; j++) if (j !== i) d = Math.min(d, (p[i * 3] - p[j * 3]) ** 2 + (p[i * 3 + 1] - p[j * 3 + 1]) ** 2 + (p[i * 3 + 2] - p[j * 3 + 2]) ** 2); near.push(Math.sqrt(d)); }
  near.sort((a, b) => a - b); return near[Math.floor(near.length * 0.08)] || 0.15;
}
/** Met la forme à l'échelle de la scène : une boule en volume, le mur de ZN à plat */
function fit(p: Float32Array, flat: boolean, rings: number[] = [], wide = BALL * 1.15, high = BALL): Arranged {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], see = (v: ArrayLike<number>, at: number, r: number) => { for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], v[at + k] - r); hi[k] = Math.max(hi[k], v[at + k] + r); } };
  for (let i = 0; i < p.length; i += 3) see(p, i, 0); for (let i = 0; i < rings.length; i += 4) see(rings, i, rings[i + 3]);
  const mid = lo.map((v, k) => (v + hi[k]) / 2), size = hi.map((v, k) => Math.max(1e-6, v - lo[k])), s = flat ? Math.min(WALL_W / size[0], WALL_H / size[1]) : Math.min((2 * wide) / Math.max(size[0], size[2]), (2 * high) / size[1]);
  const k = Math.min(s, 0.45 / Math.max(1e-6, spacing(p)));
  const out = p.map((v, i) => (v - mid[i % 3]) * k), n = p.length / 3;
  return { p: out, rings: rings.map((v, i) => (i % 4 === 3 ? v * k : (v - mid[i % 4]) * k)), r: Math.max(n > MASS ? 0.0025 : 0.005, Math.min(0.075, spacing(out) * 0.36, flat ? 0.3 / Math.sqrt(n) + 0.02 : 1)) };
}

async function relax(sim: any, ticks: number, stop: Stop): Promise<boolean> {
  sim.stop().alphaDecay(1 - 0.001 ** (1 / ticks));
  for (let i = 0, t = performance.now(); i < ticks; i++) { sim.tick(); if (performance.now() - t > 24) { await new Promise((ok) => setTimeout(ok)); if (stop()) return false; t = performance.now(); } }
  return true;
}
/** Force à plat : les liens rapprochent, le reste s'écarte */
async function forceFlat(m: Model, g: Graph, stop: Stop): Promise<Arranged | null> {
  const N = g.n, size = 34 * Math.sqrt(N), pts = m.nodes.map((_, i) => { const r = size * 0.5 * Math.sqrt((i + 0.5) / N); return { x: Math.cos(i * FI) * r * 1.5, y: Math.sin(i * FI) * r }; });
  const sim = forceSimulation(pts, 2).force('link', forceLink(pairs(g)).distance(42)).force('charge', forceManyBody().strength(-130).theta(N > 2000 ? 1.3 : 0.9).distanceMax(size * 2)).force('x', forceX(0).strength(0.035)).force('y', forceY(0).strength(0.075)).force('hit', forceCollide(16));
  if (!(await relax(sim, N > 5000 ? 60 : N > 1500 ? 120 : 300, stop))) return null;
  return fit(Float32Array.from(pts.flatMap((p) => [p.x, p.y, 0])), true);
}
const pairs = (g: Graph) => g.out.flatMap((l, i) => l.map((j) => ({ source: i, target: j })));

/** Clusters : un îlot par communauté, éléments isolés rangés ensemble */
async function islands(g: Graph, flat: boolean, stop: Stop, outline = true): Promise<Arranged | null> {
  const of = communities(g), sets = gathered(of);
  const groups = [...sets.values()].filter((s) => s.length > 1).sort((a, b) => b.length - a.length), alone = [...sets.values()].filter((s) => s.length < 2).flat(), dims = flat ? 2 : 3;
  const at: number[][] = Array(g.n), pack = (n: number) => 14 * (flat ? Math.sqrt(n) : Math.cbrt(n)) + 6, home = new Int32Array(g.n).fill(-1); groups.forEach((s, k) => s.forEach((i) => { home[i] = k; }));
  for (const [k, ids] of groups.entries()) {
    if (g.n > MASS) {
      const s = pack(ids.length) / (flat ? Math.sqrt(ids.length) : Math.cbrt(ids.length)); [...ids].sort((a, b) => g.all[b].length - g.all[a].length || a - b).forEach((i, q) => {
        const r = (flat ? Math.sqrt(q) : Math.cbrt(q)) * s, z = flat ? 0 : 1 - 2 * ((q * 0.618034) % 1), c = Math.sqrt(1 - z * z); at[i] = [Math.cos(q * FI) * r * c, Math.sin(q * FI) * r * c, z * r]; });
      continue;
    }
    const idx = new Map(ids.map((i, q) => [i, q])), pts = ids.map((_, q) => { const r = 12 * Math.sqrt(q + 0.5); return { x: Math.cos(q * FI) * r, y: Math.sin(q * FI) * r, z: flat ? 0 : ((q * 0.618034) % 1 - 0.5) * r }; });
    const sim = forceSimulation(pts, dims).force('link', forceLink(ids.flatMap((i) => g.out[i].filter((j) => home[j] === k).map((j) => ({ source: idx.get(i), target: idx.get(j) })))).distance(26)).force('charge', forceManyBody().strength(-60).theta(1)).force('x', forceX(0).strength(0.09)).force('y', forceY(0).strength(0.09));
    if (!flat) sim.force('z', forceZ(0).strength(0.09));
    if (!(await relax(sim, ids.length > 1500 ? 70 : g.n > 3000 ? 90 : 180, stop))) return null;
    const c = ['x', 'y', 'z'].map((a) => pts.reduce((s, p: any) => s + (p[a] ?? 0), 0) / pts.length), far = high(pts.map((p) => Math.hypot(p.x - c[0], p.y - c[1], (p.z ?? 0) - c[2])), 1e-6), s = pack(ids.length) / far;
    ids.forEach((i, q) => { at[i] = [(pts[q].x - c[0]) * s, (pts[q].y - c[1]) * s, flat ? 0 : ((pts[q].z ?? 0) - c[2]) * s]; });
  }
  // Les îlots liés se rapprochent, sans jamais se toucher
  const tie = new Map<string, number>(); g.out.forEach((l, i) => l.forEach((j) => { const a = home[i], b = home[j]; if (a >= 0 && b >= 0 && a !== b) { const q = a < b ? `${a},${b}` : `${b},${a}`; tie.set(q, (tie.get(q) ?? 0) + 1); } }));
  const rad = groups.map((s) => pack(s.length) + 9), big = Math.sqrt(rad.reduce((s, r) => s + r * r, 0)), pts = groups.map((_, k) => { const r = big * Math.sqrt((k + 0.2) / groups.length); return { x: Math.cos(k * FI) * r * 1.3, y: Math.sin(k * FI) * r * 0.8, z: flat ? 0 : ((k * 0.618034) % 1 - 0.5) * r }; });
  const sim = forceSimulation(pts, dims).force('link', forceLink([...tie].map(([q, w]) => { const [a, b] = q.split(',').map(Number); return { source: a, target: b, w, d: rad[a] + rad[b] + 10 }; })).distance((l: any) => l.d).strength((l: any) => Math.min(0.6, 0.15 * l.w)))
    .force('hit', forceCollide((_: any, k: number) => rad[k] + 4).strength(1).iterations(3)).force('x', forceX(0).strength(0.05)).force('y', forceY(0).strength(flat ? 0.1 : 0.07));
  if (!flat) sim.force('z', forceZ(0).strength(0.06)); if (!(await relax(sim, groups.length > 2000 ? 40 : groups.length > 600 ? 100 : 300, stop))) return null;
  const rings: number[] = []; groups.forEach((ids, k) => { const o = pts[k]; ids.forEach((i) => { at[i] = [at[i][0] + o.x, at[i][1] + o.y, at[i][2] + (o.z ?? 0)]; }); if (outline && k < 400) rings.push(o.x, o.y, o.z ?? 0, rad[k]); });
  // Isolés : une grille sous les îlots
  if (alone.length) {
    const base = low(pts.map((p, k) => p.y - rad[k]), 0), cols = Math.max(1, Math.ceil(Math.sqrt(alone.length * (flat ? 5 : 1.5)))), gap = 24;
    alone.forEach((i, q) => { const col = q % cols, row = Math.floor(q / cols), x = (col - (Math.min(cols, alone.length - row * cols) - 1) / 2) * gap; at[i] = flat ? [x, base - 24 - row * gap, 0] : [x, base - 20, (row - (Math.ceil(alone.length / cols) - 1) / 2) * gap]; });
  }
  return fit(Float32Array.from(at.flat()), flat, rings);
}

/** Colonne et niveau de chaque élément lié, par dagre comme dans ZN. Les égaux y forment un seul bloc, côte à côte. L'unité est la largeur d'une place */
function columns(g: Graph): { x: number[]; level: number[] } {
  const t = teams(g), { rank } = order({ n: t.sets.length, out: t.out }), d = new dagre.graphlib.Graph(), W = 62, x = Array(g.n).fill(0), level = Array(g.n).fill(-1);
  d.setGraph({ rankdir: 'TB', nodesep: 44, ranksep: 62, edgesep: 10, ranker: g.n > 200 ? 'tight-tree' : 'network-simplex' }); d.setDefaultEdgeLabel(() => ({}));
  // Au milieu du bloc, celui qui a le plus d'égaux ; les autres de part et d'autre
  const deg = Array(g.n).fill(0); for (const [a, b] of g.same) { deg[a]++; deg[b]++; }
  const sets = t.sets.map((s) => { const l: number[] = []; [...s].sort((a, b) => deg[b] - deg[a] || a - b).forEach((i, k) => (k % 2 ? l.push(i) : l.unshift(i))); return l; }), used = sets.map((s) => g.all[s[0]].length > 0);
  sets.forEach((s, k) => { if (used[k]) d.setNode(String(k), { width: s.length * W - 22, height: 40 }); });
  // Les boucles sont coupées au même endroit que pour les rangs
  t.out.forEach((l, a) => { for (const b of l) if (rank[a] <= rank[b]) d.setEdge(String(a), String(b)); else d.setEdge(String(b), String(a)); });
  dagre.layout(d); const ys = [...new Set(sets.flatMap((_, k) => (used[k] ? [Math.round(d.node(String(k)).y)] : [])))].sort((a, b) => a - b), at = new Map(ys.map((y, k) => [y, k]));
  // Dans un bloc, chacun se met du côté de ses parents
  const mid = (i: number) => { const p = g.all[i].filter((j) => t.of[j] !== t.of[i]).map((j) => d.node(String(t.of[j])).x); return p.length ? p.reduce((s, v) => s + v, 0) / p.length : null; };
  sets.forEach((s, k) => {
    if (!used[k]) return; const c = d.node(String(k)); if (s.length === 2) { const [a, b] = s.map(mid); if ((a ?? c.x) > (b ?? c.x)) s.reverse(); }
    s.forEach((i, q) => { x[i] = c.x / W + q - (s.length - 1) / 2; level[i] = at.get(Math.round(c.y))!; });
  });
  return { x, level };
}
const linked = (g: Graph) => [...g.all.keys()].filter((i) => g.all[i].length);
/** Hiérarchique à plat. Un étage trop large, ou un très grand dossier, passe à l'arbre replié */
export function layers(g: Graph): Arranged {
  const ids = linked(g); if (!ids.length || g.n > 500) return tree(g);
  const { x, level } = columns(g), xs = ids.map((i) => x[i]), x0 = Math.min(...xs), x1 = Math.max(...xs), H = Math.max(1.65, Math.min(3.2, ((x1 - x0) * WALL_H) / WALL_W / Math.max(1, ...level))), foot = -Math.max(...level) * H; if (x1 - x0 > 9 * Math.max(2, -foot)) return tree(g);
  const at = x.map((v, i) => [v, -level[i] * H, 0]), alone = [...g.all.keys()].filter((i) => !g.all[i].length), cols = Math.max(4, Math.floor(x1 - x0));
  alone.forEach((i, k) => { const row = Math.floor(k / cols), c = Math.min(cols, alone.length - row * cols); at[i] = [(x0 + x1) / 2 + (k % cols) - (c - 1) / 2, foot - 1.3 - row * 0.9, 0]; });
  const a = fit(Float32Array.from(at.flat()), true); return { ...a, r: a.r * 0.85 };
}
/** Hiérarchique en volume : un escalier vu de face. Chaque niveau occupe une marche, plus basse et plus proche que la précédente, si bien qu'aucun ne cache l'autre */
export function stairs(g: Graph): Arranged {
  const ids = linked(g), alone = [...g.all.keys()].filter((i) => !g.all[i].length); let x: number[], level: number[];
  if (g.n <= 500 && ids.length) ({ x, level } = columns(g)); else { level = ranks(g).rank; x = [...level.keys()].map((i) => i); const { p, r } = tree(g); x = x.map((i) => p[i * 3] / (r * 2.8)); }
  const t = teams(g), L0 = ids.length ? high(ids.map((i) => level[i]), 0) + 1 : 0, steps: number[][] = Array.from({ length: L0 + +(alone.length > 0) }, () => []); for (const i of ids) steps[level[i]].push(i); if (alone.length) steps[L0] = alone;
  const most = Math.max(1, ...steps.map((s) => s.length)), wide = Math.max(24, Math.ceil(Math.sqrt(most * 4))), xs = ids.map((i) => x[i]), x0 = xs.reduce((a, b) => Math.min(a, b), Infinity), x1 = xs.reduce((a, b) => Math.max(a, b), -Infinity), k = Math.min(1, wide / Math.max(1, x1 - x0));
  alone.forEach((i, q) => { x[i] = ids.length ? (x0 + x1) / 2 + ((q + 0.5) / alone.length - 0.5) * Math.min(wide, alone.length) / k : q; });
  const col = Array(g.n).fill(0), row = Array(g.n).fill(0), deep = steps.map((s) => Math.ceil(s.length / wide));
  steps.forEach((s, l) => { s.sort((a, b) => x[a] - x[b] || a - b); s.forEach((i, q) => { row[i] = q % deep[l]; }); for (let r = 0; r < deep[l]; r++) { const line = s.filter((_, q) => q % deep[l] === r); settle(line.map((i) => x[i] * k), (q) => (t.of[line[q]] === t.of[line[q - 1]] ? 1 : 1.4)).forEach((v, q) => { col[line[q]] = v; }); } });
  let a = Infinity, b = -Infinity; for (const v of col) { a = Math.min(a, v); b = Math.max(b, v); }
  const n = steps.length, u = Math.min(0.24, 3.3 / Math.max(1, b - a)), h = Math.min(0.42, 1.9 / Math.max(1, n - 1)), dz = Math.min(0.26, 1.3 / Math.max(1, n)), r = Math.max(0.005, Math.min(0.07, u * 0.31, h * 0.2)), p = new Float32Array(g.n * 3), plates: number[] = [], half = ((b - a) / 2) * u + Math.max(u * 0.7, r * 2);
  steps.forEach((s, l) => {
    const y = (n - 1) * h * 0.5 - l * h, z = (l - (n - 1) / 2) * dz; for (const i of s) p.set([(col[i] - (a + b) / 2) * u, y + row[i] * u * 0.35, z - row[i] * u * 1.1], i * 3);
    plates.push(half, y - r * 1.25, z - (deep[l] - 1) * u * 1.1 - Math.min(dz * 0.45, r * 2.2), z + Math.min(dz * 0.45, r * 2.2));
  });
  return { p, r, rings: [], plates };
}
/** Au plus près des places voulues, déjà triées. `gap` : écart minimal avec la précédente */
function settle(want: number[], gap: (i: number) => number): number[] {
  const off = [0]; for (let i = 1; i < want.length; i++) off[i] = off[i - 1] + gap(i);
  const blocks: { s: number; n: number }[] = []; want.forEach((v, i) => { let b = { s: v - off[i], n: 1 }; while (blocks.length && blocks[blocks.length - 1].s / blocks[blocks.length - 1].n > b.s / b.n) { const c = blocks.pop()!; b = { s: b.s + c.s, n: b.n + c.n }; } blocks.push(b); });
  let i = 0; return blocks.flatMap((b) => Array.from({ length: b.n }, () => b.s / b.n + off[i++]));
}

/** Arbre à plat : chaque élément au-dessus du milieu de ses enfants, les feuilles en trop passent à la ligne */
export function tree(g: Graph): Arranged {
  const { rank, up } = ranks(g), kids: number[][] = Array.from({ length: g.n }, () => []), roots: number[] = [], alone: number[] = [];
  up.forEach((p, i) => { if (p >= 0) kids[p].push(i); else if (g.all[i].length) roots.push(i); else alone.push(i); });
  const at: number[][] = Array.from({ length: g.n }, () => [0, 0, 0]), line = [...roots]; for (let k = 0; k < line.length; k++) line.push(...kids[line[k]]);
  const deep = high(rank, 0), LINE = 8;
  const leaf = (i: number) => !kids[i].length, wrap = (i: number) => { const l = kids[i].filter(leaf); return l.length > LINE ? l : []; };
  const rows = new Map<number, number>(); for (const i of line) { const w = wrap(i); if (w.length) { const c = Math.ceil(Math.sqrt(w.length * 2.5)), r = rank[i] + 1; rows.set(r, Math.max(rows.get(r) ?? 1, Math.ceil(w.length / c))); } }
  const Y: number[] = [0]; for (let r = 1; r <= deep + 1; r++) Y[r] = Y[r - 1] - 1.7 - ((rows.get(r - 1) ?? 1) - 1) * 0.95;
  const width = new Float64Array(g.n); for (const i of [...line].reverse()) { const w = wrap(i), rest = kids[i].filter((k) => !w.includes(k)); width[i] = Math.max(1, rest.reduce((s, k) => s + width[k], 0) + (w.length ? Math.ceil(Math.sqrt(w.length * 2.5)) + 0.4 : 0)); }
  const lay = (ids: number[], left: number) => { let x = left; for (const i of ids) { at[i] = [x + width[i] / 2, Y[rank[i]], 0]; x += width[i]; } return x; };
  let total = lay(roots, 0);
  for (const i of line) { if (!kids[i].length) continue; const w = wrap(i), rest = kids[i].filter((k) => !w.includes(k)), used = rest.reduce((s, k) => s + width[k], 0) + (w.length ? Math.ceil(Math.sqrt(w.length * 2.5)) + 0.4 : 0), x = lay(rest, at[i][0] - used / 2), c = Math.ceil(Math.sqrt(w.length * 2.5)); w.forEach((k, q) => { at[k] = [x + 0.7 + (q % c), Y[rank[k]] - Math.floor(q / c) * 0.95, 0]; }); }
  const cols = Math.max(4, Math.min(alone.length, Math.ceil(total || 6), Math.max(12, Math.ceil(Math.sqrt(alone.length * 4))))), y = roots.length ? Y[deep + 1] - 0.3 : 0; total = Math.max(total, 1);
  alone.forEach((i, k) => { const row = Math.floor(k / cols), n = Math.min(cols, alone.length - row * cols); at[i] = [total / 2 + (k % cols) - (n - 1) / 2, y - row, 0]; });
  return fit(Float32Array.from(at.flat()), true);
}

/** Circulaire : les éléments liés se suivent sur le cercle, pour que les liens se croisent moins. En volume, plus un élément a de liens, plus il avance ; un grand dossier fait plusieurs cercles */
export function circle(g: Graph, flat: boolean): Arranged {
  const of = communities(g), seen = new Uint8Array(g.n), line: number[] = [], sets = gathered(of);
  const deg = g.all.map((l) => l.length), walk = (s: number, c: number) => { const q = [s]; seen[s] = 1; for (let k = 0; k < q.length; k++) for (const j of [...g.all[q[k]]].sort((a, b) => deg[a] - deg[b] || a - b)) if (!seen[j] && of[j] === c) { seen[j] = 1; q.push(j); } line.push(...q); };
  for (const [c, ids] of [...sets].sort((a, b) => +(a[1].length < 2) - +(b[1].length < 2) || b[1].length - a[1].length)) for (const i of [...ids].sort((a, b) => deg[a] - deg[b] || a - b)) if (!seen[i]) walk(i, c);
  // Permuter deux voisins du cercle quand cela raccourcit leurs liens
  const n = g.n, pos = Array(n).fill(0); line.forEach((i, k) => { pos[i] = k; });
  if (n <= 3000) for (let turn = 0, moved = true; moved && turn < 40; turn++) {
    moved = false; const d = (a: number, b: number) => { const v = Math.abs(a - b); return Math.min(v, n - v); };
    for (let k = 0; k < n; k++) for (const hop of [1, 2]) { const q = (k + hop) % n, a = line[k], b = line[q]; if (a === b) continue; let gain = 0; for (const j of g.all[a]) if (j !== b) gain += d(pos[j], k) - d(pos[j], q); for (const j of g.all[b]) if (j !== a) gain += d(pos[j], q) - d(pos[j], k); if (gain > 0) { line[k] = b; line[q] = a; pos[a] = q; pos[b] = k; moved = true; } }
  }
  const p = new Float32Array(n * 3), top = high(deg, 1), per = 90, laps = flat ? Math.ceil((Math.sqrt(1 + n / 60) - 1) / 0.75 + 1e-6) : Math.max(1, Math.ceil(n / per));
  if (n > (flat ? 160 : 120) && !flat) line.forEach((i, k) => { const a = Math.PI / 2 - (k / (n / laps)) * 2 * Math.PI; p.set([Math.cos(a), Math.sin(a), 0.9 - (k / n) * 1.8], i * 3); });
  else if (n > 160) { let k = 0; const total = Array.from({ length: laps }, (_, l) => 1 + l * 0.35).reduce((s, v) => s + v, 0); for (let l = 0; l < laps; l++) { const r = 1 + l * 0.35, c = l === laps - 1 ? n - k : Math.round((n * r) / total); for (let q = 0; q < c && k < n; q++, k++) { const a = Math.PI / 2 - (q / c) * 2 * Math.PI; p.set([Math.cos(a) * r * 1.5, Math.sin(a) * r, 0], line[k] * 3); } } }
  else line.forEach((i, k) => { const a = Math.PI / 2 - (k / n) * 2 * Math.PI; p.set([Math.cos(a) * (flat ? 1.5 : 1.15), Math.sin(a), flat ? 0 : (deg[i] / top) * 0.9 - 0.3], i * 3); });
  return fit(p, flat, [], BALL, BALL * 0.8);
}

export async function arrange(m: Model, kind: Kind, flat: boolean, stop: Stop = () => false): Promise<Arranged | null> {
  if (kind === 'space' && !flat && m.nodes.length <= MASS) { const p = await spaceLayout(m, stop); return p && { p, r: Math.min(0.075, Math.cbrt(6 / Math.max(1, m.nodes.length)) * 0.11), rings: [] }; }
  const g = graphOf(m); return kind === 'space' ? (g.n > MASS ? islands(g, flat, stop, false) : forceFlat(m, g, stop)) : kind === 'clusters' ? islands(g, flat, stop) : kind === 'tree' ? (flat ? layers(g) : stairs(g)) : circle(g, flat);
}
