/** Souris, doigts et mains devant la webcam parlent tous à la même manipulation. */

/** Unités : 1 = la moitié de la hauteur de l'écran */
export interface Moves {
  rotate(dx: number, dy: number): void; pan(dx: number, dy: number, x: number, y: number): void;
  zoom(k: number, x: number, y: number): void; click(x: number, y: number): void;
  /** Deux points qui pivotent l'un autour de l'autre, en radians */
  twist?(a: number): void;
  /** Fin d'un déplacement : la carte peut continuer sur son élan */
  release?(): void;
  /** Deux doigts qui glissent ensemble vers le haut ou le bas, quand la vue peut s'incliner */
  canTilt?(): boolean; tilt?(dy: number): void;
}
interface P { x: number; y: number; sx: number; sy: number; t: number; pan: boolean; moved: boolean }

export class Manipulator {
  private p = new Map<string, P>(); private turned = 0;
  /** Deux doigts : parcours de chacun, puis geste retenu jusqu'au lever */
  private pair: { way: Map<string, [number, number]>; lock: 'tilt' | 'free' | null } | null = null;
  constructor(private m: Moves, private slop = 0.02) {}
  down(id: string, x: number, y: number, t: number, pan = false) { this.turned = 0; this.p.set(id, { x, y, sx: x, sy: y, t, pan, moved: this.p.size > 0 }); if (this.p.size > 1) for (const q of this.p.values()) q.moved = true; this.pair = this.p.size === 2 && this.m.canTilt?.() ? { way: new Map([...this.p.keys()].map((k) => [k, [0, 0]])), lock: null } : null; }
  move(id: string, x: number, y: number) {
    const a = this.p.get(id); if (!a) return;
    const dx = x - a.x, dy = y - a.y;
    if (!a.moved) { if (Math.hypot(x - a.sx, y - a.sy) < this.slop) return; a.moved = true; }
    const other = [...this.p].find(([k]) => k !== id)?.[1];
    if (other && this.pair && this.pair.lock !== 'free' && this.steer(id, dx, dy)) { /* inclinaison, ou geste pas encore reconnu */ }
    else if (other) {
      const d0 = Math.hypot(a.x - other.x, a.y - other.y), d1 = Math.hypot(x - other.x, y - other.y);
      if (d0 > 0.05 && d1 > 0.05) this.m.zoom(d1 / d0, (x + other.x) / 2, (y + other.y) / 2);
      // Un pincement tourne toujours un peu : on attend un vrai mouvement de rotation
      if (d0 > 0.05 && d1 > 0.05 && this.m.twist) { let w = Math.atan2(y - other.y, x - other.x) - Math.atan2(a.y - other.y, a.x - other.x); w = Math.atan2(Math.sin(w), Math.cos(w)); if (Math.abs(this.turned) > 0.17) this.m.twist(w); else this.turned += w; }
      this.m.pan(dx / 2, dy / 2, (x + other.x) / 2, (y + other.y) / 2);
    } else if (a.pan) this.m.pan(dx, dy, x, y);
    else this.m.rotate(dx, dy);
    a.x = x; a.y = y;
  }
  /** Deux doigts qui montent ou descendent ensemble inclinent la carte ; tout autre geste reste zoom, rotation et déplacement */
  private steer(id: string, dx: number, dy: number): boolean {
    const g = this.pair!, w = g.way.get(id); if (!w) return false;
    w[0] += dx; w[1] += dy;
    if (!g.lock) {
      const [a, b] = [...g.way.values()], la = Math.hypot(...a), lb = Math.hypot(...b); if (la + lb < 0.06) return true;
      const up = (v: [number, number]) => Math.abs(v[1]) > 2 * Math.abs(v[0]);
      g.lock = up(a) && up(b) && a[1] * b[1] > 0 && Math.min(la, lb) > 0.3 * Math.max(la, lb) ? 'tilt' : 'free';
    }
    if (g.lock === 'tilt') this.m.tilt!(dy / 2); return g.lock === 'tilt';
  }
  up(id: string, t: number, maxMs = Infinity) {
    const a = this.p.get(id); if (!a) return; this.p.delete(id); this.pair = null;
    if (!a.moved && t - a.t <= maxMs) this.m.click(a.x, a.y); else if (a.moved && a.pan && !this.p.size) this.m.release?.();
  }
  cancel(id: string) { this.p.delete(id); }
  has(id: string) { return this.p.has(id); }
  get active() { return this.p.size > 0; }
  get dragging() { return [...this.p.values()].some((q) => q.moved); }
}

export interface Pt { x: number; y: number; z?: number }
/** Une posture vaut une action, la même partout. `open` et `none` ne font que viser */
export type Posture = 'open' | 'pinch' | 'fist' | 'frame' | 'none';
export interface HandState { id: string; x: number; y: number; pose: Posture;
  /** La posture vient d'être confirmée */
  began: boolean;
  /** Vrai pour la pince, le poing et le L */
  held: boolean;
  /** Point visé juste avant la posture : la main bouge toujours un peu en se fermant */
  ax: number; ay: number;
  /** Repères en miroir, en part de la hauteur de l'image */
  pts: Pt[]; palm: number; outside: boolean }
/** Part de l'image où la main pilote le curseur : le coude reste posé */
export const ZONE = { x0: 0.18, x1: 0.82, y0: 0.22, y1: 0.78 };

/** Filtre « one euro » (Casiez et al., CHI 2012) : calme à l'arrêt, sans retard en mouvement */
class Euro {
  private x: number | null = null; private dx = 0;
  next(v: number, dt: number) {
    if (this.x === null) return (this.x = v);
    const a = (fc: number) => 1 / (1 + 1 / (2 * Math.PI * fc * dt)), d = (v - this.x) / dt;
    this.dx += a(1) * (d - this.dx); this.x += a(1.1 + 5 * Math.abs(this.dx)) * (v - this.x); return this.x;
  }
}
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));
/** Posture d'une main sur une image. Tout est rapporté à la longueur de la paume, donc sans effet de distance à la caméra */
/** `seen` : les mêmes repères tels qu'on les voit à l'image. La profondeur est mal estimée quand deux doigts se touchent : là, l'image fait foi.
 *  `pair` : le L ne compte qu'à deux mains, sinon une pince de profil passerait pour un L */
export function posture(p: Pt[], was: Posture = 'none', seen: Pt[] = p, pair = true): Posture {
  const size = dist(seen[0], seen[9]) || 1e-6;
  const palm = dist(p[0], p[9]) || 1e-6, bent = (tip: number, mid: number) => dist(p[tip], p[0]) < dist(p[mid], p[0]);
  const rest = [[12, 10], [16, 14], [20, 18]].filter(([a, b]) => bent(a, b)).length, index = bent(8, 6), gap = Math.min(dist(p[4], p[8]) / palm, dist(seen[4], seen[8]) / size), reach = Math.max(dist(p[8], p[5]) / palm, dist(seen[8], seen[5]) / size), thumb = dist(p[4], p[5]) / palm;
  // Dans un poing aussi le pouce touche l'index, mais l'index est rentré et les autres doigts repliés
  if (gap < (was === 'pinch' ? 0.48 : 0.34) && reach > (rest <= 1 ? 0.42 : 0.55)) return 'pinch';
  if (rest >= 2 && index) return 'fist';
  if (pair && rest >= 2 && thumb > (was === 'frame' ? 0.5 : 0.62)) return 'frame';
  return !rest && !index && gap > 0.5 ? 'open' : 'none';
}
/** L franc, demandé quand une seule main le fait : pouce et index longs, écartés d'au moins 35°. En chemin vers la pince, l'angle est plus fermé */
export function clearL(p: Pt[]): boolean {
  const palm = dist(p[0], p[9]) || 1e-6, u = [8, 5], v = [4, 2], d = (a: number, b: number) => [p[a].x - p[b].x, p[a].y - p[b].y, (p[a].z ?? 0) - (p[b].z ?? 0)], a = d(u[0], u[1]), b = d(v[0], v[1]);
  const cos = a.reduce((s, q, i) => s + q * b[i], 0) / ((Math.hypot(...a) * Math.hypot(...b)) || 1e-6);
  return Math.hypot(...a) / palm > 0.6 && dist(p[4], p[8]) / palm > 0.8 && cos < Math.cos((35 * Math.PI) / 180);
}
const HELD = new Set<Posture>(['pinch', 'fist', 'frame']);
interface Track { id: string; fx: Euro; fy: Euro; pose: Posture; cand: Posture; since: number; count: number; free: number; seen: number; last: number; at: Pt; past: { t: number; x: number; y: number; gap: number }[]; state: HandState | null }

/** Des 21 repères de chaque main vers un curseur, une posture stable et un balayage. x et y en part de l'image, déjà en miroir. */
export class HandReader {
  /** Mode 1 main : un L seul compte, s'il est franc et tenu */
  solo = false;
  private hands: Track[] = []; private n = 0; private quiet = 0;
  private wipe: { t: number; x: number; y: number; flat: boolean }[] = [];
  /** `aspect` : largeur / hauteur de l'image. `world` : repères en mètres, qui ne dépendent pas de l'angle de vue */
  read(input: { pts: Pt[]; world?: Pt[] }[], t: number, aspect: number): { hands: HandState[]; swipe: 0 | 1 | -1 } {
    const out: HandState[] = []; let swipe: 0 | 1 | -1 = 0;
    // « Main gauche » et « main droite » s'inversent souvent d'une image à l'autre : on suit la plus proche
    const pairs = input.flatMap((_, k) => this.hands.map((h) => ({ k, h, d: Math.hypot(input[k].pts[9].x - h.at.x, input[k].pts[9].y - h.at.y) }))).filter((q) => q.d < 0.35).sort((a, b) => a.d - b.d), who = new Map<number, Track>();
    for (const { k, h } of pairs) if (!who.has(k) && ![...who.values()].includes(h)) who.set(k, h);
    const flat = input.map(({ pts }) => pts.map((q) => ({ x: q.x * aspect, y: q.y }))), near = (k: number) => input[k].world ?? flat[k];
    const pair = input.filter((_, k) => who.get(k)?.pose === 'frame' || posture(near(k), 'none', flat[k]) === 'frame').length >= 2 || (this.hands.length > 1 && this.hands.every((h) => h.pose === 'frame'));
    input.forEach(({ pts }, k) => {
      const p = flat[k], palm = dist(p[0], p[9]) || 1e-6;
      let h = who.get(k); if (!h) this.hands.push((h = { id: `m${this.n++}`, fx: new Euro(), fy: new Euro(), pose: 'none', cand: 'none', since: t, count: 0, free: 0, seen: t, last: t - 33, at: pts[9], past: [], state: null }));
      const dt = Math.max(0.005, (t - h.last) / 1000); h.last = h.seen = t; h.at = { x: pts[9].x, y: pts[9].y };
      const reach = (v: number, a: number, b: number) => Math.max(0, Math.min(1, (v - a) / (b - a)));
      // La base de l'index bouge peu quand la main se ferme
      const x = h.fx.next(reach(pts[5].x, ZONE.x0, ZONE.x1), dt), y = h.fy.next(reach(pts[5].y, ZONE.y0, ZONE.y1), dt);
      const lone = this.solo && !pair; let raw = posture(near(k), h.pose, p, pair || lone); if (lone && raw === 'frame' && h.pose !== 'frame' && !clearL(near(k))) raw = 'none'; if (raw !== h.cand) { h.cand = raw; h.since = t; h.count = 0; } h.count++;
      const was = h.pose, age = t - h.since;
      if (HELD.has(was)) {
        // La posture reste verrouillée tant qu'elle n'est pas nettement quittée, et ne se change pas en une autre sans repasser par la main ouverte
        if (raw !== was && h.count >= 2 && age >= (was === 'frame' ? 180 : 60)) { h.pose = HELD.has(raw) ? 'none' : raw; h.free = t + 200; }
      } else if (!HELD.has(raw)) h.pose = raw;
      else if (h.count >= 2 && age >= (lone && raw === 'frame' ? 200 : 30) && t >= h.free) h.pose = raw; else h.pose = 'none';
      const began = h.pose !== was && HELD.has(h.pose), gap = dist(p[4], p[8]) / palm;
      // Le point visé est celui du moment où les doigts ont commencé à se rapprocher : ensuite, toute la main glisse
      h.past = h.past.filter((q) => t - q.t <= 700); if (!HELD.has(h.pose)) h.past.push({ t, x, y, gap });
      const wide = Math.max(0, ...h.past.map((q) => q.gap)) * 0.85, aim = [...h.past].reverse().find((q) => q.gap >= wide) ?? { x, y };
      if (was !== h.pose && HELD.has(was)) h.past = [];
      h.state = { id: h.id, x, y, pose: h.pose, began, held: HELD.has(h.pose), ax: aim.x, ay: aim.y, pts: p, palm, outside: pts[5].x < ZONE.x0 || pts[5].x > ZONE.x1 || pts[5].y < ZONE.y0 || pts[5].y > ZONE.y1 };
      out.push(h.state);
      // Balayage : une seule main, le plus souvent ouverte. Une image floue au milieu du geste ne l'annule pas
      if (input.length === 1) {
        if (HELD.has(h.pose)) this.wipe = [];
        else {
          this.wipe.push({ t, x: pts[9].x, y: pts[9].y, flat: raw === 'open' }); this.wipe = this.wipe.filter((q) => t - q.t <= 420);
          const far = Math.max(0.18, Math.min(0.28, (palm / aspect) * 1.4)), a = this.wipe.find((q) => Math.abs(pts[9].x - q.x) > far);
          if (a && t > this.quiet) {
            const dx = pts[9].x - a.x, dy = pts[9].y - a.y, flat = this.wipe.filter((q) => q.flat).length;
            if (Math.abs(dx) > 1.8 * Math.abs(dy) && flat * 2 >= this.wipe.length) { swipe = dx > 0 ? 1 : -1; this.quiet = t + 900; this.wipe = []; }
          }
        }
      } else this.wipe = [];
    });
    // Main perdue un court instant : on garde la prise, sinon on la relâche
    this.hands = this.hands.filter((h) => { if (h.seen === t) return true; if (t - h.seen >= 300) return false; if (h.state) out.push({ ...h.state, began: false }); return true; });
    return { hands: out, swipe };
  }
}

interface Hold { t: number; d: number; x: number; y: number; w: number; z: number }
const wrap = (v: number) => Math.atan2(Math.sin(v), Math.cos(v));
/** Deux mains en L qui tiennent un cadre. Le mouvement dominant décide, zoomer ou tourner, et l'autre est ignoré.
 *  Tourner : déplacer le cadre, le pivoter comme un volant, ou avancer une main plus que l'autre */
export class Frame {
  lock: 'zoom' | 'turn' | null = null;
  private from: Hold | null = null; private past: Hold[] = [];
  reset() { this.lock = null; this.from = null; this.past = []; }
  /** Chemin parcouru par les mains entre deux instants : en s'écartant, et en tournant */
  private paths(o: Hold, q: Hold, turns: boolean) {
    // Une seule main qui bouge écarte et déplace autant : dans le doute, c'est un zoom
    return { zoom: (Math.abs(q.d - o.d) / 2) * 1.2, turn: turns ? Math.max(Math.hypot(q.x - o.x, q.y - o.y), (Math.abs(wrap(q.w - o.w)) * q.d) / 2, Math.abs(q.z - o.z) * 0.25) : 0 };
  }
  /** Unités : 1 = la moitié de la hauteur de l'image, y vers le haut. `size` : longueur de la paume, plus grande quand la main est proche */
  update(a: Pt & { size?: number }, b: Pt & { size?: number }, t: number, turns = true): { kind: 'zoom'; k: number } | { kind: 'turn'; dx: number; dy: number; twist: number; depth: number } | null {
    if (a.x > b.x) [a, b] = [b, a];
    const raw = { d: Math.max(0.05, Math.hypot(b.x - a.x, b.y - a.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, w: Math.atan2(b.y - a.y, b.x - a.x), z: Math.log((b.size ?? 1) / (a.size ?? 1)) };
    const p = this.past[this.past.length - 1]; if (!p) { this.from = { t, ...raw }; this.past = [this.from]; return null; }
    const f = 0.55, q: Hold = { t, d: p.d + (raw.d - p.d) * f, x: p.x + (raw.x - p.x) * f, y: p.y + (raw.y - p.y) * f, w: p.w + wrap(raw.w - p.w) * f, z: p.z + (raw.z - p.z) * 0.3 };
    this.past.push(q); while (this.past.length > 2 && t - this.past[1].t > 400) this.past.shift();
    if (this.lock) {
      // Les mains ne sont jamais tout à fait immobiles : on juge sur les 400 dernières millisecondes
      const o = this.past[0], m = this.paths(o, q, turns), other = this.lock === 'zoom' ? 'turn' : 'zoom';
      if (m[other] > 0.08 && m[other] > 2 * m[this.lock]) this.lock = other;
      else if (t - o.t > 350 && Math.max(m.zoom, m.turn) < 0.025) { this.lock = null; this.from = q; }
    } else { const m = this.paths(this.from!, q, turns); if (Math.max(m.zoom, m.turn) >= 0.07) this.lock = m.zoom >= m.turn ? 'zoom' : 'turn'; }
    if (!this.lock) return null;
    return this.lock === 'zoom' ? { kind: 'zoom', k: q.d / p.d } : { kind: 'turn', dx: q.x - p.x, dy: q.y - p.y, twist: wrap(q.w - p.w), depth: q.z - p.z };
  }
}

/** Une seule main en L : monter ou descendre zoome, aller sur le côté tourne. Le mouvement dominant décide, l'autre est ignoré */
export class Lone {
  lock: 'zoom' | 'turn' | null = null;
  private past: { t: number; x: number; y: number }[] = [];
  reset() { this.lock = null; this.past = []; }
  /** Unités : 1 = la moitié de la hauteur de l'image, y vers le haut */
  update(h: Pt, t: number, turns = true): { kind: 'zoom'; k: number } | { kind: 'turn'; dx: number } | null {
    const p = this.past[this.past.length - 1]; if (!p) { this.past = [{ t, x: h.x, y: h.y }]; return null; }
    const f = 0.55, q = { t, x: p.x + (h.x - p.x) * f, y: p.y + (h.y - p.y) * f }; this.past.push(q);
    // Avant le premier mouvement, on garde le point de départ : une main lente compte aussi
    while (this.past.length > 2 && t - this.past[1].t > (this.lock ? 400 : 1500)) this.past.shift();
    const o = this.past[0], zoom = Math.abs(q.y - o.y), turn = turns ? Math.abs(q.x - o.x) : 0;
    if (this.lock) {
      const [mine, other] = this.lock === 'zoom' ? [zoom, turn] : [turn, zoom];
      if (other > 0.08 && other > 2 * mine) this.lock = this.lock === 'zoom' ? 'turn' : 'zoom';
      else if (t - o.t > 350 && Math.max(zoom, turn) < 0.02) { this.lock = null; this.past = [q]; }
    } else if (Math.max(zoom, turn) >= 0.07) this.lock = zoom >= turn ? 'zoom' : 'turn';
    if (!this.lock) return null;
    return this.lock === 'zoom' ? { kind: 'zoom', k: Math.exp((q.y - p.y) * 2) } : { kind: 'turn', dx: q.x - p.x };
  }
}
