/** Calcul des dispositions hors de la page : elle reste fluide pendant ce temps */
import { arrange } from './arrange';
import { DIR, type Job } from './job';
import type { Model } from './model';

onmessage = async (e: MessageEvent<Job>) => {
  const { kind, flat, n, xy, links } = e.data, nodes = Array.from({ length: n }, (_, i) => ({ i, x: xy[i * 2], y: xy[i * 2 + 1] })), list: unknown[] = [];
  for (let k = 0; k < links.length; k += 3) list.push({ i: k / 3, a: links[k], b: links[k + 1], dir: DIR[links[k + 2]] });
  const a = await arrange({ nodes, links: list } as unknown as Model, kind, flat); (self as unknown as Worker).postMessage(a, a ? [a.p.buffer] : []);
};
