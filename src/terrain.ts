/** Relief du sol : altitudes « Terrain Tiles » (Mapzen, hébergées par AWS), la source de ZeroNeurone. Demandées en ligne, seulement si on les veut. */
import * as THREE from 'three';
import { OPEN, TABLE, WIDE, type Region } from './layout';

const HOST = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium', PX = 256, C = TABLE / 2;
/** Au-delà de ce zoom, les tuiles n'apportent plus de détail : les mesures sont espacées de 30 m environ */
const DEEPEST = 13;
export const RELIEF_CREDIT = 'Relief : Mapzen, SRTM, EU-DEM, USGS';
/** Où le sol redevient plat sur la carte ouverte, en demi-tables : une montagne ne doit pas cacher la vue */
const CALM = [2, 3.3], FAR = 3.4, BLOCK = 32;

/** Altitudes d'une image « terrarium », en mètres. Le fond des mers est ramené à zéro */
export function readHeights(rgba: Uint8ClampedArray | Uint8Array): Float32Array {
  const h = new Float32Array(rgba.length / 4); for (let i = 0; i < h.length; i++) h[i] = Math.max(0, rgba[i * 4] * 256 + rgba[i * 4 + 1] + rgba[i * 4 + 2] / 256 - 32768); return h;
}
/** Taille réelle d'une demi-carte, en mètres */
const metres = (r: Region) => r.half * 40075016 * Math.cos(Math.atan(Math.sinh(Math.PI * (1 - 2 * r.cy))));
/** Vu de loin, un relief à l'échelle serait invisible : on l'exagère d'autant plus que la zone est vaste. Fidèle sous 10 km */
export const exaggeration = (r: Region) => Math.max(1, Math.min(60, (metres(r) / 10_000) ** 0.6));

interface Patch { z: number; x: number; y: number; w: number; h: number; m: Float32Array; mean: Float32Array; gw: number; gh: number }
const step = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** À insérer dans un nuanceur : hauteur du sol sous un point de la carte */
export const LIFT = `uniform highp sampler2D hMap; uniform vec4 hBox; uniform vec2 hSize; uniform vec4 hScale; uniform mat4 toTable;
float hAt(ivec2 p) { return texelFetch(hMap, clamp(p, ivec2(0), ivec2(hSize) - 1), 0).r; }
float hCalm(vec2 p) { return hScale.w > .5 ? 1. - smoothstep(${CALM[0].toFixed(2)}, ${CALM[1].toFixed(2)}, length(p) / ${C.toFixed(3)}) : 1.; }
float ground(vec2 p) {
  if (hScale.x <= 0.) return 0.; vec2 t = p * hBox.zw + hBox.xy, q = t - .5, i = floor(q), f = q - i; ivec2 a = ivec2(i);
  float h = mix(mix(hAt(a), hAt(a + ivec2(1, 0)), f.x), mix(hAt(a + ivec2(0, 1)), hAt(a + 1), f.x), f.y);
  vec2 e = min(t, hSize - t); return (h - hScale.y) * hScale.x * hScale.z * hCalm(p) * smoothstep(0., 24., min(e.x, e.y));
}`;

export class Terrain {
  readonly u = { hMap: { value: null as THREE.Texture | null }, sMap: { value: null as THREE.Texture | null }, hBox: { value: new THREE.Vector4() }, hSize: { value: new THREE.Vector2(1, 1) }, hScale: { value: new THREE.Vector4() }, toTable: { value: new THREE.Matrix4() } };
  onLoad: () => void = () => {}; onFail: () => void = () => {};
  private patch: Patch | null = null; private tiles = new Map<string, Promise<Float32Array | null>>(); private run = 0; private timer = 0; private asked = ''; private failed = false; private rise = 0; private open = true;
  /** Demandé et visible dans la vue en cours, avec des altitudes reçues */
  get on() { return this.u.hScale.value.x > 0; }
  busy = false;
  /** `low` : le sol passe sous le plan de la carte, pour laisser la place au temps. `light` : moins de détail, pour un téléphone */
  update(r: Region | null, open: boolean, low: boolean, light: boolean) {
    this.open = open; if (!r) { this.u.hScale.value.set(0, 0, 0, 0); this.rise = 0; this.asked = ''; this.run++; clearTimeout(this.timer); this.busy = false; return; }
    this.want(r, open, light); const p = this.patch; if (!p) { this.u.hScale.value.x = 0; return; }
    const n = 2 ** p.z * PX, k = (r.half / C) * n; this.u.hBox.value.set(r.cx * n - p.x * PX, r.cy * n - p.y * PX, k, k); this.u.hSize.value.set(p.w, p.h);
    const x = exaggeration(r) * (low ? 0.6 : 1); this.u.hScale.value.set((C / metres(r)) * x, this.base(r, low), this.rise, +open);
  }
  /** Altitude posée au niveau de la carte : la moyenne autour du centre, ou un sommet. Elle glisse sans à-coup quand on se déplace */
  private base(r: Region, low: boolean): number {
    const p = this.patch!, n = (2 ** p.z * PX) / BLOCK, x = r.cx * n - (p.x * PX) / BLOCK - 0.5, y = r.cy * n - (p.y * PX) / BLOCK - 0.5, s = Math.max(0.7, r.half * n * (low ? 1 : 0.8)), pow = low ? 6 : 1; let a = 0, b = 0;
    for (let j = Math.max(0, Math.floor(y - 3 * s)); j <= Math.min(p.gh - 1, Math.ceil(y + 3 * s)); j++) for (let i = Math.max(0, Math.floor(x - 3 * s)); i <= Math.min(p.gw - 1, Math.ceil(x + 3 * s)); i++) { const w = Math.exp(-((i - x) ** 2 + (j - y) ** 2) / (2 * s * s)); a += w * p.mean[j * p.gw + i] ** pow; b += w; }
    return b ? (a / b) ** (1 / pow) * (low ? 1.15 : 1) : 0;
  }
  /** Hauteur du sol sous un point de la carte, la même que celle du dessin */
  ground(x: number, z: number): number {
    const p = this.patch, s = this.u.hScale.value, b = this.u.hBox.value; if (!p || s.x <= 0) return 0;
    const u = x * b.z + b.x, v = z * b.w + b.y, i = Math.floor(u - 0.5), j = Math.floor(v - 0.5), f = u - 0.5 - i, g = v - 0.5 - j, at = (a: number, c: number) => p.m[Math.max(0, Math.min(p.h - 1, c)) * p.w + Math.max(0, Math.min(p.w - 1, a))];
    const h = (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g;
    return (h - s.y) * s.x * (this.open ? 1 - step(CALM[0], CALM[1], Math.hypot(x, z) / C) : 1) * step(0, 24, Math.min(u, v, p.w - u, p.h - v));
  }
  /** Le relief monte à son arrivée */
  step(dt: number) { if (!this.on || this.rise >= 1) return; this.rise = Math.min(1, this.rise + dt / 450); this.u.hScale.value.z = 1 - (1 - this.rise) ** 3; }

  private want(r: Region, open: boolean, light: boolean) {
    const ex = open ? FAR : WIDE, ey = open ? FAR : 1, across = light ? 2.6 : 4.4, z = Math.max(0, Math.min(DEEPEST, Math.floor(Math.log2(across / (2 * ex * r.half))))), n = 2 ** z;
    const x0 = Math.floor((r.cx - ex * r.half) * n), x1 = Math.floor((r.cx + ex * r.half) * n), y0 = Math.max(0, Math.floor((r.cy - ey * r.half) * n)), y1 = Math.min(n - 1, Math.floor((r.cy + ey * r.half) * n)), key = `${z}/${x0}/${x1}/${y0}/${y1}`;
    if (key === this.asked) return; this.asked = key; const run = ++this.run; clearTimeout(this.timer); this.busy = true;
    // On attend la fin du geste avant de demander des tuiles
    this.timer = window.setTimeout(() => this.build(z, x0, x1, y0, y1, run).catch(() => {}), this.patch ? 200 : 0);
  }
  private tile(z: number, x: number, y: number): Promise<Float32Array | null> {
    const n = 2 ** z, key = `${z}/${((x % n) + n) % n}/${y}`, had = this.tiles.get(key); if (had) { this.tiles.delete(key); this.tiles.set(key, had); return had; }
    const t = fetch(`${HOST}/${key}.png`).then((a) => { if (!a.ok) throw new Error(String(a.status)); return a.blob(); })
      // Les couleurs sont des nombres : aucune correction ne doit les toucher
      .then((b) => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })).then((b) => { const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!; c.width = c.height = PX; g.drawImage(b, 0, 0); b.close(); return readHeights(g.getImageData(0, 0, PX, PX).data); })
      .catch(() => { this.tiles.delete(key); return null; });
    this.tiles.set(key, t); if (this.tiles.size > 90) this.tiles.delete(this.tiles.keys().next().value!); return t;
  }
  private async build(z: number, x0: number, x1: number, y0: number, y1: number, run: number) {
    const nx = x1 - x0 + 1, ny = y1 - y0 + 1, list = await Promise.all(Array.from({ length: nx * ny }, (_, i) => this.tile(z, x0 + (i % nx), y0 + Math.floor(i / nx)))); if (run !== this.run) return;
    if (list.every((t) => !t)) { this.busy = false; this.asked = ''; if (!this.failed) { this.failed = true; this.onFail(); } return; } this.failed = false;
    const w = nx * PX, h = ny * PX, m = new Float32Array(w * h); list.forEach((t, i) => { if (t) for (let j = 0; j < PX; j++) m.set(t.subarray(j * PX, (j + 1) * PX), (Math.floor(i / nx) * PX + j) * w + (i % nx) * PX); });
    // Pentes pour l'ombrage, en mètres par mètre ; par bandes, pour garder une image fluide
    const s = new Uint16Array(w * h * 2), half = THREE.DataUtils.toHalfFloat, n = 2 ** z * PX;
    for (let j = 0; j < h; j++) {
      if (j % 128 === 127) { await new Promise((ok) => setTimeout(ok)); if (run !== this.run) return; }
      const cell = (40075016 / n) / Math.cosh(Math.PI * (1 - (2 * (y0 * PX + j + 0.5)) / n)), up = Math.max(0, j - 1) * w, down = Math.min(h - 1, j + 1) * w, row = j * w;
      for (let i = 0; i < w; i++) { const k = (row + i) * 2; s[k] = half((m[row + Math.min(w - 1, i + 1)] - m[row + Math.max(0, i - 1)]) / (2 * cell)); s[k + 1] = half((m[down + i] - m[up + i]) / (2 * cell)); }
    }
    const gw = w / BLOCK, gh = h / BLOCK, mean = new Float32Array(gw * gh); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) mean[Math.floor(j / BLOCK) * gw + Math.floor(i / BLOCK)] += m[j * w + i] / (BLOCK * BLOCK);
    const hMap = new THREE.DataTexture(m, w, h, THREE.RedFormat, THREE.FloatType), sMap = new THREE.DataTexture(s, w, h, THREE.RGFormat, THREE.HalfFloatType); sMap.minFilter = sMap.magFilter = THREE.LinearFilter; hMap.needsUpdate = sMap.needsUpdate = true;
    this.u.hMap.value?.dispose(); this.u.sMap.value?.dispose(); this.u.hMap.value = hMap; this.u.sMap.value = sMap; this.patch = { z, x: x0, y: y0, w, h, m, mean, gw, gh }; this.busy = false; this.onLoad();
  }
}

/** Le sol en relief, d'une seule pièce : fond de carte drapé, ombrage, et tranche visible quand la table a un bord */
export class Ground {
  readonly paper = { far: { value: null as THREE.Texture | null }, near: { value: null as THREE.Texture | null }, papered: { value: new THREE.Vector2() }, span: { value: new THREE.Vector4(1, 1, 1, 1) }, high: { value: new THREE.Color() }, side: { value: 0 } };
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; private look = '';
  constructor(private t: Terrain, fade: <M extends THREE.Material>(m: M, extra?: (s: any) => void) => M) {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), fade(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), (s) => {
      Object.assign(s.uniforms, t.u, this.paper);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float edge; varying vec2 vMap; varying float vEdge; uniform float side;\n${LIFT}`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvMap = position.xz; vEdge = edge; transformed.y = mix(ground(position.xz), side, edge);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vMap; varying float vEdge; uniform sampler2D sMap, far, near; uniform vec2 papered; uniform vec4 span; uniform vec3 high;\n${LIFT}`).replace('#include <color_fragment>', `#include <color_fragment>
        vec2 at = (vMap * hBox.zw + hBox.xy) / hSize, k = texture2D(sMap, at).rg * hScale.z * hCalm(vMap); float tall = clamp((hAt(ivec2(at * hSize))) / 3000., 0., 1.);
        diffuseColor.rgb = mix(diffuseColor.rgb, high, sqrt(tall) * .8 * hCalm(vMap));
        if (papered.x > .5) { vec4 c = texture2D(far, vec2(.5 + vMap.x / span.x, .5 - vMap.y / span.y)); vec2 q = abs(vMap) / span.zw * 2.; if (papered.y > .5 && max(q.x, q.y) < 1.) { vec4 d = texture2D(near, vec2(.5 + vMap.x / span.z, .5 - vMap.y / span.w)); c = mix(c, d, d.a * (1. - smoothstep(.92, 1., max(q.x, q.y)))); } diffuseColor.rgb = mix(diffuseColor.rgb, c.rgb, c.a); }
        // Soleil au nord-ouest, la convention des cartes en relief : l'œil lit alors les creux et les bosses dans le bon sens
        k *= min(steep, 6.); vec3 up = normalize(vec3(-k.x, 1., -k.y)); float sun = dot(up, normalize(vec3(-.55, .75, -.55))) / .694; diffuseColor.rgb *= clamp(.42 + .58 * sun, .3, 1.28);
        diffuseColor.rgb *= 1. - .45 * step(.001, vEdge);`).replace('uniform vec3 high;', 'uniform vec3 high; uniform float steep;');
      s.uniforms.steep = this.steep;
    }));
    this.mesh.frustumCulled = false; this.mesh.visible = false;
  }
  private steep = { value: 1 };
  /** Grille plus serrée au centre sur la carte ouverte, régulière sur la table */
  shape(open: boolean, light: boolean, r: Region) {
    this.steep.value = exaggeration(r); if (!open) { let low = 0; for (let k = -1; k <= 1; k += 0.02) for (const s of [-1, 1]) low = Math.min(low, this.t.ground(k * C * WIDE, s * C), this.t.ground(s * C * WIDE, k * C)); this.paper.side.value = low - 0.07; }
    const key = `${open}|${light}`; if (key === this.look) return; this.look = key;
    const nx = open ? (light ? 150 : 320) : light ? 170 : 260, ny = open ? nx : Math.round(nx / WIDE), hx = C * (open ? OPEN : WIDE), hy = C * (open ? OPEN : 1), at = (i: number, n: number, h: number) => { const s = (i / n) * 2 - 1; return (open ? Math.sign(s) * Math.abs(s) ** 1.5 : s) * h; };
    const p: number[] = [], edge: number[] = [], idx: number[] = [], W = nx + 1; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { p.push(at(i, nx, hx), 0, at(j, ny, hy)); edge.push(0); }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * W + i; idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
    if (!open) {
      const ring: number[] = []; for (let i = 0; i < nx; i++) ring.push(i); for (let j = 0; j < ny; j++) ring.push(j * W + nx); for (let i = nx; i > 0; i--) ring.push(ny * W + i); for (let j = ny; j > 0; j--) ring.push(j * W);
      const from = p.length / 3; for (const a of ring) { const x = p[a * 3], z = p[a * 3 + 2]; p.push(x, 0, z, x, 0, z); edge.push(0.002, 1); }
      ring.forEach((_, i) => { const a = from + i * 2, b = from + ((i + 1) % ring.length) * 2; idx.push(a, a + 1, b, b, a + 1, b + 1); });
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('edge', new THREE.Float32BufferAttribute(edge, 1)); g.setIndex(idx); this.mesh.geometry.dispose(); this.mesh.geometry = g;
  }
}
