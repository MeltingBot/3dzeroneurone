/** Fond de la table : côtes et frontières livrées avec la page, tuiles en ligne seulement sur demande. */
import * as THREE from 'three';
import { mesh as topoMesh } from 'topojson-client';
import world from 'world-atlas/countries-50m.json';
import { TABLE, WIDE, OPEN, mercX, mercY, type Region } from './layout';
import { DARK, type Theme } from './labels';
import { Ground, LIFT, Terrain } from './terrain';

import MapWorker from './mapworker?worker&inline';
import type { Ask } from './mapworker';

/** `ofm` : OpenFreeMap, le fond de ZeroNeurone, dessiné ici. Les deux autres arrivent en images */
export type Tiles = 'none' | 'ofm' | 'osm' | 'satellite';
interface Source { url: ((z: number, x: number, y: number) => string) | null; max: number; credit: string }
const SOURCES: Record<Exclude<Tiles, 'none'>, Source> = {
  ofm: { url: null, max: 18, credit: '© OpenFreeMap © OpenMapTiles © OpenStreetMap' },
  osm: { url: (z: number, x: number, y: number) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`, max: 19, credit: '© OpenStreetMap' },
  satellite: { url: (z: number, x: number, y: number) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`, max: 18, credit: '© Esri, Maxar, Earthstar Geographics' },
};
let coast: Float32Array | null = null;
function coastSegments(): Float32Array {
  if (coast) return coast;
  const out: number[] = [];
  for (const line of topoMesh(world as any, (world as any).objects.countries).coordinates)
    // Un trait qui change de bord du monde traverserait toute la carte
    for (let i = 1; i < line.length; i++) if (Math.abs(line[i][0] - line[i - 1][0]) < 180) out.push(mercX(line[i - 1][0]), mercY(line[i - 1][1]), mercX(line[i][0]), mercY(line[i][1]));
  return (coast = new Float32Array(out));
}
/** Coupe un segment au carré [-1, 1] (Liang-Barsky) */
export function clipUnit(x0: number, y0: number, x1: number, y1: number): [number, number, number, number] | null {
  let a = 0, b = 1; const dx = x1 - x0, dy = y1 - y0;
  for (const [p, q] of [[-dx, x0 + 1], [dx, 1 - x0], [-dy, y0 + 1], [dy, 1 - y0]]) {
    if (p === 0) { if (q < 0) return null; continue; }
    const r = q / p;
    if (p < 0) { if (r > b) return null; a = Math.max(a, r); } else { if (r < a) return null; b = Math.min(b, r); }
  }
  return [x0 + a * dx, y0 + a * dy, x0 + b * dx, y0 + b * dy];
}

/** Coupe un polygone au rectangle de la carte (Sutherland-Hodgman) */
export function clipZone(p: [number, number][], x: number, y: number): [number, number][] {
  for (const [axis, side, lim] of [[0, 1, x], [0, -1, x], [1, 1, y], [1, -1, y]]) {
    const out: [number, number][] = [], d = (q: [number, number]) => lim - side * q[axis];
    p.forEach((b, i) => {
      const a = p[(i + p.length - 1) % p.length], da = d(a), db = d(b);
      if (da >= 0 !== db >= 0) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
      if (db >= 0) out.push(b);
    });
    p = out; if (!p.length) break;
  }
  return p;
}

/** Le sol n'a pas de bord : il se fond dans le décor à mesure qu'on s'éloigne du centre */
const rim = { rimMid: { value: new THREE.Vector3() }, rimR: { value: new THREE.Vector2(1e6, 2e6) } };
function fade<M extends THREE.Material>(m: M, extra?: (s: any) => void): M {
  m.onBeforeCompile = (s) => {
    extra?.(s);
    Object.assign(s.uniforms, rim);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRim;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvRim = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRim; uniform vec3 rimMid; uniform vec2 rimR;').replace('#include <fog_fragment>', '#include <fog_fragment>\n#ifdef USE_FOG\ngl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(rimR.x, rimR.y, distance(vRim, rimMid)));\n#endif');
  };
  return m;
}

const NEAR_PHOTO = 2.3;
export class Basemap {
  /** Suit la maquette : centre et rayon du sol visible */
  edge(root: THREE.Object3D, open: boolean) {
    const k = root.scale.x * (TABLE / 2); this.group.getWorldPosition(rim.rimMid.value); if (open) rim.rimR.value.set(2.9 * k, 4.3 * k); else rim.rimR.value.set(1e6, 2e6);
  }
  group = new THREE.Group(); readonly terrain = new Terrain(); private ground = new Ground(this.terrain, fade);
  /** Les traits suivent le relief, à peine devant lui pour ne pas y disparaître */
  private lines = new THREE.LineSegments(new THREE.BufferGeometry(), fade(new THREE.LineBasicMaterial(), (s) => {
    Object.assign(s.uniforms, this.terrain.u); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${LIFT}`).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += ground(position.xz);').replace('#include <fog_vertex>', '#include <fog_vertex>\nif (hScale.x > 0.) gl_Position.z -= .0002 * gl_Position.w;');
  }));
  private floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), fade(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 })));
  private tiles = new THREE.Group();
  private run = 0;
  credit = '';
  onFail: () => void = () => {};
  private target: THREE.WebGLRenderTarget | null = null; private detail: THREE.WebGLRenderTarget | null = null; private top = new THREE.OrthographicCamera(); private flat = new THREE.Scene(); private stale = true; private detailed = false;
  /** Le fond en ligne vu de dessus, pour habiller les toits et le relief. Redessiné seulement quand il change */
  photo(renderer: THREE.WebGLRenderer, open: boolean): THREE.Texture | null {
    if (!this.tiles.children.length) return null; const need = open && this.terrain.on;
    if (this.stale || !this.target) { this.target = this.snap(renderer, this.target, open ? OPEN : WIDE, open ? OPEN : 1, open ? 2048 : 1536); this.detailed = false; }
    // Sur le relief, le milieu de la carte a sa propre photo, plus fine
    if (need && !this.detailed) { this.detail = this.snap(renderer, this.detail, NEAR_PHOTO, NEAR_PHOTO, 2048); this.detailed = true; }
    this.stale = false; return this.target.texture;
  }
  private snap(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null, ex: number, ey: number, w: number): THREE.WebGLRenderTarget {
    if (!target) { target = new THREE.WebGLRenderTarget(w, w, { depthBuffer: false, colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); target.texture.anisotropy = 8; }
    const c = TABLE / 2, cam = this.top; cam.left = -c * ex; cam.right = c * ex; cam.top = c * ey; cam.bottom = -c * ey; cam.near = 0; cam.far = 10; cam.position.set(0, 5, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix();
    const home = this.tiles.parent!, seen = this.tiles.visible, xr = renderer.xr.enabled, was = renderer.getRenderTarget(), clear = renderer.getClearAlpha(); this.flat.add(this.tiles); this.tiles.visible = true; renderer.xr.enabled = false; renderer.setClearAlpha(0);
    renderer.setRenderTarget(target); renderer.clear(); renderer.render(this.flat, cam); renderer.setRenderTarget(was); renderer.setClearAlpha(clear); renderer.xr.enabled = xr; home.add(this.tiles); this.tiles.visible = seen; return target;
  }
  /** Passe du sol plat au relief, et tient à jour ce qui le recouvre. À appeler à chaque image */
  drape(renderer: THREE.WebGLRenderer | null, open: boolean, dt: number) {
    const t = this.terrain, on = t.on, p = this.ground.paper; this.ground.mesh.visible = on; this.floor.visible = this.tiles.visible = !on; if (this.veil.geometry !== (on ? this.ground.mesh.geometry : this.sheet)) { this.veil.geometry = on ? this.ground.mesh.geometry : this.sheet; if (on) { this.veil.scale.set(1, 1, 1); this.veil.position.set(0, 0.002, 0); } }
    if (!on) return; t.step(dt); const photo = renderer && this.photo(renderer, open), c = TABLE; p.far.value = photo; p.near.value = this.detail?.texture ?? null; p.papered.value.set(photo ? 1 : 0, photo && open && this.detail ? 1 : 0); p.span.value.set(c * (open ? OPEN : WIDE), c * (open ? OPEN : 1), c * NEAR_PHOTO, c * NEAR_PHOTO);
  }
  constructor() { this.group.add(this.ground.mesh, this.floor, this.tiles, this.lines); this.tiles.position.y = 0.001; this.lines.position.y = 0.003; }

  /** Longueur d'un carreau de la grille, en km */
  update(r: Region, theme: Theme, kind: Tiles, open = false, light = false): number {
    const c = TABLE / 2, ex = open ? OPEN : WIDE, ey = open ? OPEN : 1, hx = r.half * ex, hy = r.half * ey, v: number[] = [];
    // Bords du sol : ceux de la table, ou ceux du monde s'ils sont plus proches
    // Carte ouverte : le monde se répète, le sol n'a pas de fin
    const [x0, x1, z0, z1] = open ? [-c * ex, c * ex, -c * ey, c * ey] : [c * Math.max(-ex, -r.cx / r.half), c * Math.min(ex, (1 - r.cx) / r.half), c * Math.max(-ey, -r.cy / r.half), c * Math.min(ey, (1 - r.cy) / r.half)];
    for (const m of this.terrain.on ? [this.floor] : [this.floor, this.veil]) { m.scale.set(x1 - x0, 1, z1 - z0); m.position.x = (x0 + x1) / 2; m.position.z = (z0 + z1) / 2; }
    const lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * r.cy))) * 180) / Math.PI;
    const width = 2 * r.half * 40075 * Math.cos((lat * Math.PI) / 180);
    const pow = 10 ** Math.floor(Math.log10(width / 4)), km = [1, 2, 5, 10].map((k) => k * pow).filter((k) => k <= width / 3).pop() ?? pow;
    const step = (km / width) * TABLE;
    if (kind === 'none') {
      // Quadrillage attaché au terrain : il glisse avec la carte
      const from = (o: number, lo: number) => o + Math.ceil((lo - o) / step) * step;
      for (let x = from(-(r.cx / r.half) * c, x0); x <= x1; x += step) v.push(x, 0, z0, x, 0, z1);
      for (let z = from(-(r.cy / r.half) * c, z0); z <= z1; z += step) v.push(x0, 0, z, x1, 0, z);
    }
    if (!open) v.push(x0, 0, z0, x1, 0, z0, x1, 0, z0, x1, 0, z1, x1, 0, z1, x0, 0, z1, x0, 0, z1, x0, 0, z0);
    const grid = v.length / 3, seg = coastSegments();
    for (let w = open ? Math.floor(r.cx - hx) : 0; kind === 'none' && w <= (open ? Math.floor(r.cx + hx) : 0); w++) for (let i = 0, cx = r.cx - w; i < seg.length; i += 4) {
      if (Math.min(seg[i], seg[i + 2]) > cx + hx || Math.max(seg[i], seg[i + 2]) < cx - hx || Math.min(seg[i + 1], seg[i + 3]) > r.cy + hy || Math.max(seg[i + 1], seg[i + 3]) < r.cy - hy) continue;
      const p = clipUnit((seg[i] - cx) / hx, (seg[i + 1] - r.cy) / hy, (seg[i + 2] - cx) / hx, (seg[i + 3] - r.cy) / hy);
      if (p) v.push(p[0] * c * ex, 0, p[1] * c * ey, p[2] * c * ex, 0, p[3] * c * ey);
    }
    const relief = this.terrain.on; let mark = grid * 3; if (relief) { const cut = (from: number, to: number) => { const o: number[] = []; for (let i = from; i < to; i += 6) { const n = Math.ceil(Math.hypot(v[i + 3] - v[i], v[i + 5] - v[i + 2]) / 0.035); for (let k = 0; k < n; k++) for (const q of [k / n, (k + 1) / n]) o.push(v[i] + (v[i + 3] - v[i]) * q, 0, v[i + 2] + (v[i + 5] - v[i + 2]) * q); } return o; }, a = cut(0, mark), b = cut(mark, v.length); mark = a.length; v.length = 0; for (const l of [a, b]) for (const x of l) v.push(x); this.ground.shape(open, light, r); }
    const col = new Float32Array(v.length), a = new THREE.Color(theme.line), b = new THREE.Color(theme.soft);
    for (let i = 0; i < v.length / 3; i++) (i * 3 < mark ? a : b).toArray(col, i * 3);
    this.lines.geometry.dispose(); this.lines.geometry = new THREE.BufferGeometry();
    this.lines.geometry.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    this.lines.geometry.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.lines.material.vertexColors = true;
    this.floor.material.color.set(theme.bg).lerp(new THREE.Color(theme.line), 0.35);
    this.ground.mesh.material.color.copy(this.floor.material.color); this.ground.paper.high.value.set(theme === DARK ? '#8d7f6c' : '#b9a78c');
    this.loadTiles(r, kind, open, theme === DARK, light);
    return km;
  }
  /** Les objets posés sur la carte y laissent une ombre */
  private sheet: THREE.BufferGeometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private veil = new THREE.Mesh(this.sheet, this.cloth(new THREE.ShadowMaterial({ opacity: 0.2, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })));
  private cloth(m: THREE.ShadowMaterial) { m.onBeforeCompile = (s) => { Object.assign(s.uniforms, this.terrain.u); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float edge;\n${LIFT}`).replace('#include <begin_vertex>', '#include <begin_vertex>\nif (hScale.x > 0.) transformed.y += ground(position.xz) - step(.5, edge) * .2;'); }; return m; }
  shade(k: number) { (this.veil.material as THREE.ShadowMaterial).opacity = k; if (!this.veil.parent) { this.veil.receiveShadow = true; this.veil.position.y = 0.002; this.group.add(this.veil); } }
  /** Tuiles déjà reçues : elles servent de fond provisoire pendant qu'on zoome */
  private cache = new Map<string, THREE.Texture | null>();
  private timer = 0; private failed = false;
  /** Tuiles à dessiner : trois à la fois, et on abandonne celles qu'on ne regarde plus */
  private worker: Worker | null = null; private line: Ask[] = []; private asked = new Map<string, (image: ImageBitmap | null) => void>();
  private paint(ask: Ask, done: (image: ImageBitmap | null) => void) { this.asked.set(ask.id, done); this.line.push(ask); this.feed(); }
  private feed() {
    if (!this.worker) { this.worker = new MapWorker(); this.worker.onmessage = (e: MessageEvent<{ id: string; image?: ImageBitmap; error?: string }>) => { const done = this.asked.get(e.data.id); this.asked.delete(e.data.id); this.sent--; done?.(e.data.image ?? null); this.feed(); }; }
    while (this.sent < 3 && this.line.length) { this.sent++; this.worker.postMessage(this.line.shift()!); }
  }
  private sent = 0;
  private loadTiles(r: Region, kind: Tiles, open: boolean, dark: boolean, light: boolean) {
    const run = ++this.run; clearTimeout(this.timer);
    this.credit = kind === 'none' ? '' : SOURCES[kind].credit;
    if (kind === 'none') { this.clearTiles(); this.failed = false; return; }
    // Une tuile d'OpenFreeMap en vaut quatre des autres : elle est deux fois plus large
    const src = SOURCES[kind], top = Math.max(0, Math.min(src.max, Math.round(Math.log2((src.url ? 4 : 2) / (2 * r.half))))), want: [number, number, number, number, number][] = [];
    // Carte ouverte : le lointain se contente de tuiles larges, le milieu garde le détail
    for (const [z, ex, ey] of open ? [[Math.max(0, top - 2), OPEN, OPEN], [top, 2.3, 2.3]] : [[top, WIDE, 1]]) {
      const n = 2 ** z; if (open && z === top && ex === OPEN) continue;
      for (let x = Math.floor((r.cx - r.half * ex) * n); x <= Math.floor((r.cx + r.half * ex) * n); x++) for (let y = Math.floor((r.cy - r.half * ey) * n); y <= Math.floor((r.cy + r.half * ey) * n); y++) if (y >= 0 && y < n && (open || (x >= 0 && x < n))) want.push([x, y, z, ex, ey]);
    }
    const around = (a: number, x: number) => ((x % 2 ** a) + 2 ** a) % 2 ** a, key = (a: number, x: number, y: number, bare = false) => `${kind}${src.url || !dark ? '' : '-nuit'}${bare ? '-muet' : ''}/${a}/${around(a, x)}/${y}`;
    // Au loin, les noms paraîtraient énormes et coupés au bord du détail : on s'en passe
    const mute = (z: number) => !src.url && open && z !== top;
    const redraw = () => {
      this.clearTiles(); this.stale = true;
      for (const [x, y, z, ex, ey] of want) for (let up = 0; up <= Math.min(z, 6); up++) {
        const t = this.cache.get(key(z - up, x >> up, y >> up, mute(z))) ?? this.cache.get(key(z - up, x >> up, y >> up, !mute(z))); if (!t) continue;
        const n = 2 ** z; this.quad(t, z - up, x >> up, y >> up, [x / n, y / n, (x + 1) / n, (y + 1) / n], r, open && z === top ? 2 : 1, ex, ey); break;
      }
    };
    redraw();
    // On attend la fin du geste avant de demander des tuiles
    this.timer = window.setTimeout(() => {
      const still = new Set(want.map(([x, y, z]) => key(z, x, y, mute(z)))); this.line = this.line.filter((a) => still.has(a.id) || (this.cache.delete(a.id), this.asked.delete(a.id), false));
      const fail = (k: string) => { this.cache.delete(k); if (!this.failed) { this.failed = true; this.onFail(); } };
      const got = (k: string, t: THREE.Texture) => {
        t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; this.cache.set(k, t); const most = src.url ? 500 : 110;
        for (const [old, tex] of this.cache) { if (this.cache.size <= most) break; if (tex && !still.has(old)) { tex.dispose(); (tex.image as ImageBitmap).close?.(); this.cache.delete(old); } }
        if (run === this.run) redraw();
      };
      // Le lointain d'abord : quelques tuiles couvrent toute la vue. Puis le détail, en partant du milieu
      const far = (t: number[]) => Math.hypot((t[0] + 0.5) / 2 ** t[2] - r.cx, (t[1] + 0.5) / 2 ** t[2] - r.cy); if (!src.url) want.sort((p, q) => p[2] - q[2] || far(p) - far(q));
      for (const [x, y, z] of want) {
        const k = key(z, x, y, mute(z)); if (this.cache.has(k)) continue;
        this.cache.set(k, null);
        if (!src.url) { this.paint({ id: k, z, x: around(z, x), y, size: light ? 512 : 768, dark, names: !mute(z) }, (image) => { if (!image) { fail(k); return; } const t = new THREE.Texture(image); t.flipY = false; got(k, t); }); continue; }
        const img = new Image(); img.crossOrigin = 'anonymous';
        img.onerror = () => fail(k); img.onload = () => got(k, new THREE.Texture(img));
        img.src = src.url(z, around(z, x), y);
      }
    }, 200);
  }
  private clearTiles() { for (const m of [...this.tiles.children] as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[]) { m.geometry.dispose(); m.material.dispose(); m.removeFromParent(); } }
  /** Dessine la part `box` (en coordonnées du monde) d'une tuile, coupée au bord de la table */
  private quad(t: THREE.Texture, z: number, x: number, y: number, box: [number, number, number, number], r: Region, order: number, ex: number, ey: number) {
    const n = 2 ** z, c = TABLE / 2, sx = (v: number) => Math.max(-ex, Math.min(ex, (v - r.cx) / r.half)), sy = (v: number) => Math.max(-ey, Math.min(ey, (v - r.cy) / r.half));
    const x0 = sx(box[0]), y0 = sy(box[1]), x1 = sx(box[2]), y1 = sy(box[3]); if (x1 <= x0 || y1 <= y0) return;
    const u = (s: number) => (r.cx + s * r.half) * n - x, w = (s: number) => 1 - ((r.cy + s * r.half) * n - y);
    const g = new THREE.PlaneGeometry((x1 - x0) * c, (y1 - y0) * c).rotateX(-Math.PI / 2);
    g.setAttribute('uv', new THREE.Float32BufferAttribute([u(x0), w(y0), u(x1), w(y0), u(x0), w(y1), u(x1), w(y1)], 2));
    const m = new THREE.Mesh(g, fade(new THREE.MeshBasicMaterial({ toneMapped: false, map: t, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })));
    m.position.set(((x0 + x1) / 2) * c, order > 1 ? 0.0008 : 0, ((y0 + y1) / 2) * c); m.renderOrder = order > 1 ? 0 : -1; this.tiles.add(m);
  }
}
