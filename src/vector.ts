/** Dessine une tuile vectorielle d'OpenFreeMap (schéma OpenMapTiles), à la manière de ses styles « positron » et « dark », ceux de ZeroNeurone. */
import { PbfReader } from 'pbf';
import { VectorTile, classifyRings } from '@mapbox/vector-tile';

/** Les données s'arrêtent là : au-delà, on dessine une part de la tuile, plus grande */
export const LAST = 14;
const LIGHT = { land: '#f2f3f0', green: '#e0e8dc', wood: '#dbe5d7', homes: '#eaeae6', ice: '#fafafa', water: '#bfd0d8', building: '#e4e2dc', wall: '#d3d1ca', edge: '#cfccc4', road: '#ffffff', big: '#fff4d9', path: '#dedcd5', rail: '#cfcdc8', border: '#8f8a86', region: '#b9b5b0', halo: 'rgba(255,255,255,.85)', text: '#33302d', soft: '#6b6661', sea: '#4c6a86' };
const NIGHT: typeof LIGHT = { land: '#1f1e1c', green: '#22271f', wood: '#20261e', homes: '#25231f', ice: '#2c2c2c', water: '#111b22', building: '#2b2925', wall: '#3a3732', edge: '#151412', road: '#46423b', big: '#5c5140', path: '#34312c', rail: '#3b3833', border: '#8d857a', region: '#5a544c', halo: 'rgba(20,19,17,.85)', text: '#ddd6cb', soft: '#a39b8e', sea: '#7597b4' };
type Pen = Pick<CanvasRenderingContext2D, 'beginPath' | 'moveTo' | 'lineTo' | 'closePath' | 'fill' | 'stroke' | 'fillText' | 'strokeText' | 'measureText' | 'save' | 'restore' | 'translate' | 'rotate' | 'scale' | 'setLineDash' | 'fillRect' | 'arc' | 'fillStyle' | 'strokeStyle' | 'lineWidth' | 'font' | 'textAlign' | 'textBaseline' | 'lineJoin' | 'lineCap' | 'globalAlpha'>;

/** Largeur entre deux zooms, comme `interpolate exponential` de MapLibre */
export function grade(z: number, stops: [number, number][], base = 1.4): number {
  if (z <= stops[0][0]) return stops[0][1]; for (let i = 1; i < stops.length; i++) { const [a, u] = stops[i - 1], [b, v] = stops[i]; if (z <= b) { const t = base === 1 ? (z - a) / (b - a) : (base ** (z - a) - 1) / (base ** (b - a) - 1); return u + (v - u) * t; } }
  return stops[stops.length - 1][1];
}
const nameOf = (p: any): string => String(p['name:fr'] ?? p['name:latin'] ?? p.name ?? '').trim();
interface Word { text: string; x: number; y: number; size: number; bold: boolean; wide: boolean; color: string; rank: number; turn: number; dot: boolean }

interface Shape { type: number; properties: any; rings: { x: number; y: number }[][]; box: [number, number, number, number] }
type Layers = Record<string, { extent: number; shapes: Shape[] }>;
/** Tuiles déjà lues : de près, une même tuile sert à en dessiner jusqu'à 256 */
const read = new WeakMap<Uint8Array, Layers>(), USED = ['place', 'water_name', 'aerodrome_label', 'transportation_name', 'landcover', 'landuse', 'park', 'water', 'waterway', 'building', 'aeroway', 'transportation', 'boundary'];
function open(data: Uint8Array): Layers {
  let out = read.get(data); if (out) return out; const { layers } = new VectorTile(new PbfReader(data)); read.set(data, (out = {}));
  for (const name of USED) {
    const l = layers[name]; if (!l) continue; const shapes: Shape[] = [];
    for (let i = 0; i < l.length; i++) {
      // Une rue ou un bâtiment par entrée : les données en groupent des centaines, qu'il faudrait dessiner même hors de vue
      const f = l.feature(i), rings = f.loadGeometry(), groups = f.type === 3 ? classifyRings(rings) : rings.map((r) => [r]);
      for (const g of groups) { const box: Shape['box'] = [Infinity, Infinity, -Infinity, -Infinity]; for (const p of g[0]) { if (p.x < box[0]) box[0] = p.x; if (p.y < box[1]) box[1] = p.y; if (p.x > box[2]) box[2] = p.x; if (p.y > box[3]) box[3] = p.y; } shapes.push({ type: f.type, properties: f.properties, rings: g, box }); }
    }
    out[name] = { extent: l.extent, shapes };
  }
  return out;
}

/** `z/x/y` : la tuile à dessiner. `data` : ses données, ou celles de son ancêtre au zoom 14. `size` : côté en pixels ; les épaisseurs sont pensées pour 512 */
export function paintTile(g: Pen, data: Uint8Array | null, z: number, x: number, y: number, size: number, dark: boolean, names = true) {
  const C = dark ? NIGHT : LIGHT; g.save(); g.fillStyle = C.land; g.fillRect(0, 0, size, size); g.scale(size / 512, size / 512); if (!data?.length) { g.restore(); return; }
  const layers = open(data), up = Math.max(0, z - LAST), n = 2 ** up, ox = (x % n) * 512, oy = (y % n) * 512;
  const each = (name: string, f: (q: Shape, k: number) => void) => { const l = layers[name]; if (!l) return; const k = (512 * n) / l.extent; for (const q of l.shapes) if (q.box[2] * k - ox > -30 && q.box[3] * k - oy > -30 && q.box[0] * k - ox < 542 && q.box[1] * k - oy < 542) f(q, k); };
  const trace = (q: Shape, k: number, close: boolean) => { for (const r of q.rings) { r.forEach((p, i) => { const X = p.x * k - ox, Y = p.y * k - oy; if (i) g.lineTo(X, Y); else g.moveTo(X, Y); }); if (close) g.closePath(); } };
  const area = (name: string, color: string, test: (p: any) => boolean, alpha = 1) => { g.beginPath(); each(name, (q, k) => { if (q.type === 3 && test(q.properties)) trace(q, k, true); }); g.fillStyle = color; g.globalAlpha = alpha; g.fill('evenodd'); g.globalAlpha = 1; };
  // Chaque objet est rempli seul : des surfaces superposées s'annuleraient entre elles
  const solid = (name: string, color: string, test: (p: any) => boolean, alpha = 1) => { g.fillStyle = color; g.globalAlpha = alpha; each(name, (q, k) => { if (q.type !== 3 || !test(q.properties)) return; g.beginPath(); trace(q, k, true); g.fill('evenodd'); }); g.globalAlpha = 1; };
  const line = (name: string, color: string, width: number, test: (p: any) => boolean, dash: number[] = [], alpha = 1) => { if (width <= 0) return; g.beginPath(); each(name, (q, k) => { if (q.type === 2 && test(q.properties)) trace(q, k, false); }); g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash); g.globalAlpha = alpha; g.stroke(); g.globalAlpha = 1; g.setLineDash([]); };
  g.lineJoin = 'round'; g.lineCap = 'butt';
  if (z < 10) solid('landcover', C.ice, (p) => p.subclass === 'glacier' || p.subclass === 'ice_shelf', 0.8);
  if (z >= 7) solid('landuse', C.homes, (p) => p.class === 'residential', 0.8);
  if (z >= 8) solid('landcover', C.wood, (p) => p.class === 'wood', grade(z, [[8, 0.4], [12, 1]], 1)); solid('park', C.green, () => true, 0.45); if (z >= 10) solid('landcover', C.green, (p) => p.class === 'grass', 0.7); solid('landuse', C.green, (p) => p.class === 'park' || p.class === 'cemetery');
  solid('water', C.water, (p) => p.brunnel !== 'tunnel'); line('waterway', C.water, grade(z, [[8, 0.6], [13, 1.6], [18, 8]]), (p) => p.brunnel !== 'tunnel');
  if (z >= 13) { g.lineWidth = 0.6; g.strokeStyle = C.wall; g.fillStyle = C.building; g.beginPath(); each('building', (q, k) => { if (q.type === 3) trace(q, k, true); }); g.fill('evenodd'); if (z >= 14) g.stroke(); }
  if (z >= 11) { area('aeroway', C.road, () => true); line('aeroway', C.road, grade(z, [[11, 3], [17, 40]]), (p) => p.class === 'runway'); line('aeroway', C.road, grade(z, [[12, 1], [17, 12]]), (p) => p.class === 'taxiway'); }
  const is = (...c: string[]) => (p: any) => c.includes(p.class) && p.brunnel !== 'tunnel', main = is('primary', 'secondary', 'tertiary', 'trunk'), minor = is('minor', 'service', 'track'), fast = is('motorway');
  if (z >= 14) line('transportation', C.path, grade(z, [[13, 0.8], [20, 8]], 1.2), is('path'), [4, 2]);
  if (z >= 12) line('transportation', C.edge, grade(z, [[12, 1], [14, 3.2], [20, 24]], 1.55), minor);
  if (z >= 13) line('transportation', C.road, grade(z, [[13, 1], [14, 2.2], [20, 21]], 1.55), minor);
  if (z >= 13) line('transportation', C.rail, grade(z, [[13, 1.2], [16, 3], [20, 7]], 1.3), (p) => p.class === 'rail' && !p.service && p.brunnel !== 'tunnel');
  g.lineCap = 'round';
  if (z >= 11) { line('transportation', C.edge, grade(z, [[10, 2.6], [20, 24]], 1.3), main); line('transportation', C.road, grade(z, [[10, 1.4], [20, 21]], 1.3), main); } else if (z >= 7) line('transportation', C.edge, grade(z, [[7, 0.5], [10, 1.6]], 1), is('primary', 'trunk'), [], 0.8);
  if (z >= 6) { line('transportation', C.edge, grade(z, [[6, 1.8], [10, 4], [20, 36]]), fast); line('transportation', C.big, grade(z, [[6, 0.9], [10, 2.6], [20, 31]]), fast); } else if (z >= 4) line('transportation', C.edge, 0.8, fast);
  g.lineCap = 'butt';
  if (z >= 5) line('boundary', C.region, grade(z, [[5, 0.7], [11, 1.6]], 1), (p) => p.admin_level >= 3 && p.admin_level <= (z >= 9 ? 6 : 4) && !p.maritime, [3, 2]);
  line('boundary', C.border, grade(z, [[2, 0.9], [5, 1.4], [12, 3]], 1), (p) => p.admin_level === 2 && !p.maritime && !p.disputed); line('boundary', C.border, grade(z, [[2, 0.9], [5, 1.4], [12, 3]], 1), (p) => p.admin_level === 2 && !p.maritime && !!p.disputed, [3, 3]);
  if (names) words(g, C, z, each, ox, oy); g.restore();
}

/** Noms, du plus important au plus petit, sans recouvrement. Un nom tient entier dans sa tuile : la voisine ne le connaît pas */
function words(g: Pen, C: typeof LIGHT, z: number, each: (name: string, f: (q: Shape, k: number) => void) => void, ox: number, oy: number) {
  const list: Word[] = [], add = (text: string, x: number, y: number, size: number, rank: number, more: Partial<Word> = {}) => { if (text && x >= 0 && y >= 0 && x < 512 && y < 512) list.push({ text, x, y, size, rank, bold: false, wide: false, color: C.text, turn: 0, dot: false, ...more }); };
  each('place', (q, k) => {
    const p = q.properties as any, c = p.class, rank = Number(p.rank ?? 20), [[pt]] = q.rings, x = pt.x * k - ox, y = pt.y * k - oy, t = nameOf(p);
    if (c === 'continent') { if (z < 2) add(t, x, y, 13, 1, { wide: true, color: C.soft }); } else if (c === 'country') { if (z < 9 && (z >= 3 || rank <= 2)) add(t, x, y, grade(z, [[1, 10], [6, 17]], 1) - (rank > 2 ? 2 : 0), rank, { bold: true }); }
    else if (c === 'state' || c === 'province') { if (z >= 6 && z < 9) add(t, x, y, 11, 60 + rank, { wide: true, color: C.soft }); }
    else if (c === 'city') { if (z >= 4 && z < 16) add(t, x, y, grade(z, [[4, 11], [11, 20]], 1) + (p.capital === 2 ? 2 : 0) - Math.min(3, rank / 5), (p.capital === 2 ? 5 : 10) + rank, { bold: p.capital === 2 || rank < 6, dot: z < 9 }); }
    else if (c === 'town') { if (z >= 7 && z < 17) add(t, x, y, grade(z, [[7, 10], [14, 18]], 1), 30 + rank, { dot: z < 10 }); } else if (c === 'village') { if (z >= 10) add(t, x, y, grade(z, [[10, 10], [15, 16]], 1), 50 + rank); }
    else if (z >= 12) add(t, x, y, z >= 14 ? 12 : 10.5, (c === 'suburb' || c === 'quarter' ? 45 : 65) + rank, { wide: true, color: C.soft });
  });
  each('water_name', (q, k) => { const l = q.rings[0], pt = l[l.length >> 1], c = (q.properties as any).class; if (z >= (c === 'ocean' ? 0 : c === 'sea' ? 3 : 8)) add(nameOf(q.properties), pt.x * k - ox, pt.y * k - oy, z < 3 ? 10 : 13, c === 'ocean' || c === 'sea' ? 8 : 58, { color: C.sea }); });
  if (z >= 11) each('aerodrome_label', (q, k) => { const [[pt]] = q.rings; if ((q.properties as any).iata) add(nameOf(q.properties), pt.x * k - ox, pt.y * k - oy, 11, 48, { color: C.soft }); });
  if (z >= 13) {
    const best = new Map<string, Word & { room: number }>();
    each('transportation_name', (q, k) => {
      const p = q.properties as any, big = /^(motorway|trunk|primary|secondary|tertiary)$/.test(p.class), t = nameOf(p); if (!t || q.type !== 2 || (!big && z < 15) || !/^(motorway|trunk|primary|secondary|tertiary|minor|service|pedestrian)/.test(p.class)) return;
      // Le plus long bout droit visible de la rue porte son nom
      for (const r of q.rings) for (let i = 0; i < r.length - 1; i++) {
        let j = i + 1; const a = Math.atan2(r[j].y - r[i].y, r[j].x - r[i].x); while (j + 1 < r.length && Math.abs(Math.sin(Math.atan2(r[j + 1].y - r[j].y, r[j + 1].x - r[j].x) - a)) < 0.12) j++;
        const x0 = r[i].x * k - ox, y0 = r[i].y * k - oy, x1 = r[j].x * k - ox, y1 = r[j].y * k - oy, cut = (v: number) => Math.max(0, Math.min(512, v)), dx = x1 - x0, dy = y1 - y0; let s = 0, e = 1;
        for (const [o, d] of [[x0, dx], [y0, dy]]) { if (Math.abs(d) < 1e-6) { if (o !== cut(o)) e = -1; continue; } const u = -o / d, v = (512 - o) / d; s = Math.max(s, Math.min(u, v)); e = Math.min(e, Math.max(u, v)); }
        const room = (e - s) * Math.hypot(dx, dy); if (e <= s || room <= (best.get(t)?.room ?? 0)) continue; let turn = Math.atan2(dy, dx); if (turn > Math.PI / 2) turn -= Math.PI; if (turn <= -Math.PI / 2) turn += Math.PI;
        best.set(t, { text: t, x: x0 + (dx * (s + e)) / 2, y: y0 + (dy * (s + e)) / 2, size: big ? 13.5 : 12.5, rank: big ? 70 : 80, bold: false, wide: false, color: C.soft, turn, dot: false, room });
      }
    });
    for (const w of best.values()) list.push(w);
  }
  const taken: [number, number, number, number][] = []; list.sort((a, b) => a.rank - b.rank); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  for (const w of list) {
    g.font = `${w.bold ? 600 : 400} ${w.size}px "Noto Sans", system-ui, sans-serif`; const text = w.wide ? w.text.toLocaleUpperCase('fr') : w.text, rows = w.turn || 'room' in w ? [text] : fold(text, (s) => g.measureText(s).width, w.size * 9), W = Math.max(...rows.map((r) => g.measureText(r).width)) + 6, H = rows.length * w.size * 1.15 + 4; if (W > 500) continue;
    if ('room' in w && (w as any).room < W + 8) continue; const c = Math.abs(Math.cos(w.turn)), s = Math.abs(Math.sin(w.turn)), hw = (W * c + H * s) / 2, hh = (W * s + H * c) / 2; let x = w.x, y = w.y - (w.dot ? H / 2 + 3 : 0);
    if ('room' in w) { if (x < hw || y < hh || x > 512 - hw || y > 512 - hh) continue; } else { x = Math.max(hw, Math.min(512 - hw, x)); y = Math.max(hh, Math.min(512 - hh, y)); }
    const box: [number, number, number, number] = [x - hw, y - hh, x + hw, y + hh]; if (taken.some((t) => t[0] < box[2] && t[2] > box[0] && t[1] < box[3] && t[3] > box[1])) continue; taken.push(box);
    if (w.dot) { g.beginPath(); g.arc(w.x, w.y, 2, 0, 7); g.fillStyle = w.color; g.fill(); }
    g.save(); g.translate(x, y); g.rotate(w.turn); g.strokeStyle = C.halo; g.lineWidth = 3; g.fillStyle = w.color; rows.forEach((r, i) => { const dy = (i - (rows.length - 1) / 2) * w.size * 1.15; g.strokeText(r, 0, dy); g.fillText(r, 0, dy); }); g.restore();
  }
}
/** Coupe un nom long entre deux mots */
export function fold(text: string, width: (s: string) => number, max: number): string[] {
  const out: string[] = []; for (const w of text.split(/\s+/)) { const last = out[out.length - 1]; if (last !== undefined && width(`${last} ${w}`) <= max) out[out.length - 1] = `${last} ${w}`; else out.push(w); } return out;
}
