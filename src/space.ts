/** Disposition en volume : les liens rapprochent, tout le reste s'écarte. Toujours la même pour un même dossier. */
import { forceLink, forceManyBody, forceSimulation, forceX, forceY, forceZ } from 'd3-force-3d';
import type { Model } from './model';

export const BALL = 1.15;
/** Calcul par tranches pour ne pas figer la page. null si `stop` le demande. */
export async function spaceLayout(m: Model, stop: () => boolean = () => false): Promise<Float32Array | null> {
  const N = m.nodes.length; let cx = 0, cy = 0, spread = 1;
  for (const n of m.nodes) { cx += n.x / N; cy += n.y / N; }
  for (const n of m.nodes) spread = Math.max(spread, Math.abs(n.x - cx), Math.abs(n.y - cy));
  const size = 30 * Math.cbrt(N);
  // Départ depuis le canevas de ZN, pour garder un air de famille. La profondeur vient d'une suite fixe, sans hasard
  const pts = m.nodes.map((n, i) => ({ x: ((n.x - cx) / spread) * size, y: (-(n.y - cy) / spread) * size, z: (((i * 0.618034) % 1) * 2 - 1) * size }));
  const pull = N > 2000 ? 0.08 : 0.05;
  const sim = forceSimulation(pts, 3).stop()
    .force('link', forceLink(m.links.filter((l) => l.a !== l.b).map((l) => ({ source: l.a, target: l.b }))).distance(30))
    .force('charge', forceManyBody().strength(-70).theta(N > 2000 ? 1.3 : 0.9).distanceMax(size * 4))
    .force('x', forceX(0).strength(pull)).force('y', forceY(0).strength(pull)).force('z', forceZ(0).strength(pull));
  const ticks = N > 5000 ? 60 : N > 1500 ? 120 : 300; sim.alphaDecay(1 - 0.001 ** (1 / ticks));
  for (let i = 0, t = performance.now(); i < ticks; i++) {
    sim.tick();
    if (performance.now() - t > 24) { await new Promise((ok) => setTimeout(ok)); if (stop()) return null; t = performance.now(); }
  }
  // Mise à l'échelle sur 97 % des éléments : un isolé lointain ne doit pas écraser le reste
  const d = pts.map((p) => Math.hypot(p.x, p.y, p.z)).sort((a, b) => a - b), k = BALL / Math.max(1e-6, d[Math.floor((N - 1) * 0.97)]);
  const out = new Float32Array(N * 3);
  pts.forEach((p, i) => { const r = Math.hypot(p.x, p.y, p.z) * k, f = r > BALL * 1.2 ? (BALL * 1.2) / r : 1; out.set([p.x * k * f, p.y * k * f, p.z * k * f], i * 3); });
  return out;
}
