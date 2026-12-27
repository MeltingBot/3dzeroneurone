/** Les mains dessinées : dans la scène, sur l'image de la webcam et dans le guide des gestes. */
import type { HandState, Pt } from './gestures';

const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];
const PALM = [0, 1, 5, 9, 13, 17];

function draw(g: CanvasRenderingContext2D, p: Pt[], ink: string, accent: string, width: number, pinched: boolean) {
  g.lineCap = g.lineJoin = 'round'; g.lineWidth = width; g.strokeStyle = g.fillStyle = ink;
  const base = g.globalAlpha; g.globalAlpha = base * 0.18; g.beginPath(); PALM.forEach((i, k) => (k ? g.lineTo(p[i].x, p[i].y) : g.moveTo(p[i].x, p[i].y))); g.fill(); g.globalAlpha = base;
  g.beginPath(); for (const [a, b] of BONES) { g.moveTo(p[a].x, p[a].y); g.lineTo(p[b].x, p[b].y); } g.stroke();
  // Pouce et index : le curseur est entre les deux
  g.fillStyle = accent; for (const i of [4, 8]) { g.beginPath(); g.arc(p[i].x, p[i].y, width * (pinched ? 2.2 : 1.6), 0, 7); g.fill(); }
}
function fit(c: HTMLCanvasElement, w: number, h: number) {
  const r = Math.min(devicePixelRatio, 2), W = Math.round(w * r), H = Math.round(h * r);
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  const g = c.getContext('2d')!; g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h); return g;
}
const colors = () => { const s = getComputedStyle(document.documentElement); return { ink: s.getPropertyValue('--ink').trim(), accent: s.getPropertyValue('--accent').trim() }; };

/** Repères à l'écran : le milieu entre pouce et index tombe sur le curseur, là où la pince se ferme */
export function onScreen(h: HandState, w: number, height: number): Pt[] {
  const mx = (h.pts[4].x + h.pts[8].x) / 2, my = (h.pts[4].y + h.pts[8].y) / 2, k = Math.min(height * 0.9, 110 / Math.max(h.palm, 1e-3));
  return h.pts.map((p) => ({ x: h.x * w + (p.x - mx) * k, y: h.y * height + (p.y - my) * k }));
}
export function drawScene(c: HTMLCanvasElement, hands: HandState[], active = false) {
  const g = fit(c, innerWidth, innerHeight), { ink, accent } = colors();
  for (const h of hands) { g.globalAlpha = 0.6; draw(g, onScreen(h, innerWidth, innerHeight), h.held ? accent : ink, accent, 3, h.held); }
  // Le cadre tenu entre les deux L
  const [a, b] = hands.filter((h) => h.pose === 'frame');
  if (a && b) { const x = Math.min(a.x, b.x) * innerWidth, y = Math.min(a.y, b.y) * innerHeight; g.globalAlpha = 0.9; g.strokeStyle = accent; g.lineWidth = active ? 3 : 1.5; g.setLineDash(active ? [] : [8, 6]); g.strokeRect(x, y, Math.abs(a.x - b.x) * innerWidth, Math.max(24, Math.abs(a.y - b.y) * innerHeight)); g.setLineDash([]); }
  g.globalAlpha = 1;
}
/** Sur l'image de la webcam : les repères et le cadre où la main pilote le curseur */
export function drawCamera(c: HTMLCanvasElement, hands: HandState[], aspect: number, zone: { x0: number; x1: number; y0: number; y1: number }) {
  const w = c.clientWidth, h = c.clientHeight, g = fit(c, w, h), { accent } = colors();
  g.strokeStyle = '#fff'; g.globalAlpha = 0.8; g.lineWidth = 1; g.setLineDash([4, 3]); g.strokeRect(zone.x0 * w, zone.y0 * h, (zone.x1 - zone.x0) * w, (zone.y1 - zone.y0) * h); g.setLineDash([]); g.globalAlpha = 1;
  for (const s of hands) draw(g, s.pts.map((p) => ({ x: (p.x / aspect) * w, y: p.y * h })), s.held ? accent : '#fff', accent, 1.5, s.held);
}

type Sample = 'open' | 'pinch' | 'fist' | 'frame';
/** Main droite type dans chaque posture */
export function sample(kind: Sample): Pt[] {
  const p = [[50, 96], [34, 86], [22, 72], [14, 58], [6, 46], [34, 52], [29, 34], [26, 22], [24, 11], [47, 48], [46, 28], [45, 15], [45, 4], [60, 51], [62, 33], [64, 21], [65, 11], [72, 58], [78, 44], [82, 35], [85, 27]].map(([x, y]) => ({ x, y }));
  const set = (l: number[][]) => l.forEach(([i, x, y]) => (p[i] = { x, y }));
  if (kind === 'pinch') set([[2, 22, 74], [3, 14, 62], [4, 10, 46], [6, 24, 34], [7, 13, 33], [8, 9, 43]]);
  if (kind === 'fist' || kind === 'frame') set([[10, 46, 34], [11, 47, 50], [12, 48, 61], [14, 61, 38], [15, 60, 52], [16, 59, 62], [18, 74, 46], [19, 72, 57], [20, 69, 65]]);
  if (kind === 'fist') set([[2, 26, 74], [3, 34, 66], [4, 48, 66], [6, 31, 38], [7, 34, 52], [8, 37, 62]]);
  if (kind === 'frame') set([[2, 20, 76], [3, 8, 70], [4, -4, 64]]);
  return p;
}
export type Gesture = 'choose' | 'move' | 'frame' | 'swipe';
const LONE = { id: 'frame', text: 'Un L : monter ou descendre pour zoomer, aller sur le côté pour tourner', kind: 'frame', arrows: true, up: true } as const;
const GUIDE: { id: Gesture; text: string; kind: Sample; two?: boolean; arrows?: boolean; up?: boolean }[] = [
  { id: 'choose', text: 'Pincer : choisir', kind: 'pinch' },
  { id: 'move', text: 'Poing fermé : déplacer', kind: 'fist', arrows: true },
  { id: 'frame', text: 'Deux mains en L : écarter pour zoomer, pivoter ou bouger pour tourner', kind: 'frame', two: true },
  { id: 'swipe', text: 'Balayer, main ouverte : changer de vue', kind: 'open', arrows: true },
];
export class Guide {
  private rows = new Map<Gesture, HTMLElement>(); private hint: HTMLElement; private flash = { id: null as Gesture | null, until: 0 };
  private list: typeof GUIDE;
  constructor(box: HTMLElement, solo = false) {
    this.list = GUIDE.map((r) => (solo && r.id === 'frame' ? LONE : r));
    box.replaceChildren();
    for (const r of this.list) {
      const row = document.createElement('div'), c = document.createElement('canvas'); c.setAttribute('aria-hidden', 'true');
      row.append(c, r.text); box.append(row); this.rows.set(r.id, row); row.dataset.g = r.id;
    }
    this.hint = document.createElement('p'); box.append(this.hint); this.icons();
  }
  icons() {
    const { ink, accent } = colors();
    for (const r of this.list) {
      const g = fit(this.rows.get(r.id)!.querySelector('canvas')!, 52, 36);
      const one = (x: number, flip: boolean) => draw(g, sample(r.kind).map((p) => ({ x: x + (flip ? 100 - p.x : p.x) * 0.3, y: 3 + p.y * 0.31 })), ink, accent, 1.4, r.kind !== 'open');
      if (r.two) { one(-3, true); one(25, false); } else one(11, false);
      if (r.arrows) { g.strokeStyle = accent; g.lineWidth = 1.5; g.beginPath(); for (const [x, s] of [[2, 1], [50, -1]]) { g.moveTo(x + 4 * s, 14); g.lineTo(x, 18); g.lineTo(x + 4 * s, 22); } if (r.up) for (const [y, s] of [[2, 1], [34, -1]]) { g.moveTo(22, y + 4 * s); g.lineTo(26, y); g.lineTo(30, y + 4 * s); } g.stroke(); }
    }
  }
  /** Geste ponctuel : reste allumé un instant pour être vu */
  mark(id: Gesture, now: number) { this.flash = { id, until: now + 700 }; }
  update(hands: HandState[], now: number) {
    const has = (p: string) => hands.filter((h) => h.pose === p).length;
    const id: Gesture | null = now < this.flash.until ? this.flash.id : has('frame') ? 'frame' : has('fist') ? 'move' : has('pinch') ? 'choose' : null;
    for (const [k, row] of this.rows) row.classList.toggle('on', k === id);
    this.hint.textContent = !hands.length ? 'Montre une main à la caméra.' : hands.some((h) => h.palm < 0.09) ? 'Rapproche la main de la caméra.' : hands.some((h) => h.outside) ? 'Ramène la main dans le cadre pointillé.' : '';
  }
}
