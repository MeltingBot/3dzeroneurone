/** Ce que la page envoie au calcul des dispositions, en tableaux compacts */
import type { Kind } from './arrange';
import type { Model } from './model';

export interface Job { kind: Kind; flat: boolean; n: number; xy: Float32Array; links: Int32Array }
export const DIR = ['forward', 'backward', 'both', 'none'] as const;
export function jobOf(m: Model, kind: Kind, flat: boolean): Job {
  const xy = new Float32Array(m.nodes.length * 2), links = new Int32Array(m.links.length * 3);
  for (const n of m.nodes) { xy[n.i * 2] = n.x; xy[n.i * 2 + 1] = n.y; } for (const l of m.links) { links[l.i * 3] = l.a; links[l.i * 3 + 1] = l.b; links[l.i * 3 + 2] = DIR.indexOf(l.dir); }
  return { kind, flat, n: m.nodes.length, xy, links };
}
