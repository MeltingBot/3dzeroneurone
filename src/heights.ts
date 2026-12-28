/** Altitudes du sol : lecture des tuiles et assemblage, sans rien devoir à la page */
import { unzlibSync } from 'fflate';

export const PX = 256, BLOCK = 32;
/** Rectangle de tuiles à un zoom donné */
export interface Area { z: number; x0: number; x1: number; y0: number; y1: number }
export interface Heights { m: Float32Array; slopes: Uint16Array; mean: Float32Array }

/** Altitudes d'une image « terrarium », en mètres. Le fond des mers est ramené à zéro */
export function readHeights(rgba: Uint8ClampedArray | Uint8Array): Float32Array {
  const h = new Float32Array(rgba.length / 4); for (let i = 0; i < h.length; i++) h[i] = Math.max(0, rgba[i * 4] * 256 + rgba[i * 4 + 1] + rgba[i * 4 + 2] / 256 - 32768); return h;
}
/** Lit une image PNG de couleurs sur 8 bits en RGBA, ou rend `null`. Le navigateur sait le faire, mais il passe par la carte graphique et attend son tour à chaque image */
export function readPng(f: Uint8Array): { w: number; h: number; rgba: Uint8Array } | null {
  const v = new DataView(f.buffer, f.byteOffset, f.length); if (f.length < 33 || v.getUint32(0) !== 0x89504e47) return null; const w = v.getUint32(16), h = v.getUint32(20), type = f[25], n = type === 2 ? 3 : type === 6 ? 4 : 0; if (!n || f[24] !== 8 || f[28] || w * h > 1 << 22) return null;
  const parts: Uint8Array[] = []; for (let p = 8; p + 12 <= f.length; ) { const len = v.getUint32(p); if (v.getUint32(p + 4) === 0x49444154) parts.push(f.subarray(p + 8, p + 8 + len)); p += len + 12; }
  const z = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of parts) { z.set(p, o); o += p.length; }
  const row = w * n, raw = unzlibSync(z, { out: new Uint8Array((row + 1) * h) }), rgba = new Uint8Array(w * h * 4); let up = new Uint8Array(row);
  for (let y = 0; y < h; y++) {
    const at = y * (row + 1), kind = raw[at], cur = raw.subarray(at + 1, at + 1 + row); if (kind > 4) return null;
    if (kind) for (let i = 0; i < row; i++) {
      const a = i >= n ? cur[i - n] : 0, b = up[i]; if (kind === 1) cur[i] += a; else if (kind === 2) cur[i] += b; else if (kind === 3) cur[i] += (a + b) >> 1;
      else { const c = i >= n ? up[i - n] : 0, pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); cur[i] += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
    }
    for (let x = 0, i = 0, k = y * w * 4; x < w; x++, i += n, k += 4) { rgba[k] = cur[i]; rgba[k + 1] = cur[i + 1]; rgba[k + 2] = cur[i + 2]; rgba[k + 3] = n === 4 ? cur[i + 3] : 255; } up = cur;
  }
  return { w, h, rgba };
}
const real = new Float32Array(1), bits = new Uint32Array(real.buffer);
/** Nombre sur 16 bits, comme les attend la carte graphique */
export function half(v: number): number {
  real[0] = v; const b = bits[0], sign = (b >>> 16) & 0x8000, e = ((b >>> 23) & 255) - 112; return e <= 0 ? sign : e >= 31 ? sign | 0x7bff : sign | (e << 10) | ((b >>> 13) & 1023);
}
/** Assemble une zone. Une tuile absente est remplacée par la part de la plus proche tuile plus large, agrandie en douceur */
export function assemble(a: Area, get: (z: number, x: number, y: number) => Float32Array | null | undefined): Heights {
  const nx = a.x1 - a.x0 + 1, ny = a.y1 - a.y0 + 1, w = nx * PX, h = ny * PX, m = new Float32Array(w * h);
  for (let ty = 0; ty < ny; ty++) for (let tx = 0; tx < nx; tx++) {
    const x = a.x0 + tx, y = a.y0 + ty, at = ty * PX * w + tx * PX; let up = 0, t = get(a.z, x, y); while (!t && up < a.z) { up++; t = get(a.z - up, x >> up, y >> up); } if (!t) continue;
    if (!up) { for (let j = 0; j < PX; j++) m.set(t.subarray(j * PX, (j + 1) * PX), at + j * w); continue; }
    const k = 1 / 2 ** up, ox = (((x % 2 ** up) + 2 ** up) % 2 ** up) * PX * k, oy = (y % 2 ** up) * PX * k, lim = (v: number) => Math.max(0, Math.min(PX - 1, v));
    for (let j = 0; j < PX; j++) { const v = oy + (j + 0.5) * k - 0.5, j0 = Math.floor(v), g = v - j0, r0 = lim(j0) * PX, r1 = lim(j0 + 1) * PX; for (let i = 0; i < PX; i++) { const u = ox + (i + 0.5) * k - 0.5, i0 = Math.floor(u), f = u - i0, p = lim(i0), q = lim(i0 + 1); m[at + j * w + i] = (t[r0 + p] * (1 - f) + t[r0 + q] * f) * (1 - g) + (t[r1 + p] * (1 - f) + t[r1 + q] * f) * g; } }
  }
  // Pentes pour l'ombrage, en mètres par mètre
  const s = new Uint16Array(w * h * 2), n = 2 ** a.z * PX;
  for (let j = 0; j < h; j++) {
    const cell = (40075016 / n) / Math.cosh(Math.PI * (1 - (2 * (a.y0 * PX + j + 0.5)) / n)), up = Math.max(0, j - 1) * w, down = Math.min(h - 1, j + 1) * w, row = j * w;
    for (let i = 0; i < w; i++) { const k = (row + i) * 2; s[k] = half((m[row + Math.min(w - 1, i + 1)] - m[row + Math.max(0, i - 1)]) / (2 * cell)); s[k + 1] = half((m[down + i] - m[up + i]) / (2 * cell)); }
  }
  const gw = w / BLOCK, mean = new Float32Array(gw * (h / BLOCK)); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) mean[Math.floor(j / BLOCK) * gw + Math.floor(i / BLOCK)] += m[j * w + i] / (BLOCK * BLOCK);
  return { m, slopes: s, mean };
}
/** Tuiles d'une zone, `up` zooms plus haut, le milieu d'abord */
export function cover(a: Area, up = 0): [number, number, number][] {
  const out: [number, number, number][] = [], cx = (a.x0 + a.x1) / 2 / 2 ** up, cy = (a.y0 + a.y1) / 2 / 2 ** up; if (up > a.z) return out;
  for (let y = a.y0 >> up; y <= a.y1 >> up; y++) for (let x = a.x0 >> up; x <= a.x1 >> up; x++) out.push([a.z - up, x, y]); return out.sort((p, q) => Math.hypot(p[1] - cx, p[2] - cy) - Math.hypot(q[1] - cx, q[2] - cy));
}
