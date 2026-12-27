/** Manette : lecture des sticks et boutons, qu'elle soit en Bluetooth, fournie par un casque, ou branchée sur l'autre appareil. */
export interface Pad { lx: number; ly: number; rx: number; ry: number; lt: number; rt: number; mask: number }
/** Dans l'ordre des bits de `mask` */
export const BUTTONS = ['a', 'b', 'x', 'y', 'lb', 'rb', 'left', 'right', 'menu'] as const;
export type Button = (typeof BUTTONS)[number];

/** Zone morte, puis réponse douce près du centre */
export const curve = (v: number) => { const a = Math.abs(v); return a < 0.15 ? 0 : Math.sign(v) * Math.min(1, (a - 0.15) / 0.85) ** 2; };

export function readPad(session: XRSession | null): Pad | null {
  const p: Pad = { lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0, mask: 0 }; let found = false;
  const down = (g: Gamepad, i: number, bit: number) => { if (g.buttons[i]?.pressed) p.mask |= 1 << bit; };
  for (const g of navigator.getGamepads?.() ?? []) {
    if (!g?.connected) continue; found = true;
    p.lx += curve(g.axes[0] ?? 0); p.ly += curve(g.axes[1] ?? 0); down(g, 0, 0); down(g, 1, 1);
    // Petites télécommandes : un stick et deux boutons, sans disposition connue
    if (g.mapping !== 'standard') continue;
    p.rx += curve(g.axes[2] ?? 0); p.ry += curve(g.axes[3] ?? 0); for (let i = 2; i < 6; i++) down(g, i, i);
    p.lt += g.buttons[6]?.value ?? 0; p.rt += g.buttons[7]?.value ?? 0;
    down(g, 14, 6); down(g, 15, 7); down(g, 9, 8);
  }
  for (const s of session?.inputSources ?? []) {
    const g = s.gamepad; if (!g || g.mapping !== 'xr-standard') continue; found = true;
    const left = s.handedness === 'left', x = curve(g.axes[2] ?? 0), y = curve(g.axes[3] ?? 0);
    if (left) { p.lx += x; p.ly += y; p.lt += g.buttons[1]?.value ?? 0; down(g, 4, 2); down(g, 5, 3); } else { p.rx += x; p.ry += y; p.rt += g.buttons[1]?.value ?? 0; down(g, 4, 0); down(g, 5, 1); }
    down(g, 0, 0);
  }
  if (!found) return null;
  for (const k of ['lx', 'ly', 'rx', 'ry', 'lt', 'rt'] as const) p[k] = Math.max(-1, Math.min(1, p[k]));
  return p;
}
export const packPad = (p: Pad) => new Float32Array([p.lx, p.ly, p.rx, p.ry, p.lt, p.rt, p.mask]);
export const unpackPad = (a: Float32Array): Pad => ({ lx: a[0], ly: a[1], rx: a[2], ry: a[3], lt: a[4], rt: a[5], mask: a[6] });

/** Boutons nouvellement enfoncés */
export class PadEdges {
  private mask = 0;
  pressed(p: Pad): Button[] { const fresh = p.mask & ~this.mask; this.mask = p.mask; return BUTTONS.filter((_, i) => fresh & (1 << i)); }
}
/** Rejoint la vitesse demandée en douceur : une rotation qui part ou s'arrête net gêne dans un casque */
export const glide = (v: number, to: number, dt: number) => { const n = v + (to - v) * (1 - Math.exp(-dt / 110)); return Math.abs(n) < 0.004 && !to ? 0 : n; };
