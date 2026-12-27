/** Navigation dans le temps, avec les règles de ZeroNeurone : seuls comptent les faits datés, un lien actif garde ses deux bouts visibles. */
import { endOfDate, startOfDay, type Lnk, type Model } from './model';
import { shown } from './layout';

/** `until` : tout ce qui est arrivé jusqu'à la date. `at` : ce qui a cours à la date, le reste en retrait. `span` : entre deux dates.
 *  `a` et `b` sont des rangs de dates ; un demi-rang tombe entre deux dates, là où rien ne commence ni ne finit */
export type Kind = 'until' | 'at' | 'span';
export interface When { on: boolean; kind: Kind; a: number; b: number; undated: boolean }
export const OUT = 0, ACTIVE = 1, UNDATED = 2;
/** Lien allumé : par sa propre période ou parce que ses deux bouts le sont ; à moitié si un seul bout l'est */
export const HALF = 1, FULL = 2;
export interface Slice {
  node: Uint8Array; link: Uint8Array; from: number; until: number; undated: boolean;
  /** Ce qui a lieu au moment choisi */
  glow: { node: Uint8Array; occ: Uint8Array; link: Uint8Array };
  /** Hors de sa période, un objet s'atténue sans disparaître */
  keep: boolean;
}

/** Les dates distinctes du dossier, à la minute */
const BINS = [600_000, 3_600_000, 6 * 3_600_000, 86_400_000, 7 * 86_400_000, 30 * 86_400_000, 365 * 86_400_000], STEPS = 400;
/** Largeur d'un pas quand les dates sont trop nombreuses pour être parcourues une à une ; 0 sinon */
export const binOf = (steps: number[]) => (steps.length > 1 && (steps as Steps).bin) || 0;
type Steps = number[] & { bin?: number };
export function stepsOf(m: Model, props: boolean): number[] {
  const t = new Set<number>(), add = (ms: number) => t.add(Math.floor(ms / 60_000) * 60_000);
  for (const o of m.occs) if (shown(o, props)) { add(o.start); if (o.hasEnd) add(o.end); }
  for (const l of m.links) { if (l.start !== null) add(l.start); if (l.end !== null) add(l.end); if (l.times) for (const x of l.times) add(x); }
  const all = [...t].sort((a, b) => a - b); if (all.length <= STEPS) return all;
  const bin = BINS.find((b) => (all[all.length - 1] - all[0]) / b <= STEPS) ?? (all[all.length - 1] - all[0]) / STEPS, from = bin <= 86_400_000 ? startOfDay(all[0], m.timeZone) : all[0];
  // Un pas par tranche où il se passe quelque chose
  const out: Steps = [...new Set(all.map((v) => from + Math.floor((v - from) / bin) * bin))]; out.bin = bin; return out;
}
/** Instant d'un rang, entier ou non */
export function timeAt(steps: number[], k: number): number { const i = Math.floor(k), f = k - i; return f ? steps[i] + (steps[i + 1] - steps[i]) * f : steps[i]; }

/** Un trait qui réunit plusieurs appels n'a cours qu'au moment de l'un d'eux */
function during(l: Lnk, from: number, until: number): boolean {
  if (l.start! > until || (l.until ?? Infinity) < from) return false; const t = l.times; if (!t) return true; const wide = l.precision === 'day' ? 86_399_999 : 59_999;
  let lo = 0, hi = t.length; while (lo < hi) { const c = (lo + hi) >> 1; if (t[c] + wide < from) lo = c + 1; else hi = c; } return lo < t.length && t[lo] <= until;
}
export function slice(m: Model, steps: number[], w: When, props: boolean): Slice {
  const now = timeAt(steps, w.b), bin = binOf(steps), until = bin ? now + bin - 1 : Number.isInteger(w.b) ? endOfDate(now, m.timeZone) : now, from = w.kind === 'until' ? -Infinity : w.kind === 'span' ? timeAt(steps, w.a) : now, since = w.kind === 'span' ? from : now;
  const node = new Uint8Array(m.nodes.length).fill(UNDATED), link = new Uint8Array(m.links.length).fill(UNDATED);
  const glow = { node: new Uint8Array(m.nodes.length), occ: new Uint8Array(m.occs.length), link: new Uint8Array(m.links.length) };
  for (const o of m.occs) if (shown(o, props)) {
    if (o.start <= until && o.end >= from) node[o.node] = ACTIVE; else if (node[o.node] === UNDATED) node[o.node] = OUT;
    if (o.start <= until && o.end >= since) glow.occ[o.i] = glow.node[o.node] = 1;
  }
  for (const l of m.links) {
    // Sans date propre, un lien suit les événements de ses deux bouts
    if (l.start === null) { glow.link[l.i] = glow.node[l.a] + glow.node[l.b]; continue; }
    link[l.i] = during(l, from, until) ? ACTIVE : OUT;
    if (during(l, since, until)) glow.link[l.i] = FULL;
    for (const n of [l.a, l.b]) if (link[l.i] === ACTIVE) node[n] = ACTIVE; else if (node[n] === UNDATED) node[n] = OUT;
  }
  return { node, link, from, until, undated: w.undated, glow, keep: w.kind === 'at' };
}
