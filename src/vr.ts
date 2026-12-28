/** Téléphone dans un Cardboard : on regarde, on attend, c'est validé. Aucun bouton physique. */
import * as THREE from 'three';
import { StereoEffect } from 'three/examples/jsm/effects/StereoEffect.js';
import { Board, clip, type Theme } from './labels';
import type { Hit, View } from './view';
import type { Mode } from './layout';

export const DWELL = 1500;
/** Commandes sans conséquence : on attend moins */
const QUICK = 900;
const GRACE = 150;

/** Le regard posé sur une cible assez longtemps la valide une fois. Détourner les yeux annule. */
export class Dwell {
  key: string | null = null; progress = 0;
  private since = 0; private lost = 0; private fired = false;
  /** Validé autrement, à la manette : l'attente en cours ne doit pas valider une seconde fois */
  skip(key: string | null, now: number) { this.key = key; this.since = now; this.lost = 0; this.consume(); }
  consume() { this.fired = true; this.progress = 0; }
  /** `wait` : durée du regard ; `again` : la commande se répète tant qu'on la fixe */
  update(key: string | null, now: number, wait = DWELL, again = false): boolean {
    if (key !== this.key) {
      // Un tremblement bref ne remet pas l'anneau à zéro
      if (key === null && this.key !== null && !this.fired) { if (!this.lost) this.lost = now; if (now - this.lost < GRACE) return false; }
      this.key = key; this.since = now; this.fired = false; this.progress = 0; this.lost = 0; return false;
    }
    this.lost = 0;
    if (key === null || this.fired) { this.progress = 0; return false; }
    this.progress = Math.min(1, (now - this.since) / wait);
    if (this.progress < 1) return false;
    this.fired = !again; this.since = now; this.progress = 0; return true;
  }
}

interface Zone { x: number; y: number; w: number; h: number; label: string; on?: boolean; key: string; run: () => void; again?: boolean }
export interface VrHost {
  view: View; theme(): Theme;
  modes: { id: Mode | 'list'; label: string }[]; current(): Mode | 'list'; setMode(m: Mode | 'list'): void;
  select(h: Hit | null): void; card(h: Hit): { title: string; lines: string[] };
  /** Navigation dans le temps : null si le mode ou le dossier ne s'y prête pas */
  /** Onglets du dossier : le nom de celui qui est ouvert, et le passage au suivant */
  tabs(): { text: string; on: boolean; next(): void } | null;
  time(): { on: boolean; text: string; playing: boolean; toggle(): void; step(d: number): void; play(): void } | null;
  /** Éléments proches réunis : null hors des cartes */
  groups(): { on: boolean; toggle(): void } | null;
  /** Disposition du graphe et passage à la suivante : null dans les autres vues */
  shape(): { text: string; next(): void } | null;
  /** Bâtiments en volume : null hors de la carte */
  built(): { on: boolean; toggle(): void } | null;
  hills(): { on: boolean; toggle(): void } | null;
  /** Rotation faite à la manette : les commandes tournent avec la personne */
  heading(): number;
  rows(): { node: number; cells: string[] }[]; recentre(): void; exit(): void;
}

/** Fixer le vide ferme la fiche, comme un clic à côté sur PC */
const EMPTY = 'vide';
/** Direction de la pastille du menu : à gauche, à hauteur des yeux */
const HOME = -0.58;
const ROWS = 8, UP = new THREE.Vector3(0, 1, 0);
export class VrUi {
  group = new THREE.Group();
  dwell = new Dwell();
  /** Le menu s'ouvre à hauteur des yeux, à côté de la scène. Fermé, il tient dans une petite pastille sur le côté */
  private bar = new Board(0.92, 1.04, 800); private pill = new Board(0.3, 0.13, 900); private pillAz = HOME; private opened = false; private away = 0; private fresh = false;
  private card: Board | null = null; private list: Board | null = null;
  /** Ce que vise le regard, en clair, pour l'écran du PC */
  aim = '';
  private page = 0; private zones = new Map<Board, Zone[]>(); private hover = '';
  private dot: THREE.Mesh; private track: THREE.Mesh; private arc: THREE.Mesh;
  constructor(private host: VrHost) {
    const mat = (o = 1) => new THREE.MeshBasicMaterial({ depthTest: false, transparent: true, opacity: o, fog: false });
    this.dot = new THREE.Mesh(new THREE.CircleGeometry(0.006, 20), mat()); this.track = new THREE.Mesh(new THREE.RingGeometry(0.026, 0.033, 40), mat(0.3)); this.arc = new THREE.Mesh(new THREE.RingGeometry(0.026, 0.033, 40), mat());
    for (const m of [this.dot, this.track, this.arc]) { m.renderOrder = 40; this.group.add(m); }
    this.bar.mesh.renderOrder = 24; this.pill.mesh.renderOrder = 22; this.bar.mesh.visible = false; this.put(this.pill, HOME, 0, 1.7); this.refresh();
  }
  private put(b: Board, az: number, el: number, d: number) {
    b.mesh.position.set(Math.sin(az) * Math.cos(el) * d, Math.sin(el) * d, -Math.cos(az) * Math.cos(el) * d);
    b.mesh.lookAt(0, 0, 0); this.group.add(b.mesh);
  }
  /** Ouvre le menu à la place de la pastille, un peu plus loin du centre : la scène reste dégagée. À la manette, il s'ouvre à gauche du regard */
  openMenu(az?: number) {
    this.opened = true; this.away = 0; this.fresh = true; this.bar.mesh.visible = true; this.pill.mesh.visible = false;
    this.put(this.bar, az === undefined ? this.lastYaw - 0.7 : az + (az > this.lastYaw + 0.05 ? 0.12 : -0.12), 0, 1.7); this.refresh();
  }
  closeMenu() { if (!this.opened) return; this.opened = false; this.fresh = true; this.bar.mesh.visible = false; this.pill.mesh.visible = true; }
  toggleMenu() { if (this.opened) this.closeMenu(); else this.openMenu(); }
  private lastYaw = 0;
  /** La pastille attend sur le côté gauche de la scène. Si l'on se tourne loin, elle rejoint le bord du champ */
  private follow(yaw: number, now: number, dt: number, onUi: boolean) {
    this.lastYaw = yaw; const wrapA = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), off = wrapA(this.pillAz - yaw);
    if (Math.abs(off) > 0.25) { if (Math.abs(off) > 1.2) this.to = Math.abs(wrapA(HOME - yaw)) <= 1.2 ? HOME : yaw + (wrapA(yaw) > 0 ? -0.55 : 0.55); else if (Math.abs(wrapA(yaw)) < 0.3) this.to = HOME; }
    const d = wrapA(this.to - this.pillAz); if (Math.abs(d) > 0.002) { this.pillAz += d * (1 - Math.exp(-dt / 180)); this.put(this.pill, this.pillAz, 0, 1.7); }
    // Un menu oublié se referme : il ne doit pas rester devant la scène
    if (!this.opened || onUi) this.away = 0; else if (!this.away) this.away = now; else if (now - this.away > 6000) this.closeMenu();
  }
  private to = HOME; private time = 0;
  private paint(b: Board, extra?: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
    const t = this.host.theme(), zones = this.zones.get(b) ?? [];
    b.draw((g, w, h) => {
      g.fillStyle = t.bg; g.globalAlpha = 0.94; g.fillRect(0, 0, w, h); g.globalAlpha = 1; g.strokeStyle = t.line; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, h - 2);
      extra?.(g, w, h);
      for (const z of zones) {
        const hot = z.key === this.hover, x = z.x * w, y = z.y * h, zw = z.w * w, zh = z.h * h;
        if (z.on || hot) { g.fillStyle = z.on ? t.accent : t.line; g.fillRect(x, y, zw, zh); }
        g.strokeStyle = hot ? t.ink : t.line; g.strokeRect(x, y, zw, zh);
        if (z.label) { g.fillStyle = z.on ? t.bg : t.ink; g.font = Board.font(0.037 * b.scale, z.on); g.textAlign = 'center'; g.fillText(z.label, x + zw / 2, y + zh / 2, zw - 8); g.textAlign = 'left'; }
      }
    });
  }
  refresh() {
    const h = this.host, v = h.view, cur = h.current(), sel = v.selected;
    type Item = [string, string, () => void, boolean?, boolean?];
    const t = h.time(), g = h.tabs(), form = h.shape(), near = h.groups(), cell = ([key, label, run, on, again]: Item, x: number, w: number, line: number): Zone => ({ key, label, run, on, again, x: x + 0.012, y: 0.012 + line * 0.109, w: w - 0.024, h: 0.095 });
    // Deux colonnes : les vues à gauche, les gestes à droite. Le temps en dessous, sur toute la largeur
    const views: Item[] = h.modes.map((m) => [`m-${m.id}`, m.label, () => { this.closeMenu(); h.setMode(m.id); }, m.id === cur]);
    const acts: Item[] = [
      ['shut', 'Fermer', () => this.closeMenu()],
      ['near', 'Approcher', () => { if (v.onMap) v.zoomMap(2); else if (sel) v.bring(sel, 1.7, 1.9); else v.zoom(1.5); }, false, true],
      ['far', 'Reculer', () => (v.onMap ? v.zoomMap(0.5) : v.zoom(1 / 1.5)), false, true],
      ['spin', 'Rotation', () => { v.spin = !v.spin; }, v.spin],
      ['names', 'Libellés', () => v.setQuiet(!v.quiet), v.names && !v.quiet],
      ['home', 'Réinitialiser', () => { this.closeMenu(); h.select(null); v.overview(); h.recentre(); }],
    ];
    if (h.hills()) views.push(['hills', 'Relief', () => h.hills()?.toggle(), h.hills()!.on]);
    if (h.built()) views.push(['city', 'Bâtiments', () => h.built()?.toggle(), h.built()!.on]);
    this.zones.set(this.bar, [
      ...views.map((q, i) => cell(q, 0, 0.5, i)), ...acts.map((q, i) => cell(q, 0.5, 0.5, i)),
      ...(t ? [cell(['time', t.on ? t.text : 'Temporel', () => { this.fresh = true; t.toggle(); }, t.on], 0, g ? 0.5 : 1, 6)] : []),
      ...(g ? [cell(['tabs', g.text, () => g.next(), g.on], t ? 0.5 : 0, t ? 0.5 : 1, 6)] : []),
      ...(t?.on ? ([['tb', 'Précédente', () => t.step(-1), false, true], ['tp', t.playing ? 'Pause' : 'Lire', () => t.play(), t.playing], ['tn', 'Suivante', () => t.step(1), false, true]] as Item[]).map((q, i) => cell(q, i / 3, 1 / 3, 7)) : []),
      ...(near ? [cell(['groups', 'Regrouper', () => near.toggle(), near.on], 0, 0.5, 8)] : form ? [cell(['shape', form.text, () => form.next()], 0, 0.5, 8)] : []), cell(['exit', 'Quitter la VR', () => h.exit()], near || form ? 0.5 : 0.25, 0.5, 8),
    ]);
    this.zones.set(this.pill, [{ key: 'menu', label: 'Menu', x: 0.02, y: 0.05, w: 0.96, h: 0.9, run: () => this.openMenu(this.pillAz) }]);
    this.paint(this.bar); this.paint(this.pill);
    if (this.card) this.zones.delete(this.card); this.card?.dispose(); this.card = null; if (this.list) { this.zones.delete(this.list); this.list.dispose(); this.list = null; }
    v.root.visible = cur !== 'list';
    if (cur === 'list') this.drawList();
    if (sel) {
      const c = h.card(sel), b = (this.card = new Board(0.8, 0.95, 900)), photo = sel.kind === 'link' ? null : v.photo(v.selectedNodes(sel)[0]), t = h.theme();
      const p = cur === 'list' ? null : v.pointOf(sel), w = p ? v.root.localToWorld(p).sub(this.group.position).applyAxisAngle(UP, -h.heading()) : new THREE.Vector3(0, 0, -1);
      const az = Math.atan2(w.x, -w.z), el = Math.atan2(w.y, Math.hypot(w.x, w.z));
      // À droite de l'objet, ou à gauche s'il est déjà loin sur la droite
      const side = az > 0.45 || Math.abs(az + 0.36 - this.pillAz) < 0.4 ? -0.36 : 0.36;
      this.put(b, cur === 'list' ? 0.72 : az + side, cur === 'list' ? 0.05 : Math.max(-0.1, Math.min(0.2, el)), 1.8);
      // Toute la largeur du bas ferme la fiche : une cible large se vise sans effort
      this.zones.set(b, [{ key: 'close', label: 'Fermer la fiche', on: true, x: 0.03, y: 0.855, w: 0.94, h: 0.12, run: () => { this.fresh = true; h.select(null); } }]);
      this.cardText = (g, W, H) => {
        g.fillStyle = t.ink; g.font = Board.font(42, true); g.fillText(clip(c.title, 34), 24, 46, W - 48);
        let y = 104;
        if (photo) { const k = Math.min((W - 48) / photo.width, 300 / photo.height), pw = photo.width * k, ph = photo.height * k; g.drawImage(photo, 24, 84, pw, ph); y = 84 + ph + 34; }
        g.font = Board.font(31);
        for (const line of c.lines) for (const part of wrap(g, line, W - 48)) { if (y > H * 0.83) return; g.fillStyle = part === line ? t.ink : t.soft; g.fillText(part, 24, y); y += 42; }
      };
      this.paintCard();
    }
  }
  private drawList() {
    const h = this.host, rows = h.rows(), pages = Math.max(1, Math.ceil(rows.length / ROWS)); this.page = Math.min(this.page, pages - 1);
    const b = (this.list = new Board(1.9, 1.15, 700)), t = h.theme(), sel = new Set(h.view.selectedNodes()), slice = rows.slice(this.page * ROWS, (this.page + 1) * ROWS), rh = 0.1;
    this.put(b, 0, 0.05, 2.1);
    const flip = (d: number) => () => { this.page = (this.page + d + pages) % pages; this.refresh(); };
    this.zones.set(b, [
      ...slice.map((r, i) => ({ key: `r-${r.node}`, label: '', on: sel.has(r.node), x: 0.01, y: 0.02 + i * rh, w: 0.98, h: rh - 0.01, run: () => h.select({ kind: 'node', i: r.node }) })),
      { key: `p-${this.page}`, label: 'Page précédente', x: 0.01, y: 0.86, w: 0.32, h: 0.12, run: flip(-1) }, { key: `n-${this.page}`, label: 'Page suivante', x: 0.67, y: 0.86, w: 0.32, h: 0.12, run: flip(1) },
    ]);
    this.listText = (g, W, H) => {
      slice.forEach((r, i) => { const y = (0.02 + i * rh + (rh - 0.01) / 2) * H; r.cells.slice(0, 3).forEach((c, k) => { g.fillStyle = sel.has(r.node) ? t.bg : k ? t.soft : t.ink; g.font = Board.font(28, !k); g.fillText(clip(c, k === 1 ? 24 : 30), W * [0.025, 0.42, 0.7][k], y, W * [0.38, 0.27, 0.28][k]); }); });
      g.fillStyle = t.soft; g.font = Board.font(26); g.textAlign = 'center'; g.fillText(`${this.page + 1} / ${pages}`, W / 2, 0.92 * H); g.textAlign = 'left';
    };
    this.paintList();
  }
  private listText: (g: CanvasRenderingContext2D, w: number, h: number) => void = () => {};
  /** Le fond des lignes d'abord, le texte par-dessus */
  private paintList() { const b = this.list; if (!b) return; this.paint(b); b.over((g, w, h) => this.listText(g, w, h)); }

  private cardText: (g: CanvasRenderingContext2D, w: number, h: number) => void = () => {};
  private paintCard() { if (this.card) { this.paint(this.card); this.card.over((g, w, h) => this.cardText(g, w, h)); } }

  private aimed: { zone: Zone | null; target: Hit | null } = { zone: null, target: null };
  private fire() { const { zone, target } = this.aimed; if (this.dwell.key === EMPTY && !zone && !target) { this.host.select(null); return; }
    if (zone) { zone.run(); this.refresh(); } else if (target) this.host.select(target); }
  /** Bouton de la manette : valide sans attendre */
  press() { const { zone, target } = this.aimed; this.dwell.consume(); if (zone || target) this.fire(); }

  /** À chaque image : où va le regard, et depuis combien de temps */
  update(camera: THREE.Camera, now: number) {
    const o = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld), q = camera.getWorldQuaternion(new THREE.Quaternion()), d = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    const turn = this.host.heading(); this.group.position.copy(o); this.group.rotation.y = turn; this.group.updateMatrixWorld(true);
    const ray = new THREE.Ray(o, d), caster = new THREE.Raycaster(o, d); let zone: Zone | null = null, onBoard = false;
    for (const b of [this.bar, this.pill, this.card, this.list]) {
      const hit = b?.mesh.visible ? caster.intersectObject(b.mesh)[0] : undefined; if (!hit?.uv) continue; onBoard = true;
      zone = this.zones.get(b!)?.find((z) => hit.uv!.x >= z.x && hit.uv!.x <= z.x + z.w && 1 - hit.uv!.y >= z.y && 1 - hit.uv!.y <= z.y + z.h) ?? null; break;
    }
    const v = this.host.view, target = !onBoard && v.root.visible ? v.pick(ray, 0.03, false) : null;
    v.hover(target);
    const key = zone ? `z:${zone.key}` : target ? `${target.kind}:${target.i}` : this.card && !onBoard ? EMPTY : null;
    this.aim = zone?.label ?? (key === EMPTY ? 'Fermer la fiche' : '');
    this.follow(Math.atan2(-d.x, -d.z) * -1 + turn, now, Math.min(100, now - this.time), onBoard); this.time = now;
    if ((zone?.key ?? '') !== this.hover) { this.hover = zone?.key ?? ''; this.paint(this.bar); this.paint(this.pill); this.paintList(); this.paintCard(); }
    this.aimed = { zone, target };
    // Ce qui vient d'apparaître sous le regard ne se déclenche pas tout seul
    if (this.fresh) { this.fresh = false; this.dwell.skip(key, now); } else if (this.dwell.update(key, now, zone && ['menu', 'close', 'shut'].includes(zone.key) ? QUICK : DWELL, zone?.again)) this.fire();
    const t = this.host.theme();
    d.applyAxisAngle(UP, -turn); q.premultiply(new THREE.Quaternion().setFromAxisAngle(UP, -turn));
    for (const m of [this.dot, this.track, this.arc]) { m.position.copy(d).multiplyScalar(1.4); m.quaternion.copy(q); (m.material as THREE.MeshBasicMaterial).color.set(m === this.arc ? t.accent : t.ink); }
    this.track.visible = !!key; this.arc.visible = this.dwell.progress > 0;
    if (this.arc.visible) { this.arc.geometry.dispose(); this.arc.geometry = new THREE.RingGeometry(0.024, 0.036, 48, 1, Math.PI / 2, -this.dwell.progress * Math.PI * 2); (this.arc.material as THREE.MeshBasicMaterial).side = THREE.DoubleSide; }
  }
  dispose() { this.bar.dispose(); this.pill.dispose(); this.card?.dispose(); this.list?.dispose(); this.group.removeFromParent(); this.host.view.root.visible = true; }
}
function wrap(g: CanvasRenderingContext2D, text: string, w: number): string[] {
  const out: string[] = []; let cur = '';
  for (const word of text.split(/\s+/)) { const next = cur ? `${cur} ${word}` : word; if (cur && g.measureText(next).width > w) { out.push(cur); cur = word; } else cur = next; }
  if (cur) out.push(cur); return out.slice(0, 4);
}

/** Sans WebXR : deux demi-écrans et le gyroscope. Moins confortable, car les lentilles ne sont pas corrigées. */
export class SimpleStereo {
  private effect: StereoEffect; private seen = false;
  private q = new THREE.Quaternion(); private yaw0: number | null = null;
  constructor(r: THREE.WebGLRenderer) { this.effect = new StereoEffect(r); this.effect.setEyeSeparation(0.062); }
  private on = (e: DeviceOrientationEvent) => { if (e.alpha === null || e.beta === null || e.gamma === null) return; this.seen = true; this.q.copy(orientation(e.alpha, e.beta, e.gamma, screen.orientation?.angle ?? 0)); };
  start() { addEventListener('deviceorientation', this.on); }
  stop() { removeEventListener('deviceorientation', this.on); }
  get tracking() { return this.seen; }
  pose(camera: THREE.Camera) {
    if (this.seen) {
      const yaw = new THREE.Euler().setFromQuaternion(this.q, 'YXZ').y; this.yaw0 ??= yaw;
      camera.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -this.yaw0).multiply(this.q);
    }
    camera.position.set(0, 0, 0); camera.updateMatrixWorld(true);
  }
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera) { this.effect.setSize(innerWidth, innerHeight); this.effect.render(scene, camera); }
}
/** Angles de l'appareil vers l'orientation du regard, l'écran servant de fenêtre */
export function orientation(alpha: number, beta: number, gamma: number, screenAngle: number): THREE.Quaternion {
  const r = Math.PI / 180;
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(beta * r, alpha * r, -gamma * r, 'YXZ'))
    .multiply(new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2))
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -screenAngle * r));
}
