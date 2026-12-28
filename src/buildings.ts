/** Bâtiments en volume : emprises et hauteurs d'OpenStreetMap, servies par OpenFreeMap, la source de ZeroNeurone. */
import * as THREE from 'three';
import earcut from 'earcut';
import { PbfReader } from 'pbf';
import { VectorTile, classifyRings } from '@mapbox/vector-tile';
import { OPEN, TABLE, WIDE, type Region } from './layout';
import { DARK, type Theme } from './labels';
import { LIFT, type Terrain } from './terrain';

const HOST = 'https://tiles.openfreemap.org/planet', Z = 14, N = 2 ** Z;
export const CREDIT = '© OpenFreeMap © OpenMapTiles © OpenStreetMap';
/** Au-delà de cette étendue, les bâtiments seraient trop petits et trop nombreux. Le téléphone en porte moins */
export const NEAR = 3.2e-5, NEAR_VR = 1.8e-5;
const CELLS = 48, KEEP = 24;

/** Une emprise : anneaux à plat (x, y de 0 à 1 dans la tuile), hauteur et base en mètres */
export interface Block { rings: number[][]; top: number; base: number; box: [number, number, number, number] }
export function readBlocks(buf: ArrayBuffer): Block[] {
  const layer = new VectorTile(new PbfReader(new Uint8Array(buf))).layers.building, out: Block[] = []; if (!layer) return out;
  for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i); if (f.type !== 3 || f.properties.hide_3d) continue;
    const top = Number(f.properties.render_height ?? 5), base = Math.min(Number(f.properties.render_min_height ?? 0), top); if (!(top > base)) continue;
    for (const poly of classifyRings(f.loadGeometry())) {
      const box: Block['box'] = [Infinity, Infinity, -Infinity, -Infinity];
      const rings = poly.map((r) => { const v: number[] = []; for (let k = 0; k < r.length - 1; k++) { const x = r[k].x / layer.extent, y = r[k].y / layer.extent; v.push(x, y); box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); } return v; }).filter((r) => r.length >= 6);
      if (rings.length) out.push({ rings, top, base, box });
    }
  }
  return out;
}
/** Toits et murs réunis en un seul maillage par tuile. `roof` vaut 1 sur les toits */
export function buildGeometry(blocks: Block[]): THREE.BufferGeometry {
  const p: number[] = [], n: number[] = [], roof: number[] = [], shade: number[] = [], foot: number[] = [], idx: number[] = [];
  for (const b of blocks) {
    const from = p.length;
    const flat = b.rings.flat(), holes: number[] = []; let c = 0; for (const r of b.rings) { if (c) holes.push(c); c += r.length / 2; }
    const at = p.length / 3; for (let i = 0; i < flat.length; i += 2) { p.push(flat[i], b.top, flat[i + 1]); n.push(0, 1, 0); roof.push(1); shade.push(1); }
    // L'axe des y de la tuile descend vers le sud, comme z ici : on inverse le sens pour que le toit regarde le ciel
    const t = earcut(flat, holes); for (let i = 0; i < t.length; i += 3) { const [q, r, s] = [t[i], t[i + 1], t[i + 2]], up = (flat[r * 2] - flat[q * 2]) * (flat[s * 2 + 1] - flat[q * 2 + 1]) - (flat[s * 2] - flat[q * 2]) * (flat[r * 2 + 1] - flat[q * 2 + 1]) < 0; idx.push(at + q, at + (up ? r : s), at + (up ? s : r)); }
    b.rings.forEach((r, hole) => {
      // Les murs regardent dehors, quel que soit le sens du tracé ; ceux d'une cour regardent la cour
      let area = 0; for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length; area += r[i] * r[j + 1] - r[j] * r[i + 1]; }
      const back = area > 0 === hole > 0;
      for (let i = 0; i < r.length; i += 2) {
      const o = (i + 2) % r.length, a = back ? o : i, j = back ? i : o, x0 = r[a], y0 = r[a + 1], x1 = r[j], y1 = r[j + 1], len = Math.hypot(x1 - x0, y1 - y0); if (len < 1e-7) continue;
      const k = p.length / 3, nx = (y1 - y0) / len, nz = -(x1 - x0) / len;
      p.push(x0, b.base, y0, x1, b.base, y1, x1, b.top, y1, x0, b.top, y0); for (let q = 0; q < 4; q++) { n.push(nx, 0, nz); roof.push(0); } shade.push(0.62, 0.62, 0.95, 0.95); idx.push(k, k + 2, k + 1, k, k + 3, k + 2);
      }
    });
    // Sur une pente, tout l'immeuble se pose à la hauteur de son milieu
    for (let i = from; i < p.length; i += 3) foot.push((b.box[0] + b.box[2]) / 2, (b.box[1] + b.box[3]) / 2);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('roof', new THREE.Float32BufferAttribute(roof, 1)); g.setAttribute('shade', new THREE.Float32BufferAttribute(shade, 1)); g.setAttribute('foot', new THREE.Float32BufferAttribute(foot, 2)); g.setIndex(idx); return g;
}
/** Hauteur des bâtiments à moins de `r` d'un point, en coordonnées de tuile */
export class Heights {
  private cells = new Map<number, Block[]>();
  constructor(blocks: Block[]) {
    const c = (v: number) => Math.max(0, Math.min(CELLS - 1, Math.floor(v * CELLS)));
    for (const b of blocks) for (let x = c(b.box[0]); x <= c(b.box[2]); x++) for (let y = c(b.box[1]); y <= c(b.box[3]); y++) { const k = x * CELLS + y, l = this.cells.get(k); if (l) l.push(b); else this.cells.set(k, [b]); }
  }
  at(x: number, y: number, r: number): number {
    let h = 0; const lo = (v: number) => Math.max(0, Math.floor((v - r) * CELLS)), hi = (v: number) => Math.min(CELLS - 1, Math.floor((v + r) * CELLS));
    for (let i = lo(x); i <= hi(x); i++) for (let j = lo(y); j <= hi(y); j++) for (const b of this.cells.get(i * CELLS + j) ?? []) {
      if (b.top <= h || x + r < b.box[0] || x - r > b.box[2] || y + r < b.box[1] || y - r > b.box[3]) continue;
      if (touches(b.rings, x, y, r)) h = b.top;
    }
    return h;
  }
}
/** Le point est dans l'emprise, ou à moins de `r` d'un de ses murs */
function touches(rings: number[][], x: number, y: number, r: number): boolean {
  let inside = false;
  for (const v of rings) for (let i = 0, j = v.length - 2; i < v.length; j = i, i += 2) {
    const ax = v[j], ay = v[j + 1], bx = v[i], by = v[i + 1], dx = bx - ax, dy = by - ay;
    if (ay > y !== by > y && x < ax + ((y - ay) / dy) * dx) inside = !inside;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); if (Math.hypot(x - ax - dx * t, y - ay - dy * t) < r) return true;
  }
  return inside;
}

/** Pose un immeuble sur le relief. Ses murs descendent un peu plus bas, pour ne pas flotter du côté de la pente */
const SIT = `attribute vec2 foot;\n${LIFT}
float sit(vec3 p) { if (hScale.x <= 0.) return p.y; mat4 m = toTable * modelMatrix; return (p.y <= 0. ? -12. : p.y) + ground((m * vec4(foot.x, 0., foot.y, 1.)).xz) / max(1e-9, length(m[1].xyz)); }`;
interface Tile { x: number; y: number; mesh: THREE.Mesh | null; heights: Heights | null; rise: number; used: number }
export class Buildings {
  group = new THREE.Group();
  onLoad: () => void = () => {}; onFail: () => void = () => {};
  private tiles = new Map<string, Tile>(); private template: Promise<string> | null = null;
  private region: Region | null = null; private want = new Set<string>(); private timer = 0; private clock = 0; private failed = false; private queue: Promise<void> = Promise.resolve();
  /** Vue de dessus du fond satellite, posée sur les toits */
  private photo = { value: null as THREE.Texture | null }; private usePhoto = { value: 0 }; private span = { value: new THREE.Vector2(1, 1) };
  private toTable = { value: new THREE.Matrix4() };
  private wall = { value: new THREE.Color() }; private top = { value: new THREE.Color() };
  readonly planes = [new THREE.Plane(), new THREE.Plane(), new THREE.Plane(), new THREE.Plane()];
  private material = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  /** Dans l'ombre portée aussi, l'immeuble suit le terrain */
  private shadow = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  constructor(terrain: Terrain) {
    this.group.visible = false; this.shadow.onBeforeCompile = (s) => { Object.assign(s.uniforms, terrain.u, { toTable: this.toTable }); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${SIT}`).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y = sit(transformed);'); };
    this.material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, terrain.u, { photo: this.photo, usePhoto: this.usePhoto, span: this.span, toTable: this.toTable, wallColor: this.wall, roofColor: this.top });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float roof; attribute float shade; varying float vRoof; varying float vShade; varying vec2 vPlan;\n' + SIT).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y = sit(transformed);\nvRoof = roof; vShade = shade; vPlan = (toTable * modelMatrix * vec4(position, 1.0)).xz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRoof; varying float vShade; varying vec2 vPlan; uniform sampler2D photo; uniform float usePhoto; uniform vec2 span; uniform vec3 wallColor; uniform vec3 roofColor;')
        .replace('#include <color_fragment>', '#include <color_fragment>\nvec4 seen = texture2D(photo, vec2(0.5 + vPlan.x / span.x, 0.5 - vPlan.y / span.y));\ndiffuseColor.rgb = mix(wallColor * vShade, mix(roofColor, seen.rgb * 1.15, usePhoto * seen.a), step(0.5, vRoof));');
    };
  }
  /** Taille d'un mètre sur la carte */
  static metre(r: Region) { const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * r.cy))); return TABLE / 2 / (r.half * 40075016 * Math.cos(lat)); }
  update(r: Region | null, theme: Theme, open: boolean, photo: THREE.Texture | null) {
    this.region = r; this.group.visible = !!r; clearTimeout(this.timer); if (!r) return;
    const dark = theme === DARK; this.wall.value.set(dark ? '#5d564e' : '#d4cfc8'); this.top.value.set(dark ? '#6d655c' : '#e6e1d9');
    this.photo.value = photo; this.usePhoto.value = photo ? 1 : 0; this.span.value.set(TABLE * (open ? OPEN : WIDE), TABLE * (open ? OPEN : 1));
    this.material.clippingPlanes = open ? null : this.planes;
    const ex = r.half * (open ? 2.3 : WIDE), ey = r.half * (open ? 2.3 : 1); this.want.clear(); const c = TABLE / 2, m = Buildings.metre(r);
    for (let x = Math.floor((r.cx - ex) * N); x <= Math.floor((r.cx + ex) * N); x++) for (let y = Math.floor((r.cy - ey) * N); y <= Math.floor((r.cy + ey) * N); y++) if (x >= 0 && y >= 0 && x < N && y < N) this.want.add(`${x}/${y}`);
    for (const [k, t] of this.tiles) if (t.mesh) {
      t.mesh.visible = this.want.has(k); if (!t.mesh.visible) continue; t.used = ++this.clock;
      t.mesh.position.set(((t.x / N - r.cx) / r.half) * c, 0.0015, ((t.y / N - r.cy) / r.half) * c); t.mesh.scale.set(c / N / r.half, m * Math.max(0.001, t.rise), c / N / r.half);
    }
    // On attend la fin du geste avant de demander des tuiles
    this.timer = window.setTimeout(() => { for (const k of this.want) if (!this.tiles.has(k)) this.fetch(k); }, 250);
  }
  setPhoto(t: THREE.Texture | null) { this.photo.value = t; this.usePhoto.value = t ? 1 : 0; }
  private fetch(key: string) {
    const [x, y] = key.split('/').map(Number), t: Tile = { x, y, mesh: null, heights: null, rise: 0, used: ++this.clock }; this.tiles.set(key, t);
    // L'adresse des tuiles change à chaque mise à jour des données : le service la donne
    this.template ??= fetch(HOST).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then((j) => { const u = String(j.tiles?.[0] ?? ''); if (!u.startsWith('https://tiles.openfreemap.org/')) throw new Error('adresse inattendue'); return u; });
    const data = this.template.then((u) => fetch(u.replace('{z}', String(Z)).replace('{x}', String(x)).replace('{y}', String(y)))).then((r) => { if (r.status === 404 || r.status === 204) return new ArrayBuffer(0); if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); });
    data.catch(() => {});
    // Une tuile à la fois, avec une pause entre deux, pour garder une image fluide
    this.queue = this.queue.then(async () => {
      try {
        const buf = await data; if (this.tiles.get(key) !== t) return; await new Promise((ok) => setTimeout(ok, 16));
        const blocks = buf.byteLength ? readBlocks(buf) : []; await new Promise((ok) => setTimeout(ok, 16));
        t.heights = new Heights(blocks); t.mesh = new THREE.Mesh(buildGeometry(blocks), this.material); t.mesh.customDepthMaterial = this.shadow; t.mesh.castShadow = t.mesh.receiveShadow = true; t.mesh.frustumCulled = false; t.mesh.visible = false; this.group.add(t.mesh);
        this.failed = false; this.drop(); this.onLoad();
      } catch { this.tiles.delete(key); this.template = null; if (!this.failed) { this.failed = true; this.onFail(); } }
    });
  }
  private drop() {
    const old = [...this.tiles].filter(([k, t]) => t.mesh && !this.want.has(k)).sort((a, b) => a[1].used - b[1].used);
    while (this.tiles.size > KEEP && old.length) { const [k, t] = old.shift()!; t.mesh!.geometry.dispose(); t.mesh!.removeFromParent(); this.tiles.delete(k); }
  }
  /** Les immeubles sortent de terre à leur arrivée */
  step(dt: number, table: THREE.Object3D) {
    if (!this.region || !this.group.visible) return; const m = Buildings.metre(this.region);
    for (const t of this.tiles.values()) if (t.mesh?.visible && t.rise < 1) { t.rise = Math.min(1, t.rise + dt / 500); t.mesh.scale.y = m * Math.max(0.001, 1 - (1 - t.rise) ** 3); }
    this.toTable.value.copy(table.matrixWorld).invert();
    if (this.material.clippingPlanes) [[1, 0, WIDE], [-1, 0, WIDE], [0, 1, 1], [0, -1, 1]].forEach(([x, z, d], i) => this.planes[i].set(new THREE.Vector3(x, 0, z), (d * TABLE) / 2).applyMatrix4(table.matrixWorld));
  }
  /** Hauteur à dégager au-dessus d'un point du monde, à l'échelle de la carte */
  roof(mx: number, my: number): number {
    const t = this.region && this.tiles.get(`${Math.floor(mx * N)}/${Math.floor(my * N)}`); if (!t?.heights) return 0;
    const m = Buildings.metre(this.region!), h = t.heights.at(mx * N - t.x, my * N - t.y, (0.05 / (TABLE / 2)) * this.region!.half * N); return h * m;
  }
  get busy() { return [...this.want].some((k) => !this.tiles.get(k)?.mesh); }
  get count() { let n = 0; for (const t of this.tiles.values()) if (t.mesh?.visible) n += t.mesh.geometry.index!.count / 3; return n; }
}
