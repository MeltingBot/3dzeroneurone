/** La scène. Les mêmes objets glissent d'une disposition à l'autre. */
import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Basemap, clipZone, type Tiles } from './basemap';
import { Buildings, NEAR, NEAR_VR } from './buildings';
import { exaggeration } from './terrain';
import { ACTIVE, FULL, OUT, UNDATED, type Slice } from './when';
import { Glow } from './glow';
import { Dots, FRONT } from './dots';
import { jobOf } from './job';
import Calc from './worker?worker&inline';
import { DARK, LabelSprite, clip, onTheme, type Theme } from './labels';
import { DEEP, OPEN, RIM, TABLE, WIDE, allGeo, clampRegion, computeLayout, mercX, mercY, regionOf, type Depth, type Layout, type Mode, type Region, type Scale } from './layout';
import { isKind, type Arranged } from './arrange';
import { BALL } from './space';
import type { Archive } from './archive';
import { AWAY, MEMBER, NEAR as NEAR_TAB, type Model, type Shape } from './model';

export type Hit = { kind: 'node' | 'occ' | 'link' | 'group'; i: number };
export type Pics = 'sharp' | 'blur' | 'none';
export const sameHit = (a: Hit | null, b: Hit | null) => a?.kind === b?.kind && a?.i === b?.i;

/** Un hexagone épais aux arêtes adoucies */
function hexagon(fine: boolean) {
  const o = new THREE.Shape(), r = 0.98; for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; if (i) o.lineTo(Math.cos(a) * r, Math.sin(a) * r); else o.moveTo(r, 0); }
  return new THREE.ExtrudeGeometry(o, { depth: 0.7, bevelEnabled: true, bevelSize: 0.2, bevelThickness: 0.2, bevelSegments: fine ? 5 : 1, curveSegments: 1 }).translate(0, 0, -0.35);
}
/** `fine` : arêtes arrondies et courbes lisses. Les gros dossiers prennent des formes plus simples */
const GEO: Record<Shape, (fine: boolean) => THREE.BufferGeometry> = {
  circle: (f) => new THREE.SphereGeometry(1, f ? 48 : 16, f ? 32 : 12),
  square: (f) => new RoundedBoxGeometry(1.7, 1.7, 1.7, f ? 5 : 1, 0.24),
  rectangle: (f) => new RoundedBoxGeometry(2.4, 1.4, 1, f ? 5 : 1, 0.22),
  diamond: (f) => new RoundedBoxGeometry(1.65, 1.65, 0.95, f ? 5 : 1, 0.22).rotateZ(Math.PI / 4),
  hexagon,
};
const FINE = 1500, TUBES = 6000;
/** Au-delà, les objets sont des vignettes et les liens de simples traits */
const MASS = 3000;
/** Surface satinée : un fond mat sous un vernis qui accroche la lumière */
const satin = (fine: boolean) => (fine ? new THREE.MeshPhysicalMaterial({ roughness: 0.5, clearcoat: 0.6, clearcoatRoughness: 0.22 }) : new THREE.MeshStandardMaterial({ roughness: 0.45 }));
/** Où poser un nom autour de son objet */
const SIDES = [[0, -1], [0, 1], [1, 0], [-1, 0]];
const PHOTO = 1.45;
const MAX_IMAGES = 150, MAX_LABELS = 60;
const POSE: Record<Mode, { yaw: number; pitch: number; y: number; z: number }> = {
  graph: { yaw: 0, pitch: 0, y: 0, z: -3.9 },
  time: { yaw: 0, pitch: 0, y: 0, z: -3.9 },
  map: { yaw: 0, pitch: 0.95, y: 0.12, z: -3.5 },
  cube: { yaw: -0.5, pitch: 0.38, y: 0.2, z: -5.4 },
};
/** Avec un téléphone sur le nez, on tourne la tête sans se déplacer : tout tient devant, table inclinée */
const POSE_VR: typeof POSE = {
  graph: { yaw: 0, pitch: 0, y: 0.2, z: -3.2 },
  time: { yaw: 0, pitch: 0, y: 0.15, z: -2.9 },
  map: { yaw: 0, pitch: 0.75, y: -0.1, z: -2.7 },
  cube: { yaw: -0.45, pitch: 0.3, y: -0.05, z: -3.2 },
};
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

const imageType = (name: string) => (/png$/i.test(name) ? 'image/png' : /webp$/i.test(name) ? 'image/webp' : /gif$/i.test(name) ? 'image/gif' : 'image/jpeg');
/** Photo encadrée à la couleur de l'élément. Floue : réduite à une dizaine de points gris avant d'être agrandie, le détail est perdu et pas seulement voilé */
/** Coupe une surface plate en petits triangles pour qu'elle épouse le terrain */
function drape(g: THREE.BufferGeometry, soil: (x: number, z: number) => number, edge = 0.09): THREE.BufferGeometry {
  const q = g.toNonIndexed().attributes.position, out: number[] = []; type P = [number, number]; const at = (i: number): P => [q.getX(i), q.getZ(i)], mid = (a: P, b: P): P => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], len = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const cut = (a: P, b: P, c: P) => {
    const ab = len(a, b), bc = len(b, c), ca = len(c, a), m = Math.max(ab, bc, ca); if (m < edge) { for (const p of [a, b, c]) out.push(p[0], soil(p[0], p[1]), p[1]); return; }
    // Toujours par le plus long côté : deux triangles voisins le coupent au même endroit
    if (m === ab) { const o = mid(a, b); cut(a, o, c); cut(o, b, c); } else if (m === bc) { const o = mid(b, c); cut(a, b, o); cut(a, o, c); } else { const o = mid(c, a); cut(a, b, o); cut(o, b, c); }
  };
  for (let i = 0; i < q.count; i += 3) cut(at(i), at(i + 1), at(i + 2)); g.dispose(); return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
}
function portrait(b: ImageBitmap, color: string, blur: boolean, side: number): THREE.CanvasTexture {
  let src: CanvasImageSource = b;
  if (blur) {
    const dots = document.createElement('canvas'), s = 9 / Math.max(b.width, b.height); dots.width = Math.max(2, Math.round(b.width * s)); dots.height = Math.max(2, Math.round(b.height * s));
    const g = dots.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, dots.width, dots.height);
    const px = g.getImageData(0, 0, dots.width, dots.height); for (let q = 0; q < px.data.length; q += 4) px.data[q] = px.data[q + 1] = px.data[q + 2] = px.data[q] * 0.299 + px.data[q + 1] * 0.587 + px.data[q + 2] * 0.114; g.putImageData(px, 0, 0); src = dots;
  }
  const k = Math.min(1, side / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.max(1, b.width * k); c.height = Math.max(1, b.height * k);
  const g = c.getContext('2d')!, e = Math.max(4, Math.min(c.width, c.height) * 0.045), round = (i: number) => { g.beginPath(); g.roundRect(i, i, c.width - 2 * i, c.height - 2 * i, Math.min(c.width, c.height) * 0.1 - i / 2); };
  g.fillStyle = '#1a1816'; round(0); g.fill(); g.fillStyle = color; round(e * 0.35); g.fill(); g.save(); round(e * 1.25); g.clip(); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, c.width, c.height); g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class View {
  scene = new THREE.Scene();
  root = new THREE.Group();
  mode: Mode = 'graph';
  depth: Depth = 'space';
  /** Disposition de la vue 2D, à part : elle part du canevas de ZN */
  flatDepth: Depth = 'none';
  /** Dispositions déjà calculées, par nom ; un « 2 » final marque celles à plat */
  arranged = new Map<string, Arranged>(); get space() { return this.arranged.get('space')?.p ?? null; }
  scale: Scale = 'real'; props = false; tiles: Tiles = 'none';
  theme: Theme = DARK;
  layout: Layout | null = null;
  selected: Hit | null = null; hovered: Hit | null = null;
  /** null : aucun filtre */
  matches: Set<number> | null = null;
  gridKm = 0;
  region: Region = regionOf([]);
  vr = false;
  yaw = 0; pitch = 0;
  haze: 'none' | 'light' | 'medium' | 'strong' = 'medium';
  /** Rotation automatique, un tour en 40 s. En pause sur un objet visé, pour pouvoir le choisir */
  spin = false; hold = false;
  basemap = new Basemap(); buildings = new Buildings(this.basemap.terrain);
  /** Mode discret : sans noms, et images floues en noir et blanc ou absentes */
  names = true;
  /** Libellés à la demande : l'objet visé, la sélection et ses voisins */
  quiet = false; setQuiet(b: boolean) { this.quiet = b; this.labelClock = 0; }
  pics: Pics = 'sharp';
  setDiscreet(names: boolean, pics: Pics) {
    this.names = names; this.labelClock = 0; if (!names) for (const o of this.pool) { o.on = false; o.hit = null; o.a = 0; o.s.sprite.visible = false; }
    if (pics !== this.pics) { this.pics = pics; for (const sp of this.images.values()) sp.visible = pics !== 'none' && sp.userData.pics === pics && !!sp.material.map; if (this.archive) this.fetchPhotos(); this.place(); this.paint(); }
  }
  /** Vue 2D : carte vue de dessus, graphe et timeline à plat, sans rotation */
  flat = false;
  setFlat(b: boolean) { if (b === this.flat) return; this.flat = b; this.spin &&= !b; if (this.layout) this.setMode(this.mode); }
  private get relief(): Depth { return this.flat ? this.flatDepth : this.depth; }
  get shape(): Depth { return this.relief; }
  setShape(d: Depth) { if (this.flat) this.flatDepth = d; else this.depth = d; this.setMode('graph'); }
  private get key() { const d = this.relief; return isKind(d) ? d + (this.flat ? '2' : '') : null; }
  onSlow: () => void = () => {};
  private busy = new Set<string>(); private calcs = new Set<Worker>();
  /** Calcule la disposition demandée si elle manque, puis y passe */
  private prepare(key: string) {
    const model = this.model!, kind = this.relief; if (this.busy.has(key) || !isKind(kind)) return; this.busy.add(key); const slow = setTimeout(() => this.onSlow(), 700);
    const w = new Calc(); this.calcs.add(w); const end = () => { clearTimeout(slow); w.terminate(); this.calcs.delete(w); };
    w.onmessage = (e: MessageEvent<Arranged | null>) => {
      end(); if (this.model !== model) return; this.busy.delete(key); if (!e.data) return;
      if (!this.arranged.has(key)) this.arranged.set(key, e.data); if (this.mode === 'graph' && this.key === key) this.setMode('graph');
    };
    w.onerror = (e) => { end(); console.error(e.message); }; const job = jobOf(model, kind, this.flat); w.postMessage(job, [job.xy.buffer, job.links.buffer]);
  }
 
  /** Bâtiments demandés ; ils ne paraissent qu'à l'échelle du quartier */
  built = false;
  get closeEnough() { return this.region.half <= (this.framed ? NEAR_VR : NEAR); }
  private get city() { return this.built && !this.flat && this.mode === 'map' && this.closeEnough; }
  setBuilt(b: boolean) { this.built = b; if (this.mode === 'map' && this.layout) this.setMode('map', true, false); }
  /** Relief du terrain demandé. À plat, une vue de dessus ne le montrerait pas */
  hills = false; frugal = false;
  get hilly() { return this.hills && !this.flat && this.onMap; }
  setHills(b: boolean) { this.hills = b; if (this.onMap && this.layout) this.setMode(this.mode, true, false); }
  get exaggerated() { return exaggeration(this.region); }
  private renderer: THREE.WebGLRenderer | null = null;
  private raise() { const v = this.city, sat = v && this.tiles === 'satellite' && this.renderer; this.buildings.update(v ? this.region : null, this.theme, this.open, sat ? this.basemap.photo(this.renderer!, this.open) : null); }
  onSettled: () => void = () => {};
  onRegion: () => void = () => {};
  /** Table aux bords nets, pour la VR et l'écran qui la recopie. Sinon la carte occupe tout l'écran */
  framed = false;
  setFramed(b: boolean) { if (b === this.framed) return; this.framed = b; this.drift = null; if (this.model) this.region = clampRegion(this.region, WIDE, this.open); if (this.layout) this.setMode(this.mode, false, false); }
  get open() { return this.onMap && !this.framed; }
  grouping = true;
  /** Groupe dont tous les membres sont au même endroit : ouvert sur place, le zoom n'y suffirait pas */
  apart = new Set<number>();

  private model: Model | null = null;
  private meshes: { mesh: THREE.InstancedMesh; edge: THREE.InstancedMesh; ids: number[] }[] = [];
  private occMesh: THREE.InstancedMesh | null = null;
  /** Gros dossier : éléments, faits datés et liens en trois dessins ; `bold` redessine en épais les liens choisis ou allumés */
  private dots: Dots | null = null; private occDots: Dots | null = null; private wires: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial> | null = null; private bold: LineSegments2 | null = null;
  private ranked: Int32Array = new Int32Array(0); private picked: number[] = [];
  private arrows: THREE.InstancedMesh | null = null; private arrowLinks: { l: number; toB: boolean }[] = [];
  /** Liens pleins : de vrais tubes, éclairés comme les objets */
  private tubes: THREE.InstancedMesh | null = null; private ghost: THREE.InstancedMesh | null = null; private tubeIds: number[] = [];
  private images = new Map<number, THREE.Sprite>();
  private batches: { obj: LineSegments2; ids: number[]; dashed: boolean }[] = [];
  private decor = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ transparent: true, opacity: 0.8 }));
  /** Marches de la hiérarchie : un voile, pour voir les liens au travers */
  private steps = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
  private wall = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ transparent: true, opacity: 0.8, fog: false }));
  private trails: LineSegments2 | null = null; private trailNodes: number[] = [];
  private fixed: LabelSprite[] = []; private fixedText: Layout['labels'] = [];
  /** Un nom garde sa place d'une image à l'autre : `on` dit s'il doit rester, `a` son opacité, `x` et `y` le côté où il glisse */
  private pool: { s: LabelSprite; hit: Hit | null; id: string; on: boolean; a: number; x: number; y: number; vx: number; vy: number }[] = [];
  private labelTime = 0;
  private fog = new THREE.Fog(0, 1e4, 2e4);
  private sun = new THREE.DirectionalLight(0xfff4e8, 1.9);
  /** Sol invisible sous le graphe : il ne reçoit que les ombres */
  private ground = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.ShadowMaterial({ opacity: 0.16 }));
  private halo: THREE.Mesh; private ring: THREE.Mesh;
  private content = new THREE.Group();

  private cur!: Pick<Layout, 'node' | 'nodeR' | 'occ' | 'occR' | 'link'>;
  private from!: typeof this.cur;
  private anim = 1; private animMs = 1000;
  private poseFrom: { p: THREE.Vector3; yaw: number; pitch: number; s: number } | null = null; private poseTo: typeof this.poseFrom = null; private poseT = 1;
  private labelClock = 0; private sides = new Map<string, number>();
  private neighbours = new Set<number>();
  private inv = new THREE.Matrix4();

  constructor() {
    this.scene.fog = this.fog;
    this.scene.add(this.root, this.sun, this.sun.target, this.ground);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.radius = 5; this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.012;
    this.ground.rotation.x = -Math.PI / 2; this.ground.receiveShadow = true;
    this.root.add(this.content, this.decor, this.steps, this.wall, this.basemap.group); this.basemap.group.add(this.buildings.group);
    this.basemap.terrain.onLoad = () => { if (this.hilly) { this.baseKey = ''; this.setMode(this.mode, !this.goal && !this.hold, false); this.onRegion(); } };
    this.buildings.onLoad = () => { if (this.city) { this.setMode('map', !this.goal, false); this.onRegion(); } };
    const flat = (r0: number, r1: number) => { const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 40), new THREE.MeshBasicMaterial({ depthTest: false, transparent: true, side: THREE.DoubleSide, fog: false })); m.renderOrder = 9; m.visible = false; this.root.add(m); return m; };
    this.halo = flat(1.45, 1.7); this.ring = flat(1.45, 1.55);
    for (let i = 0; i < MAX_LABELS + 40; i++) { const s = new LabelSprite(); this.root.add(s.sprite); this.pool.push({ s, hit: null, id: '', on: false, a: 0, x: 0, y: -1, vx: 0, vy: 0 }); }
    this.setTheme(DARK);
  }

  /** Éclairage d'ambiance : une pièce claire, reflétée par les objets */
  light(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer; renderer.localClippingEnabled = true; const g = new THREE.PMREMGenerator(renderer); this.scene.environment = g.fromScene(new RoomEnvironment(), 0.04).texture; g.dispose();
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  }
  /** Fond légèrement éclairé au centre. En VR il resterait collé aux yeux : couleur unie */
  private backdrop: THREE.CanvasTexture | null = null;
  background() {
    this.backdrop?.dispose(); this.backdrop = null; const t = this.theme;
    if (this.vr) { this.scene.background = new THREE.Color(t.bg); return; }
    const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = 512; c.height = 320;
    const m = g.createRadialGradient(256, 150, 20, 256, 160, 330), mid = new THREE.Color(t.bg), dark = t === DARK;
    m.addColorStop(0, `#${mid.clone().lerp(new THREE.Color('#ffffff'), dark ? 0.012 : 0.7).getHexString()}`); m.addColorStop(0.55, t.bg); m.addColorStop(1, `#${mid.clone().lerp(new THREE.Color(dark ? '#000000' : t.line), dark ? 0.5 : 0.4).getHexString()}`);
    g.fillStyle = m; g.fillRect(0, 0, 512, 320); this.backdrop = new THREE.CanvasTexture(c); this.backdrop.colorSpace = THREE.SRGBColorSpace; this.scene.background = this.backdrop;
  }

  setTheme(t: Theme) {
    this.theme = t; this.background(); this.scene.environmentIntensity = t === DARK ? 0.55 : 0.75; this.sun.intensity = t === DARK ? 1.6 : 1.9;
    (this.ground.material as THREE.ShadowMaterial).opacity = t === DARK ? 0.45 : 0.16; this.basemap.shade(t === DARK ? 0.5 : 0.22);
    this.steps.material.color.set(t.line);
    for (const l of [this.decor, this.wall]) (l.material as THREE.LineBasicMaterial).color.set(t.line);
    (this.halo.material as THREE.MeshBasicMaterial).color.set(t.accent); (this.ring.material as THREE.MeshBasicMaterial).color.set(t.ink);
    this.fog.color.set(t.bg);
    if (this.model) { this.refreshBasemap(); this.drawZones(); this.paint(); this.relabelFixed(); }
  }

  /** Volume calculé par l'autre appareil : les deux doivent montrer exactement la même forme */
  useArranged(key: string, a: Arranged) { this.arranged.set(key, a); if (this.mode === 'graph' && this.key === key) this.setMode('graph', true, false); }
  /** Point de vue complet : position, angles et échelle de la maquette */
  get pose(): number[] { const p = this.root.position; return [p.x, p.y, p.z, this.yaw, this.pitch, this.root.scale.x]; }
  set pose(o: number[]) { this.poseT = 1; this.applyPose({ p: this.root.position.clone().set(o[0], o[1], o[2]), yaw: o[3], pitch: o[4], s: o[5] }); }
  showRegion(r: Region) { this.goal = null; this.setRegion(r); }

  load(model: Model, archive: Archive) {
    this.content.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); for (const x of [m.material].flat()) { (x as THREE.SpriteMaterial)?.map?.dispose(); x?.dispose(); } });
    for (const w of this.calcs) w.terminate(); this.calcs.clear(); this.archive = archive; this.dots = this.occDots = this.wires = this.bold = null; this.picked = [];
    this.ranked = Int32Array.from(model.nodes.keys()).sort((a, b) => model.nodes[b].degree - model.nodes[a].degree || a - b);
    this.content.clear(); this.meshes = []; this.batches = []; this.tubes = this.ghost = null; this.tubeIds = []; this.images.clear(); this.trails = null; this.shine = new Float32Array(model.nodes.length); this.glow = new Glow(model.nodes.length + model.occs.length); this.content.add(this.glow.mesh);
    for (const o of this.pool) { o.hit = null; o.on = false; o.a = 0; o.s.sprite.visible = false; } this.sides.clear();
    this.model = model; this.selected = this.hovered = null; this.picked = []; this.matches = null; this.neighbours.clear();
    this.region = regionOf(allGeo(model)); this.goal = null; this.apart.clear();
    this.props = !model.occs.some((o) => o.kind !== 'property');

    const fine = model.nodes.length <= FINE, mass = model.nodes.length > MASS;
    if (mass) { this.dots = new Dots(model.nodes.length, model.nodes.map((n) => n.shape)); this.content.add(this.dots.mesh); }
    else for (const shape of Object.keys(GEO) as Shape[]) {
      const ids = model.nodes.filter((n) => n.shape === shape).map((n) => n.i);
      if (!ids.length) continue;
      const mesh = new THREE.InstancedMesh(GEO[shape](fine), satin(fine), ids.length); mesh.castShadow = mesh.receiveShadow = fine;
      // Contour : la même forme, un peu plus grande, dont on ne voit que l'envers. Deux objets superposés restent distincts
      const edge = new THREE.InstancedMesh(mesh.geometry, new THREE.MeshBasicMaterial({ side: THREE.BackSide }), ids.length);
      mesh.frustumCulled = edge.frustumCulled = false; this.content.add(mesh, edge); this.meshes.push({ mesh, edge, ids });
    }
    if (model.occs.length > MASS) { this.occMesh = null; this.occDots = new Dots(model.occs.length, null); this.content.add(this.occDots.mesh); }
    else if (model.occs.length) {
      this.occMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, fine ? 24 : 12, fine ? 16 : 8), satin(false), model.occs.length);
      this.occMesh.castShadow = fine; this.occMesh.frustumCulled = false; this.content.add(this.occMesh);
    } else this.occMesh = null;
    this.arrowLinks = model.links.length > TUBES ? [] : model.links.flatMap((l) => [...(l.dir === 'forward' || l.dir === 'both' ? [{ l: l.i, toB: true }] : []), ...(l.dir === 'backward' || l.dir === 'both' ? [{ l: l.i, toB: false }] : [])]).slice(0, 8000);
    this.arrows = this.arrowLinks.length ? new THREE.InstancedMesh(new THREE.ConeGeometry(0.36, 1, 20).translate(0, -0.5, 0), satin(false), this.arrowLinks.length) : null;
    if (this.arrows) { this.arrows.frustumCulled = false; this.content.add(this.arrows); }
    if (model.links.length > TUBES) {
      const n = model.links.length, g = new THREE.BufferGeometry(), at = (k: number) => new THREE.BufferAttribute(new Float32Array(n * k), 3); g.setAttribute('position', at(6)); g.setAttribute('color', at(6));
      // Plus il y a de traits, plus chacun est léger : la densité se lit
      this.wires = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: Math.max(0.1, Math.min(0.75, 9 / Math.sqrt(n / 100))), depthWrite: false })); this.wires.frustumCulled = false; this.content.add(this.wires);
    } else for (const dashed of [false, true]) {
      const ids = model.links.filter((l) => l.dashed === dashed).map((l) => l.i);
      if (!ids.length) continue;
      if (!dashed && model.links.length <= TUBES) {
        this.tubes = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, fine ? 10 : 6, 1, true), satin(false), ids.length); this.tubeIds = ids;
        this.tubes.frustumCulled = false; this.tubes.castShadow = fine; this.content.add(this.tubes);
        // Derrière une montagne, un lien reste visible en transparence
        this.ghost = new THREE.InstancedMesh(this.tubes.geometry, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.6, toneMapped: false, depthFunc: THREE.GreaterDepth, depthWrite: false }), ids.length); this.tubes.setColorAt(0, new THREE.Color()); this.ghost.instanceMatrix = this.tubes.instanceMatrix; this.ghost.instanceColor = this.tubes.instanceColor; this.ghost.frustumCulled = this.ghost.visible = false; this.content.add(this.ghost); continue;
      }
      const g = new LineSegmentsGeometry(); g.setPositions(new Float32Array(ids.length * 6)); g.setColors(new Float32Array(ids.length * 6));
      const obj = new LineSegments2(g, new LineMaterial({ linewidth: 1.8, vertexColors: true, fog: true, dashed, dashSize: 0.03, gapSize: 0.02 }));
      obj.frustumCulled = false; this.content.add(obj); this.batches.push({ obj, ids, dashed });
    }
    this.pictured = model.nodes.filter((n) => n.image).map((n) => n.i); this.near = new Set(this.pictured.slice(0, MAX_IMAGES)); this.fetchPhotos();
    this.layout = null; this.arranged.clear(); this.busy.clear(); this.when = null; this.scope = null; this.vis = new Float32Array(0); this.baseKey = ''; this.setMode('graph', false);
  }

  // ─── Photos ────────────────────────────────────────────────
  private archive: Archive | null = null; private pictured: number[] = []; private near = new Set<number>(); private fetching = 0; private photoClock = 0;
  /** Lit dans l'archive les photos qui manquent, quatre à la fois, et rend celles qui ne servent plus */
  private fetchPhotos() {
    for (const [i, sp] of this.images) if (!this.near.has(i)) { this.drop(sp); sp.removeFromParent(); sp.material.dispose(); this.images.delete(i); }
    if (this.pics === 'none') return;
    for (const i of this.near) { if (this.fetching >= 4) return; const sp = this.images.get(i); if (!sp || (sp.userData.pics !== this.pics && !sp.userData.busy)) this.fetchPhoto(i); }
  }
  private drop(sp: THREE.Sprite) { sp.material.map?.dispose(); sp.material.map = null; sp.visible = false; }
  private fetchPhoto(i: number) {
    const n = this.model!.nodes[i], archive = this.archive!, pics = this.pics; let sp = this.images.get(i)!; if (!sp) { sp = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true })); sp.visible = false; this.images.set(i, sp); this.content.add(sp); }
    sp.userData.busy = true; this.fetching++; const lost = () => this.archive !== archive || this.images.get(i) !== sp;
    archive.file(n.image!).then((bytes) => createImageBitmap(new Blob([bytes as BlobPart], { type: imageType(n.image!) }))).then((b) => {
      if (!lost()) { this.drop(sp); sp.material.map = portrait(b, n.color, pics === 'blur', this.pictured.length > 60 ? 256 : 384); sp.material.needsUpdate = true; sp.userData.pics = pics; sp.userData.aspect = b.width / b.height; sp.visible = this.pics === pics; } b.close();
    }).catch(() => { if (!lost()) { this.near.delete(i); this.pictured = this.pictured.filter((k) => k !== i); this.images.delete(i); sp.removeFromParent(); } })
      .finally(() => { sp.userData.busy = false; this.fetching--; if (this.archive === archive) { this.place(); this.paint(); } this.fetchPhotos(); });
  }
  /** Beaucoup de photos : seules les plus grandes à l'écran sont chargées */
  private choosePhotos(camera: THREE.Camera, now: number) {
    if (this.pictured.length <= MAX_IMAGES || now < this.photoClock || !this.live) return; this.photoClock = now + 600; const M = new THREE.Matrix4().multiplyMatrices(camera.matrixWorldInverse, this.root.matrixWorld), q = new THREE.Vector3(), v = this.live, seen: { i: number; s: number }[] = [];
    for (const i of this.pictured) { const r = v.nodeR[i] * (this.vis[i] ?? 1); if (!(r > 0)) continue; q.fromArray(v.node, i * 3).applyMatrix4(M); const d = -q.z; if (d > 0.05 && Math.abs(q.x) < d * 1.6 && Math.abs(q.y) < d * 1.2) seen.push({ i, s: (r / d) * (this.near.has(i) ? 1.15 : 1) }); }
    if (!seen.length) return; this.near = new Set(seen.sort((a, b) => b.s - a.s).slice(0, MAX_IMAGES).map((x) => x.i)); this.fetchPhotos();
  }

  /** Recalcule la disposition ; `pose` : revenir aussi au cadrage du mode */
  setMode(mode: Mode, animate = true, pose = true) {
    if (!this.model) return;
    const key = mode === 'graph' ? this.key : null, shape = key ? this.arranged.get(key) : undefined;
    // Pendant le calcul, le graphe garde sa forme ; à l'ouverture, le canevas s'affiche puis se déplie
    if (key && !shape) { this.prepare(key); if (this.layout && this.mode === 'graph') return; }
    this.mode = mode; this.basemap.terrain.update(this.hilly ? this.region : null, this.open, mode === 'cube', this.vr || this.frugal); const hill = this.hilly && this.basemap.terrain.on, soil = this.basemap.terrain;
    const next = computeLayout(this.model, mode, { depth: this.relief, flat: this.flat, scale: this.scale, props: this.props, region: this.region, space: shape, scope: this.scope, from: this.when?.keep ? undefined : this.when?.from, until: this.when?.keep && mode === 'cube' ? undefined : this.when?.until, open: this.open, group: this.grouping, apart: this.apart, seen: (i) => this.share(i) > 0, roof: this.city ? (x, y) => this.buildings.roof(x, y) : undefined, ground: hill ? (x, z) => soil.ground(x, z) : undefined }); this.animMs = pose ? 1000 : 450;
    const copy = (l: typeof this.cur) => ({ node: l.node.slice(), nodeR: l.nodeR.slice(), occ: l.occ.slice(), occR: l.occR.slice(), link: l.link.slice() });
    const move = animate && this.layout && !reduced.matches;
    // En zoomant, un groupe qui se défait laisse partir ses membres en douceur au lieu de les faire sauter
    if (!move && this.layout && this.live && !reduced.matches && this.onMap && next.groups.length !== this.layout.groups.length) this.slide = { node: this.live.node.slice(), nodeR: this.live.nodeR.slice(), k: 1 }; else if (move) this.slide = null;
    this.from = move ? copy(this.live ?? this.cur) : copy(next); this.cur = copy(next); this.layout = next;
    this.anim = move ? 0 : 1;
    for (const a of move ? [this.cur] : [this.cur, this.from]) this.resize(a, this.slim);
    this.basemap.group.visible = mode === 'map' || mode === 'cube';
    this.basemap.group.position.y = mode === 'cube' ? -0.85 : 0;
    if (this.basemap.group.visible) {
      const key = JSON.stringify([this.region, this.tiles, this.theme.bg, this.open, hill]); if (key !== this.baseKey) { this.refreshBasemap(); this.baseKey = key; }
      this.drawZones();
    }
    if (this.ghost) { this.ghost.visible = hill; (this.ghost.material as THREE.MeshBasicMaterial).color.set(this.theme === DARK ? '#ffffff' : '#8a8a8a'); } for (const b of this.batches) (b.obj.material as LineMaterial).depthTest = !hill; if (this.wires) this.wires.material.depthTest = !hill;
    this.raise(); this.drawGroups();
    this.decor.geometry.dispose(); this.decor.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(next.lines, 3));
    this.steps.geometry.dispose(); const q = next.plates, tri: number[] = []; for (let i = 0; i < q.length; i += 4) { const [w, y, b, f] = q.slice(i, i + 4); tri.push(-w, y, b, -w, y, f, w, y, f, -w, y, b, w, y, f, w, y, b); }
    this.steps.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(tri, 3)); this.steps.visible = tri.length > 0;
    this.wall.geometry.dispose(); this.wall.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(next.back, 3)); this.wall.visible = next.back.length > 0;
    if (this.trails) { this.trails.removeFromParent(); this.trails.geometry.dispose(); (this.trails.material as LineMaterial).dispose(); this.trails = null; }
    this.fixedText = next.labels; this.relabelFixed();
    if (pose) this.home(!!move);
    if (!move) this.settle();
    this.step(0); if (move) this.paint(); this.labelClock = 0;
  }
  private settle() {
    const p: number[] = [], ids: number[] = [];
    for (const t of this.layout!.trails) for (let i = 3; i < t.p.length; i += 3) { p.push(...t.p.slice(i - 3, i + 3)); ids.push(t.node); }
    this.trailNodes = ids;
    if (p.length) {
      const g = new LineSegmentsGeometry(); g.setPositions(p); g.setColors(new Float32Array(p.length));
      this.trails = new LineSegments2(g, new LineMaterial({ linewidth: 3, vertexColors: true, depthTest: !this.city && !this.basemap.terrain.on })); this.trails.frustumCulled = false; this.content.add(this.trails);
    }
    this.paint(); this.onSettled();
  }
  private baseKey = '';
  /** Zones dessinées dans ZeroNeurone (quartier, périmètre), posées sur la carte */
  private zones: { fill: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; edge: LineSegments2; node: number }[] = [];
  private drawZones() {
    for (const z of this.zones) for (const o of [z.fill, z.edge]) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); o.removeFromParent(); }
    this.zones = []; const c = TABLE / 2, r = this.region, lx = this.open ? OPEN * 0.72 : WIDE, ly = this.open ? OPEN * 0.72 : 1;
    for (const n of this.model!.nodes) {
      if (!n.zone) continue;
      const p = clipZone(n.zone.map(([lng, lat]) => [(mercX(lng) - r.cx) / r.half, (mercY(lat) - r.cy) / r.half]), lx, ly); if (p.length < 3) continue;
      const color = onTheme(n.color, this.theme), soil = this.basemap.terrain, hill = soil.on; let g: THREE.BufferGeometry = new THREE.ShapeGeometry(new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(x * c, -y * c)))).rotateX(-Math.PI / 2); if (hill) g = drape(g, (x, z) => soil.ground(x, z));
      const fill = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false, polygonOffset: hill, polygonOffsetFactor: -8, polygonOffsetUnits: -8 }));
      const rim = new LineSegmentsGeometry(); rim.setPositions(p.flatMap(([x, y], i) => { const q = p[(i + 1) % p.length], on = (a: number, b: number, l: number) => a === b && Math.abs(Math.abs(a) - l) < 1e-6; if (this.open && (on(x, q[0], lx) || on(y, q[1], ly))) return []; const u = hill ? Math.ceil((Math.hypot(q[0] - x, q[1] - y) * c) / 0.05) : 1; return Array.from({ length: u }, (_, k) => [k / u, (k + 1) / u].flatMap((t) => { const X = (x + (q[0] - x) * t) * c, Z = (y + (q[1] - y) * t) * c; return [X, hill ? soil.ground(X, Z) : 0, Z]; })).flat(); }));
      const edge = new LineSegments2(rim, new LineMaterial({ color: new THREE.Color(color).multiplyScalar(this.theme === DARK ? 1 : 0.72), linewidth: 2.5, transparent: true })); fill.renderOrder = 1; edge.renderOrder = 2;
      fill.position.y = hill ? 0.012 : 0.004; edge.position.y = hill ? 0.016 : 0.005; this.basemap.group.add(fill, edge); this.zones.push({ fill, edge, node: n.i });
    }
  }

  // ─── Groupes ───────────────────────────────────────────────
  private slide: { node: Float32Array; nodeR: Float32Array; k: number } | null = null;
  private donuts = new Map<string, { s: THREE.Sprite; ids: number[]; age: number; drawn: string }>();
  /** Une pastille par groupe, gardée d'une image à l'autre tant que ses membres ne changent pas */
  private drawGroups() {
    const keep = new Set<string>();
    for (const g of this.layout!.groups) {
      let h = 7; for (const i of g.ids) h = (h * 31 + i) >>> 0; const key = `${g.ids.length}:${h}`; keep.add(key);
      let d = this.donuts.get(key);
      if (!d) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false })); s.renderOrder = 8; this.root.add(s); this.donuts.set(key, (d = { s, ids: g.ids, age: 0, drawn: '' })); }
      d.s.position.set(...g.p); d.s.userData.r = g.r;
    }
    for (const [k, d] of this.donuts) if (!keep.has(k)) { d.s.material.map?.dispose(); d.s.material.dispose(); d.s.removeFromParent(); this.donuts.delete(k); }
    this.growGroups(0);
  }
  private growGroups(dt: number) { for (const d of this.donuts.values()) { d.age = reduced.matches ? 1 : Math.min(1, d.age + dt / 260); d.s.scale.setScalar(d.s.userData.r * 2 * Math.max(0.01, ease(d.age))); } }
  /** Anneau aux couleurs des membres, nombre au centre. Avec un filtre, le nombre ne compte que ce qui y répond */
  private paintGroups() {
    for (const d of this.donuts.values()) {
      const lit = d.ids.filter((i) => this.lit(i)), of = lit.length ? lit : d.ids, tally = new Map<string, number>();
      for (const i of of) { const c = onTheme(this.model!.nodes[i].color, this.theme); tally.set(c, (tally.get(c) ?? 0) + 1); }
      const parts = [...tally].sort((a, b) => b[1] - a[1]), look = `${of.length}|${this.theme.bg}|${parts.join()}`; d.s.material.opacity = lit.length ? 1 : 0.25;
      if (look === d.drawn) continue; d.drawn = look;
      const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = c.height = 160; const disc = (r: number, fill: string) => { g.beginPath(); g.arc(80, 80, r, 0, 7); g.fillStyle = fill; g.fill(); };
      disc(79, this.theme === DARK ? '#000000' : this.theme.ink); let a = -Math.PI / 2;
      for (const [color, n] of parts) { const b = a + (n / of.length) * Math.PI * 2; g.beginPath(); g.moveTo(80, 80); g.arc(80, 80, 74, a, b); g.fillStyle = color; g.fill(); a = b; }
      disc(52, this.theme.bg); g.fillStyle = this.theme.ink; g.font = `600 ${of.length > 999 ? 36 : of.length > 99 ? 46 : 56}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(of.length), 80, 84);
      d.s.material.map?.dispose(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; d.s.material.map = t; d.s.material.needsUpdate = true;
    }
  }
  /** Ouvre un groupe : on zoome dessus, ou on l'étale sur place si ses membres partagent le même lieu */
  openGroup(i: number) {
    const g = this.layout?.groups[i]; if (!g) return;
    const pts = g.ids.map((n) => this.placeOf(n)).filter((p) => !!p), x = pts.map((p) => mercX(p.lng)), y = pts.map((p) => mercY(p.lat)), low = (l: number[]) => l.reduce((s, v) => Math.min(s, v), Infinity), high = (l: number[]) => l.reduce((s, v) => Math.max(s, v), -Infinity), x0 = low(x), x1 = high(x), y0 = low(y), y1 = high(y), size = Math.max((x1 - x0) / WIDE, y1 - y0);
    this.hover(null);
    if (size < DEEP * 0.1) { this.apart = new Set(g.ids); this.setMode(this.mode, true, false); return; }
    this.goal = { half: clampRegion({ cx: 0, cy: 0, half: Math.min(this.region.half * 0.6, Math.max(DEEP, (size / 2) * 1.25)) }).half, x: (x0 + x1) / 2, y: (y0 + y1) / 2, at: null };
  }
  /** Lieu d'un élément sur la carte, au moment choisi */
  private placeOf(i: number) {
    const m = this.model!, n = m.nodes[i], o = n.occs.map((k) => m.occs[k]).filter((k) => k.geo);
    return o.filter((k) => k.moves && k.start <= (this.when?.until ?? Infinity)).pop()?.geo ?? n.geo ?? o[0]?.geo ?? null;
  }

  // ─── Temps ─────────────────────────────────────────────────
  when: Slice | null = null;
  /** Onglet ouvert : membres, voisins en retrait, et le reste caché. null : tout le dossier */
  scope: Uint8Array | null = null;
  setScope(s: Uint8Array | null, frame = true) {
    this.scope = s; if (!this.model) return; this.apart.clear();
    if (s && this.selectedNodes().some((i) => s[i] === AWAY)) this.select(null);
    if (!frame) this.setMode(this.mode, true, false); else if (this.onMap) this.overview(); else this.setMode(this.mode);
  }
  /** Lieux à montrer : ceux de l'onglet ouvert, ou tout le dossier */
  private spots() { const m = this.model!, s = this.scope; if (!s) return allGeo(m); const g = allGeo({ ...m, nodes: m.nodes.filter((n) => s[n.i] === MEMBER), occs: m.occs.filter((o) => s[o.node] === MEMBER) }); return g.length ? g : allGeo(m); }
  /** Centre et ampleur de l'onglet dans le graphe, rapportés au dossier entier */
  private gathered(): { c: THREE.Vector3; k: number } | null {
    const s = this.scope; if (!s || this.mode !== 'graph') return null; const p = this.cur.node, ids = [...s.keys()].filter((i) => s[i]); if (!ids.length) return null;
    const at = (i: number) => new THREE.Vector3().fromArray(p, i * 3), box = new THREE.Box3().setFromPoints(ids.map(at)), c = box.getCenter(new THREE.Vector3()), size = (list: number[], o: THREE.Vector3) => list.reduce((s, i) => Math.max(s, at(i).distanceTo(o)), 0.3);
    return { c, k: Math.max(1, Math.min(this.vr ? 1.6 : 2.4, size([...s.keys()], new THREE.Vector3()) / size(ids, c))) };
  }
  /** Part de sa taille que prend chaque élément : il grandit en apparaissant, s'efface hors de la période */
  private vis = new Float32Array(0); private tint = new THREE.Color();
  setWhen(w: Slice | null) {
    if (!w && !this.when) return; this.when = w;
    if (this.onMap) this.setMode(this.mode, true, false); else { this.place(); this.paint(); } this.labelClock = 0;
  }
  private share(i: number) {
    const s = this.scope?.[i]; if (s === AWAY) return 0; return (s === NEAR_TAB ? 0.7 : 1) * this.during(i);
  }
  private during(i: number) {
    const w = this.when; if (!w || this.mode === 'time') return 1; if (this.glows(i)) return 1.12; if (w.node[i] === ACTIVE) return 1;
    if (w.keep) return w.node[i] === UNDATED && !w.undated ? 0 : 0.75;
    // Sur le graphe, ce qui est hors période reste en filigrane pour garder la forme du réseau
    return w.node[i] === OUT ? (this.onMap ? 0 : 0.4) : w.undated ? 0.7 : 0;
  }
  /** Halos des objets dont un événement a lieu au moment choisi. `shine` : leur éclat, qui monte et retombe en douceur */
  private glow: Glow | null = null; private shine = new Float32Array(0);
  /** Force du retrait : sur fond sombre, une couleur garde plus de présence */
  private get rest() { return this.theme === DARK ? 0.8 : 0.68; }
  private get amber() { return this.theme === DARK ? '#ffc53d' : '#f0a000'; }
  private glows(i: number) { return !!this.when?.glow.node[i] && this.mode !== 'time' && this.wanted(i); }
  /** 0 : éteint, 1 : un bout allumé, 2 : allumé */
  private linkGlow(i: number) { const w = this.when, l = this.model!.links[i]; return w && this.mode !== 'time' && this.wanted(l.a) && this.wanted(l.b) ? w.glow.link[i] : 0; }
  private placeGlow() {
    const g = this.glow, v = this.live!, w = this.when; if (!g) return; g.start(); const done = new Set<number>();
    for (let i = 0; i < this.shine.length; i++) {
      if (!this.shine[i] || (!v.nodeR[i] && this.layout!.of[i] < 0)) continue; const k = this.layout!.of[i];
      if (k >= 0) { if (!done.has(k)) { done.add(k); const q = this.layout!.groups[k]; g.add(...q.p, q.r, this.shine[i]); } } else g.add(v.node[i * 3], v.node[i * 3 + 1], v.node[i * 3 + 2], this.reach(i), this.shine[i]);
    }
    // Avec le temps en hauteur, c'est aussi le fait daté qui s'allume, à sa date
    if (w && this.mode === 'cube') w.glow.occ.forEach((on, i) => { const n = this.model!.occs[i].node; if (on && this.glows(n)) g.add(v.occ[i * 3], v.occ[i * 3 + 1], v.occ[i * 3 + 2], v.occR[i] * 1.2, this.shine[n]); });
    g.end(this.onMap);
  }
  private grow(dt: number) {
    const n = this.model!.nodes.length; if (this.vis.length !== n) this.vis = new Float32Array(n).fill(1);
    let moved = false; const k = reduced.matches ? 1 : 1 - Math.exp(-dt / 120);
    for (let i = 0; i < n; i++) { const to = this.share(i), d = to - this.vis[i]; if (!d) continue; moved = true; this.vis[i] = Math.abs(d) < 0.01 ? to : this.vis[i] + d * k; }
    for (let i = 0; i < this.shine.length; i++) { const to = +this.glows(i), d = to - this.shine[i]; if (!d) continue; moved = true; this.shine[i] = Math.abs(d) < 0.01 ? to : this.shine[i] + d * k; }
    this.glow?.look(this.tint.set(this.amber), this.fog); this.tint.set(this.theme === DARK ? '#000000' : this.theme.ink); this.dots?.look(this.fog, this.tint); this.occDots?.look(this.fog, this.tint);
    if (moved) this.place();
  }
  refreshBasemap() { if (this.basemap.group.visible) { this.gridKm = this.basemap.update(this.region, this.theme, this.tiles, this.open, this.vr || this.frugal); this.raise(); } }

  // ─── Carte : on change l'étendue, les objets gardent leur taille ───
  get onMap() { return this.mode === 'map' || this.mode === 'cube'; }
  private regionDirty = false;
  private anchor: { x: number; y: number; t: number } | null = null;
  private setRegion(r: Region) { this.region = clampRegion(r, WIDE, this.open); this.regionDirty = true; }
  /** Étendue visée : le zoom la rejoint en douceur. `at` : place à l'écran du point qui ne doit pas bouger ; sans lui, on se recentre sur x, y */
  private goal: { half: number; x: number; y: number; at: [number, number] | null } | null = null;
  private cost = 0;
  private approach(dt: number) {
    const g = this.goal; if (!g) return; const r = this.region;
    // Un très gros dossier met trop longtemps à se replacer : on va droit au but
    const t = reduced.matches || this.cost > 40 ? 1 : 1 - Math.exp(-dt / 90), end = Math.abs(Math.log(g.half / r.half)) < 0.004 && (g.at || Math.hypot(g.x - r.cx, g.y - r.cy) < r.half * 0.004), half = end || t === 1 ? g.half : r.half * (g.half / r.half) ** t;
    if (g.at) this.setRegion({ cx: g.x - g.at[0] * half, cy: g.y - g.at[1] * half, half });
    else {
      // Le recentrage suit le grossissement, sinon la cible sort du cadre en route
      const k = end || t === 1 ? 1 : Math.abs(r.half / g.half - 1) > 0.01 ? Math.max(0, Math.min(1, (r.half - half) / (r.half - g.half))) : t; this.setRegion({ cx: r.cx + (g.x - r.cx) * k, cy: r.cy + (g.y - r.cy) * k, half });
    }
    if (end || t === 1) this.goal = null;
  }
  /** Point du sol de la carte visé par un rayon, de -1 à 1 */
  private floorAt(ray: THREE.Ray): [number, number] | null {
    const r = ray.clone().applyMatrix4(this.inv.copy(this.root.matrixWorld).invert()), y = this.basemap.group.position.y, t = (y - r.origin.y) / r.direction.y;
    if (!(t > 0)) return null;
    const x = (r.origin.x + r.direction.x * t) / (TABLE / 2), z = (r.origin.z + r.direction.z * t) / (TABLE / 2);
    const ex = this.open ? OPEN : WIDE, ey = this.open ? OPEN : 1; return Math.abs(x) <= ex && Math.abs(z) <= ey ? [x, z] : null;
  }
  /** Zoome sur le point visé, ou recentre sur la sélection si aucun rayon n'est donné */
  zoomMap(k: number, ray?: THREE.Ray) {
    this.drift = null; const r = this.region, half = clampRegion({ ...r, half: (this.goal?.half ?? r.half) / k }, WIDE, this.open).half; this.apart.clear();
    // Le point visé reste fixe pendant tout le geste : le lieu de l'objet visé s'il y en a un, sinon le sol
    const now = performance.now();
    if (ray && (!this.anchor || now - this.anchor.t > 400)) {
      const g = this.geoOf(this.pick(ray, 0.03, false)), f = g ? null : this.floorAt(ray);
      this.anchor = g ? { x: mercX(g.lng), y: mercY(g.lat), t: now } : f ? { x: r.cx + f[0] * r.half, y: r.cy + f[1] * r.half, t: now } : null;
    }
    const a = ray && this.anchor; if (a) { a.t = now; this.goal = { half, x: a.x, y: a.y, at: [(a.x - r.cx) / r.half, (a.y - r.cy) / r.half] }; return; }
    const g = !ray && this.geoOf(this.selected); this.goal = g ? { half, x: mercX(g.lng), y: mercY(g.lat), at: null } : { half, x: r.cx, y: r.cy, at: [0, 0] };
  }
  private geoOf(h: Hit | null) {
    const m = this.model!; if (!h || h.kind === 'link') return null;
    if (h.kind === 'group') {
      // Le membre le plus central : zoomer sur la moyenne mènerait dans le vide entre deux amas
      const g = this.layout!.groups[h.i], q = (g?.ids ?? []).map((i) => this.placeOf(i)).filter((p) => !!p), r = this.region; if (!g) return null;
      const d = (p: { lng: number; lat: number }) => Math.hypot((mercX(p.lng) - r.cx) / r.half - g.p[0] / (TABLE / 2), (mercY(p.lat) - r.cy) / r.half - g.p[2] / (TABLE / 2)); return q.sort((a, b) => d(a) - d(b))[0] ?? null;
    }
    if (h.kind === 'occ' && m.occs[h.i].geo) return m.occs[h.i].geo;
    return this.placeOf(this.selectedNodes(h)[0]);
  }
  /** Ce que la carte garde de vitesse quand on la lâche, en parts de l'étendue par milliseconde */
  private drift: [number, number] | null = null; private pulled: [number, number] = [0, 0]; private speed: [number, number] = [0, 0];
  /** On attrape le sol : le point saisi reste sous le pointeur, quelle que soit l'inclinaison */
  dragMap(from: THREE.Ray, to: THREE.Ray, dx: number, dy: number) {
    const a = this.floorAt(from), b = this.floorAt(to);
    // Près de l'horizon, un pixel vaudrait des kilomètres
    if (!a || !b || (this.open && Math.max(Math.hypot(...a), Math.hypot(...b)) > RIM * 0.8)) this.panMap(dx, dy); else this.shift(b[0] - a[0], b[1] - a[1]);
  }
  release() { const [u, v] = this.speed, n = Math.hypot(u, v), k = Math.min(1, 0.004 / (n || 1)); if (this.open && n > 2e-4 && this.cost < 40 && !reduced.matches) this.drift = [u * k, v * k]; }
  stop() { this.drift = null; this.speed = [0, 0]; }
  private coast(dt: number) {
    const k = 1 - Math.exp(-dt / 40); for (const i of [0, 1]) this.speed[i] += (this.pulled[i] / dt - this.speed[i]) * k; this.pulled = [0, 0];
    const d = this.drift; if (!d) return; this.shift(d[0] * dt, d[1] * dt); this.pulled = [0, 0]; const f = Math.exp(-dt / 230); d[0] *= f; d[1] *= f; if (Math.hypot(...d) < 3e-5) this.drift = null;
  }
  private shift(u: number, v: number) {
    const r = this.region, g = this.goal; if (g?.at) { g.at[0] += u; g.at[1] += v; } else if (g) this.goal = null;
    this.pulled[0] += u; this.pulled[1] += v; this.setRegion({ ...r, cx: r.cx - u * r.half, cy: r.cy - v * r.half });
  }
  /** Nord en haut, sans changer d'étendue */
  north() { const p = POSE[this.mode]; if (!this.flat) this.goPose(new THREE.Vector3(0, p.y, p.z), 0, p.pitch, 1, true); }
  panMap(dx: number, dy: number) {
    // Un déplacement vertical à l'écran parcourt plus de sol quand la table est vue de biais
    const s = this.root.scale.x * (TABLE / 2), dz = -dy / Math.max(0.35, Math.abs(Math.sin(this.pitch))), c = Math.cos(-this.yaw), q = Math.sin(-this.yaw);
    this.shift((dx * c + dz * q) / s, (-dx * q + dz * c) / s);
  }
  /** Retour à tout le dossier */
  overview() { this.goal = this.drift = null; this.apart.clear(); if (this.onMap) { this.region = regionOf(this.spots()); this.setMode(this.mode); } else this.home(); }

  /** Recadre la carte sur la sélection et ses voisins, ou sur tout le dossier */
  frameSelection() {
    const m = this.model!; let pts = this.spots();
    if (this.selected) {
      const ids = new Set([...this.neighbours, ...this.selectedNodes()]);
      const near = m.nodes.filter((n) => ids.has(n.i)).flatMap((n) => [n.geo, ...n.occs.map((i) => m.occs[i].geo)]).filter((g) => !!g);
      if (near.length) pts = near;
    }
    this.goal = null; this.region = regionOf(pts); this.setMode(this.mode);
  }

  // ─── Cadrage ───────────────────────────────────────────────
  home(animate = true) {
    const p = this.flat ? { yaw: 0, pitch: this.onMap ? Math.PI / 2 : 0, y: 0, z: this.onMap ? -3 : -3.6 } : (this.vr ? POSE_VR : POSE)[this.mode], ball = this.volume;
    // Un peu de biais, pour voir le volume dès l'arrivée
    // L'escalier de la hiérarchie se lit de face, un peu d'en haut
    const stair = ball && this.depth === 'tree', at = new THREE.Vector3(0, p.y, ball && !this.vr ? (stair ? -3.9 : -3.3) : p.z), yaw = stair ? 0 : ball ? -0.4 : this.open ? 0 : p.yaw, pitch = stair ? 0.3 : ball ? 0.22 : p.pitch, g = this.gathered();
    if (g) at.sub(g.c.multiplyScalar(g.k).applyEuler(new THREE.Euler(pitch, yaw, 0, 'XYZ')));
    // En VR, plus étroit : la commande reste à côté
    this.goPose(at, yaw, pitch, g?.k ?? (stair && this.vr ? 0.75 : 1), animate);
  }
  private goPose(p: THREE.Vector3, yaw: number, pitch: number, s: number, animate: boolean) {
    const to = { p, yaw, pitch, s };
    // Après plusieurs tours, on revient par le plus court
    const d = this.yaw - yaw; this.yaw = yaw + d - Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
    if (!animate || reduced.matches) { this.poseT = 1; this.applyPose(to); return; }
    this.poseFrom = { p: this.root.position.clone(), yaw: this.yaw, pitch: this.pitch, s: this.root.scale.x }; this.poseTo = to; this.poseT = 0;
  }
  private applyPose(o: { p: THREE.Vector3; yaw: number; pitch: number; s: number }) {
    this.yaw = o.yaw; this.pitch = o.pitch; this.root.position.copy(o.p); this.root.scale.setScalar(o.s);
    this.root.quaternion.setFromEuler(new THREE.Euler(o.pitch, o.yaw, 0, 'XYZ')); this.root.updateMatrixWorld(true);
  }
  /** Point autour duquel on tourne et on zoome : la sélection, sinon le centre */
  private pivot(): THREE.Vector3 { return (!this.open && this.selected && this.pointOf(this.selected)) || new THREE.Vector3(); }
  private around(fn: () => void, at = this.pivot()) {
    this.poseT = 1;
    const before = this.root.localToWorld(at.clone()); fn();
    this.applyPose({ p: this.root.position, yaw: this.yaw, pitch: this.pitch, s: this.root.scale.x });
    this.root.position.add(before.sub(this.root.localToWorld(at.clone()))); this.root.updateMatrixWorld(true);
  }
  rotate(dx: number, dy: number) { if (this.flat) return; this.around(() => { this.yaw += dx; this.pitch = Math.max(this.open ? 0.2 : -1.55, Math.min(1.55, this.pitch + dy)); }); }
  pan(dx: number, dy: number) { this.poseT = 1; this.root.position.x += dx; this.root.position.y += dy; this.root.updateMatrixWorld(true); }
  /** Avance dans la scène : c'est la maquette qui recule. Bornée, pour ne pas se perdre dans le vide */
  walk(step: THREE.Vector3) { this.poseT = 1; const p = this.root.position.sub(step), max = 6 + 1.5 * this.root.scale.x; if (p.length() > max) p.setLength(max); this.root.updateMatrixWorld(true); }
  zoom(k: number, worldPoint?: THREE.Vector3) {
    const s = Math.max(0.2, Math.min(60, this.root.scale.x * k));
    this.around(() => { this.root.scale.setScalar(s); }, worldPoint ? this.root.worldToLocal(worldPoint.clone()) : undefined);
  }
  private grip: { p: THREE.Vector3; t: number } | null = null;
  /** Zoome sur l'objet visé, à sa profondeur, sinon sur le plan du centre. Le point tient pendant tout le geste */
  zoomAt(k: number, ray: THREE.Ray) {
    const now = performance.now();
    if (!this.grip || now - this.grip.t > 400) {
      const h = this.pick(ray, 0.03, false), at = h && this.pointOf(h);
      this.grip = { p: at ? this.root.localToWorld(at) : ray.at(Math.max(0.5, -this.root.position.z), new THREE.Vector3()), t: now };
    }
    this.grip.t = now; this.zoom(k, this.grip.p);
  }
  /** Amène l'objet devant le regard, en grossissant si demandé */
  bring(h: Hit, k: number, dist: number) {
    // Sur la carte ouverte, c'est le terrain qui vient sous l'objet
    const geo = this.open && this.geoOf(h); if (geo) { this.goal = { half: this.region.half / k, x: mercX(geo.lng), y: mercY(geo.lat), at: null }; return; }
    const at = this.pointOf(h); if (!at) return;
    const s = Math.max(0.2, Math.min(60, this.root.scale.x * k));
    const off = at.clone().multiplyScalar(s).applyQuaternion(this.root.quaternion);
    this.goPose(new THREE.Vector3(0, 0, -dist).sub(off), this.yaw, this.pitch, s, true);
  }

  // ─── Sélection ─────────────────────────────────────────────
  selectedNodes(h = this.selected): number[] {
    const m = this.model; if (!h || !m) return [];
    return h.kind === 'group' ? this.layout?.groups[h.i]?.ids ?? [] : h.kind === 'node' ? [h.i] : h.kind === 'occ' ? [m.occs[h.i].node] : [m.links[h.i].a, m.links[h.i].b];
  }
  select(h: Hit | null) {
    this.selected = h; this.picked = this.selectedNodes(); this.neighbours.clear();
    if (h && h.kind !== 'link') { const [n] = this.selectedNodes(h); for (const l of this.model!.links) { if (l.a === n) this.neighbours.add(l.b); if (l.b === n) this.neighbours.add(l.a); } }
    this.place(); this.paint(); this.labelClock = 0;
  }
  hover(h: Hit | null) { if (!sameHit(h, this.hovered)) { this.hovered = h; this.labelClock = 0; } }
  setMatches(s: Set<number> | null) { this.matches = s; this.paint(); this.labelClock = 0; }
  /** Position dans la scène */
  pointOf(h: Hit): THREE.Vector3 | null {
    if (!this.live) return null;
    const v = this.live;
    if (h.kind === 'group') { const g = this.layout!.groups[h.i]; return g ? new THREE.Vector3(...g.p) : null; }
    if (h.kind === 'link') { const p = v.link, k = h.i * 6; return new THREE.Vector3((p[k] + p[k + 3]) / 2, (p[k + 1] + p[k + 4]) / 2, (p[k + 2] + p[k + 5]) / 2); }
    const p = h.kind === 'node' ? v.node : v.occ; return new THREE.Vector3(p[h.i * 3], p[h.i * 3 + 1], p[h.i * 3 + 2]);
  }
  private linkShown(i: number) {
    // Un lien entre deux voisins n'appartient pas à l'onglet
    const w = this.when, s = this.scope; if (s && (s[this.model!.links[i].a] || -9) + (s[this.model!.links[i].b] || -9) < MEMBER + NEAR_TAB) return false;
    if (w && this.mode !== 'time') { const l = this.model!.links[i]; if ((w.link[i] === OUT && !w.keep) || (w.link[i] === UNDATED && !w.undated && !w.glow.link[i]) || !this.share(l.a) || !this.share(l.b)) return false; }
    return !!this.layout!.linkOn[i] || this.touches(i);
  }
  private touches(i: number) {
    if (!this.selected) return false;
    const l = this.model!.links[i];
    return this.selected.kind === 'link' ? this.selected.i === i : this.picked.includes(l.a) || this.picked.includes(l.b);
  }
  /** Retenu par le filtre et l'onglet, quel que soit le moment */
  private wanted(n: number) { return !(this.matches && !this.matches.has(n)) && !(this.scope && this.scope[n] !== MEMBER && !this.selected) && this.scope?.[n] !== AWAY; }
  /** En retrait seulement à cause de la date */
  private resting(n: number) { return !!this.when?.keep && this.mode !== 'time' && !this.selected && this.wanted(n) && this.when.node[n] !== ACTIVE; }
  private lit(n: number) {
    if (!this.wanted(n)) return false;
    if (this.when && this.mode !== 'time' && this.when.node[n] !== ACTIVE) return false;
    return !this.selected || this.neighbours.has(n) || this.picked.includes(n);
  }

  /** L'objet le plus proche du rayon, aimanté dans un cône de `tol` radians */
  pick(ray: THREE.Ray, tol: number, anyLink = true): Hit | null {
    if (!this.live || !this.model || this.anim < 1) return null;
    const r = ray.clone().applyMatrix4(this.inv.copy(this.root.matrixWorld).invert()), v = this.live;
    const o = r.origin, d = r.direction;
    let best: Hit | null = null, score = Infinity;
    const test = (p: Float32Array, i: number, rad: number, kind: Hit['kind'], extra: number) => {
      const x = p[i * 3] - o.x, y = p[i * 3 + 1] - o.y, z = p[i * 3 + 2] - o.z, t = x * d.x + y * d.y + z * d.z;
      if (t <= 0) return;
      const off = Math.sqrt(Math.max(0, x * x + y * y + z * z - t * t)), a = Math.max(0, off - rad) / t + extra;
      // À écart égal, le plus aligné puis le plus proche
      if (a < tol + extra && a + (off / t) * 0.3 + t * 1e-5 < score) { score = a + (off / t) * 0.3 + t * 1e-5; best = { kind, i }; }
    };
    for (let i = 0; i < v.nodeR.length; i++) if (v.nodeR[i] > 0 && this.vis[i] !== 0) test(v.node, i, v.nodeR[i], 'node', 0);
    const G = this.layout!.groups; if (G.length) { const p = new Float32Array(G.flatMap((g) => g.p)); G.forEach((g, i) => test(p, i, g.r, 'group', 0)); if (best) return best; }
    for (let i = 0; i < v.occR.length; i++) if (v.occR[i] > 0) test(v.occ, i, v.occR[i], 'occ', 0);
    if (best) return best;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), on = new THREE.Vector3(), at = new THREE.Vector3();
    for (let i = 0; i < this.model.links.length; i++) {
      if (!this.linkShown(i) || (!anyLink && !this.touches(i))) continue;
      a.fromArray(v.link, i * 6); b.fromArray(v.link, i * 6 + 3);
      const q = Math.sqrt(r.distanceSqToSegment(a, b, on, at)) / Math.max(1e-6, on.distanceTo(o));
      if (q < tol * 0.6 && q < score) { score = q; best = { kind: 'link', i }; }
    }
    return best;
  }

  // ─── Image par image ───────────────────────────────────────
  private live: typeof this.cur | null = null;
  step(dt: number) {
    if (!this.layout) return;
    if (!this.onMap) this.goal = this.drift = null; else if (dt > 0) { this.approach(dt); this.coast(dt); }
    if (this.regionDirty && dt > 0) { this.regionDirty = false; if (this.onMap) { const t = performance.now(); this.sliding = true; this.setMode(this.mode, false, false); this.sliding = false; this.cost = performance.now() - t; } this.onRegion(); }
    this.mist(dt); if (this.onMap) { this.basemap.edge(this.root, this.open); this.basemap.drape(this.renderer, this.open, dt); } this.face(); if (this.city) { if (this.tiles === 'satellite' && this.renderer) this.buildings.setPhoto(this.basemap.photo(this.renderer, this.open)); this.buildings.step(dt, this.root); }
    // Le téléphone se passe d'ombres : deux yeux à dessiner suffisent
    this.sun.castShadow = !this.vr && !this.flat && !this.dots; const c = this.root.position, z = this.open ? 3.8 : Math.min(2.6, 1.7 * this.root.scale.x), cam = this.sun.shadow.camera;
    this.sun.target.position.copy(c); this.sun.position.set(c.x - 1.6, c.y + 5, c.z + 2.6); if (cam.right !== z) { cam.left = cam.bottom = -z; cam.right = cam.top = z; cam.near = 0.5; cam.far = 12; cam.updateProjectionMatrix(); }
    this.ground.visible = this.volume && !this.dots && !this.vr && this.root.scale.x < 1.25; this.ground.position.set(c.x, c.y - BALL * this.root.scale.x - 0.12, c.z);
    if (this.spin && !this.hold && !this.moving && (!this.hovered || this.hovered.kind === 'link')) this.rotate((dt / 40_000) * Math.PI * 2, 0);
    if (this.poseT < 1) {
      this.poseT = Math.min(1, this.poseT + dt / this.animMs); const t = ease(this.poseT), a = this.poseFrom!, b = this.poseTo!;
      this.applyPose({ p: a.p.clone().lerp(b.p, t), yaw: a.yaw + (b.yaw - a.yaw) * t, pitch: a.pitch + (b.pitch - a.pitch) * t, s: a.s * (b.s / a.s) ** t });
    }
    this.fit(); this.grow(dt); this.growGroups(dt); const S = this.slide; if (S) S.k *= Math.exp(-dt / 90);
    if (this.anim < 1 || !this.live || dt === 0 || S) {
      const was = this.anim; this.anim = Math.min(1, this.anim + dt / this.animMs);
      const t = ease(this.anim), mix = (a: Float32Array, b: Float32Array) => { const o = new Float32Array(b.length); for (let i = 0; i < o.length; i++) o[i] = a[i] + (b[i] - a[i]) * t; return o; };
      const f = this.from, c = this.cur;
      this.live = this.anim >= 1 ? c : { node: mix(f.node, c.node), nodeR: mix(f.nodeR, c.nodeR), occ: mix(f.occ, c.occ), occR: mix(f.occR, c.occR), link: mix(f.link, c.link) };
      if (S && S.k < 0.01) this.slide = null;
      else if (S && this.anim >= 1) {
        const v = { ...c, node: c.node.slice(), nodeR: c.nodeR.slice(), link: c.link.slice() };
        for (let i = 0; i < v.node.length; i++) v.node[i] += (S.node[i] - v.node[i]) * S.k; for (let i = 0; i < v.nodeR.length; i++) if (c.nodeR[i] > 0) v.nodeR[i] += (Math.max(S.nodeR[i], 0.01) - v.nodeR[i]) * S.k;
        for (const l of this.model!.links) for (let j = 0; j < 3; j++) { v.link[l.i * 6 + j] = v.node[l.a * 3 + j]; v.link[l.i * 6 + 3 + j] = v.node[l.b * 3 + j]; } this.live = v;
      }
      this.place();
      if (was < 1 && this.anim >= 1) this.settle();
    }
  }
  /** En zoomant, les distances grandissent plus vite que les objets : ce qui se touchait se sépare */
  private slim = 1;
  private resize(l: typeof this.cur, k: number) { for (const r of [l.nodeR, l.occR]) for (let i = 0; i < r.length; i++) r[i] *= k; }
  private fit() {
    const want = Math.max(1, this.root.scale.x) ** -0.7; if (Math.abs(want / this.slim - 1) < 0.02 && (want !== 1 || this.slim === 1)) return;
    for (const l of new Set([this.from, this.cur, this.live ?? this.cur])) this.resize(l, want / this.slim);
    this.slim = want; this.place();
  }
  /** Le lointain s'estompe derrière la sélection, ou derrière le centre. Sans relief stéréo, c'est ce qui dit ce qui est devant */
  private focus = 0;
  /** La graduation du temps tourne avec la vue : toujours au fond, toujours lisible */
  private face() {
    if (!this.wall.visible) return; this.wall.rotation.y = -this.yaw; const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    this.fixed.forEach((f, i) => { const [x, y, z] = this.fixedText[i].p; f.sprite.position.set(x * c - z * s, y, x * s + z * c); });
  }
  private mist(dt: number) {
    const far = { none: 0, light: 3, medium: 1.6, strong: 0.95 }[this.haze];
    // Carte ouverte, vue rasante : le bord lointain se fond dans le décor
    if (this.open) { const d = -this.root.position.z, k = this.mode === 'cube' ? { none: 9, light: 1.5, medium: 1, strong: 0.4 }[this.haze] : 1; this.fog.near = Math.max(4, d + 2.2 * k); this.fog.far = this.fog.near + 3 * k; this.focus = 0; return; }
    if (!far || !(this.mode === 'cube' || (this.mode === 'graph' && this.relief !== 'none'))) { this.fog.near = 1e4; this.fog.far = 2e4; this.focus = 0; return; }
    // Quand on se promène au milieu des objets, le brouillard ne doit pas coller au visage
    const p = this.selected && this.pointOf(this.selected), at = Math.max(1, (p ? this.root.localToWorld(p) : this.root.position).length());
    this.focus = this.focus ? this.focus + (at - this.focus) * (1 - Math.exp(-dt / 250)) : at;
    // Rapporté à ce qu'on voit : en gros plan, le fond proche s'estompe aussi
    const w = Math.min(this.root.scale.x * BALL, Math.max(0.9, this.focus * 0.6));
    this.fog.near = Math.max(0.05, this.focus - w * 0.3); this.fog.far = this.focus + w * far;
  }
  /** Rayon visible : une photo déborde de la forme qu'elle remplace */
  private reach(i: number) { const g = this.layout!.of[i]; if (g >= 0) return this.layout!.groups[g].r; return this.live!.nodeR[i] * (this.vis[i] ?? 1) * (this.images.get(i)?.visible ? PHOTO : 1); }
  /** Photo déjà décodée d'un élément, pour la fiche en VR */
  photo(i: number): HTMLCanvasElement | null { const s = this.images.get(i); return s?.visible ? (s.material.map!.image as HTMLCanvasElement) : null; }
  /** Un lien s'arrête au bord des objets : il ne traverse ni les formes ni les photos. Faux s'il n'a plus de longueur */
  private trimmed(l: number, a: THREE.Vector3, b: THREE.Vector3): boolean {
    const v = this.live!, L = this.model!.links[l]; a.fromArray(v.link, l * 6); b.fromArray(v.link, l * 6 + 3);
    const len = a.distanceTo(b); if (this.mode === 'time' && L.start !== null) return len > 1e-5;
    const ra = this.reach(L.a) * 1.1, rb = this.reach(L.b) * 1.1; if (len <= ra + rb + 1e-5) return false;
    const x = a.clone(); a.lerp(b, ra / len); b.lerp(x, rb / len); return true;
  }
  private placeWires() {
    const v = this.live!, m = this.model!, at = this.wires!.geometry.attributes.position as THREE.BufferAttribute, p = at.array as Float32Array, bold: number[] = [];
    for (let i = 0; i < m.links.length; i++) {
      const k = i * 6; if (!this.linkShown(i)) { p.fill(0, k, k + 6); continue; } for (let j = 0; j < 6; j++) p[k + j] = v.link[k + j];
      if (bold.length < 3000 && (this.touches(i) || (this.when && this.linkGlow(i) === FULL))) bold.push(i);
    }
    at.needsUpdate = true; if (this.bold) { this.bold.removeFromParent(); this.bold.geometry.dispose(); (this.bold.material as LineMaterial).dispose(); this.bold = null; } if (!bold.length) return;
    const g = new LineSegmentsGeometry(), c = new THREE.Color(); g.setPositions(bold.flatMap((i) => Array.from(v.link.subarray(i * 6, i * 6 + 6))));
    g.setColors(bold.flatMap((i) => { c.set(this.touches(i) ? this.theme.accent : this.amber); return [c.r, c.g, c.b, c.r, c.g, c.b]; }));
    const look = new LineMaterial({ linewidth: bold.length > 300 ? 1.2 : 2.2, vertexColors: true, fog: true }); look.vertexShader = look.vertexShader.replace('#include <fog_vertex>', `${FRONT}\n#include <fog_vertex>`);
    this.bold = new LineSegments2(g, look); this.bold.frustumCulled = false; this.content.add(this.bold);
  }
  private place() {
    const v = this.live, m = this.model; if (!v || !m) return;
    const M = new THREE.Matrix4();
    // Vue de dessus : les formes se couchent pour montrer leur face
    const lay = this.flat && this.onMap;
    const put = (mesh: THREE.InstancedMesh, k: number, p: Float32Array, i: number, r: number) => { if (lay) M.makeRotationX(-Math.PI / 2).scale(new THREE.Vector3(r, r, r)); else M.makeScale(r, r, r); M.setPosition(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); mesh.setMatrixAt(k, M); };
    // Dans une foule de points, la sélection et ses voisins grossissent pour se voir
    const big = this.dots && this.selected && v.nodeR.length ? new Set([...this.selectedNodes(), ...this.neighbours]) : null, near = big && big.size < 400 ? big : big && new Set(this.selectedNodes());
    this.dots?.put(v.node, (i) => { if (this.images.get(i)?.visible) return 0; const r = v.nodeR[i], k = this.vis[i] ?? 1; return r > 0 && near?.has(i) ? -Math.max(r, 0.013) * k : r > 0 && !big && this.when && this.glows(i) ? -Math.max(r, 0.009) * k : r * k; }); this.occDots?.put(v.occ, (i) => v.occR[i]);
    if (this.wires) this.placeWires();
    for (const { mesh, edge, ids } of this.meshes) {
      ids.forEach((i, k) => { const r = this.images.get(i)?.visible ? 0 : v.nodeR[i] * (this.vis[i] ?? 1); put(mesh, k, v.node, i, r); put(edge, k, v.node, i, r * 1.1); }); mesh.instanceMatrix.needsUpdate = edge.instanceMatrix.needsUpdate = true;
    }
    for (const [i, sp] of this.images) { const r = v.nodeR[i] * (this.vis[i] ?? 1) * 2 * PHOTO, a = sp.userData.aspect ?? 1; sp.position.fromArray(v.node, i * 3); sp.scale.set(a > 1 ? r : r * a, a > 1 ? r / a : r, 1); }
    if (this.occMesh) { for (let i = 0; i < v.occR.length; i++) put(this.occMesh, i, v.occ, i, v.occR[i]); this.occMesh.instanceMatrix.needsUpdate = true; }
    for (const b of this.batches) {
      const p = new Float32Array(b.ids.length * 6);
      const u = new THREE.Vector3(), w = new THREE.Vector3();
      b.ids.forEach((i, k) => { const on = this.linkShown(i) && this.trimmed(i, u, w); u.toArray(p, k * 6); (on ? w : u).toArray(p, k * 6 + 3); });
      const attr = b.obj.geometry.attributes.instanceStart as THREE.InterleavedBufferAttribute;
      (attr.data.array as Float32Array).set(p); attr.data.needsUpdate = true;
      if (b.dashed) b.obj.computeLineDistances();
    }
    if (this.tubes) {
      const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), S = new THREE.Vector3(), w = 0.0052 * this.slim;
      this.tubeIds.forEach((l, k) => {
        const ok = this.trimmed(l, a, b); d.subVectors(b, a); const len = d.length(), on = ok && this.linkShown(l), r = on ? w * (this.touches(l) ? 1.5 : 1 + this.linkGlow(l) * 0.4) : 0;
        q.setFromUnitVectors(up, len > 1e-5 ? d.divideScalar(len) : up); M.compose(a.add(b).multiplyScalar(0.5), q, S.set(r, on ? len : 0, r)); this.tubes!.setMatrixAt(k, M);
      });
      this.tubes.instanceMatrix.needsUpdate = true;
    }
    if (this.arrows) {
      const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), S = new THREE.Vector3();
      this.arrowLinks.forEach(({ l, toB }, k) => {
        a.fromArray(v.link, l * 6); b.fromArray(v.link, l * 6 + 3); if (!toB) { d.copy(a); a.copy(b); b.copy(d); }
        d.subVectors(b, a); const len = d.length(), L = m.links[l], end = toB ? L.b : L.a, start = m.links[l].start !== null && this.mode === 'time';
        const s = this.linkShown(l) && len > 0.02 ? Math.min(0.045 * this.slim, len * 0.3, this.reach(end) * 1.4) : 0;
        q.setFromUnitVectors(up, d.normalize()); b.addScaledVector(d, -(start ? 0 : this.reach(end) * 1.12)); M.compose(b, q, S.setScalar(s)); this.arrows!.setMatrixAt(k, M);
      });
      this.arrows.instanceMatrix.needsUpdate = true;
    }
    this.placeGlow();
  }
  /** Seule la partie de carte affichée change : les couleurs des éléments restent bonnes */
  private sliding = false; private readonly tones = new Map<string, THREE.Color>();
  private paint() {
    const m = this.model; if (!m || !this.layout) return; const all = !this.sliding || !this.dots;
    const bg = new THREE.Color(this.theme.bg), c = new THREE.Color(), accent = new THREE.Color(this.theme.accent);
    const dim = (hex: string, on: boolean, k = 0.86) => { let t = this.tones.get(hex); if (!t) this.tones.set(hex, (t = new THREE.Color(hex))); c.copy(t); return on ? c : c.lerp(bg, k); };
    const ink = new THREE.Color(this.theme === DARK ? '#000000' : this.theme.ink);
    if (this.dots && all) { for (let i = 0; i < m.nodes.length; i++) { const on = this.lit(i); this.dots.paint(i, dim(onTheme(m.nodes[i].color, this.theme), on, this.resting(i) ? this.rest : 0.86), on && this.glows(i)); } this.dots.painted(); }
    if (this.occDots && all) { for (const o of m.occs) this.occDots.paint(o.i, dim(onTheme(m.nodes[o.node].color, this.theme), this.lit(o.node) && (!this.when?.keep || !!this.when.glow.occ[o.i]), this.resting(o.node) || this.lit(o.node) ? this.rest : 0.86)); this.occDots.painted(); }
    for (const { mesh, edge, ids } of this.meshes) {
      ids.forEach((i, k) => {
        const on = this.lit(i), fade = this.resting(i) ? this.rest : 0.86, hex = onTheme(m.nodes[i].color, this.theme); mesh.setColorAt(k, dim(hex, on, fade));
        if (on && this.glows(i)) c.set(this.amber); else { c.set(hex).lerp(ink, 0.6); if (!on) c.lerp(bg, fade); } edge.setColorAt(k, c);
      });
      mesh.instanceColor!.needsUpdate = edge.instanceColor!.needsUpdate = true;
    }
    this.paintGroups();
    for (const [i, sp] of this.images) sp.material.opacity = this.lit(i) ? 1 : this.resting(i) ? 0.35 : 0.15;
    if (this.occMesh) { for (const o of m.occs) this.occMesh.setColorAt(o.i, dim(onTheme(m.nodes[o.node].color, this.theme), this.lit(o.node) && (!this.when?.keep || !!this.when.glow.occ[o.i]), this.resting(o.node) || this.lit(o.node) ? this.rest : 0.86)); this.occMesh.instanceColor!.needsUpdate = true; }
    for (const z of this.zones) { const on = this.lit(z.node), show = this.share(z.node) > 0; z.fill.visible = z.edge.visible = show; z.fill.material.opacity = on ? 0.4 : 0.1; (z.edge.material as LineMaterial).opacity = on ? 1 : 0.3; }
    const sel = this.selected, nodes = new Set(this.selectedNodes());
    const strong = (i: number) => !!sel && (sel.kind === 'link' ? sel.i === i : nodes.has(m.links[i].a) || nodes.has(m.links[i].b));
    const linkColor = (i: number) => {
      if (strong(i)) return c.copy(accent); const l = m.links[i], w = this.mode === 'time' ? null : this.when, glow = sel ? 0 : this.linkGlow(i);
      if (glow) return c.set(l.color).lerp(this.tint.set(this.amber), glow === FULL ? 1 : 0.6);
      const calm = !sel && !!w?.keep && this.wanted(l.a) && this.wanted(l.b); return dim(l.color, !sel && !calm && this.lit(l.a) && this.lit(l.b), calm ? this.rest : 0.86);
    };
    if (this.wires && all) { const a = this.wires.geometry.attributes.color as THREE.BufferAttribute, p = a.array as Float32Array; for (let i = 0; i < m.links.length; i++) { linkColor(i).toArray(p, i * 6); c.toArray(p, i * 6 + 3); } a.needsUpdate = true; }
    for (const b of this.batches) {
      const a = (b.obj.geometry.attributes.instanceColorStart as THREE.InterleavedBufferAttribute).data, p = a.array as Float32Array;
      b.ids.forEach((i, k) => { linkColor(i).toArray(p, k * 6); c.toArray(p, k * 6 + 3); }); a.needsUpdate = true;
    }
    if (this.tubes) { this.tubeIds.forEach((l, k) => this.tubes!.setColorAt(k, linkColor(l))); this.tubes.instanceColor!.needsUpdate = true; }
    if (this.arrows) { this.arrowLinks.forEach(({ l }, k) => this.arrows!.setColorAt(k, linkColor(l))); this.arrows.instanceColor!.needsUpdate = true; }
    if (this.trails) {
      const a = (this.trails.geometry.attributes.instanceColorStart as THREE.InterleavedBufferAttribute).data, p = a.array as Float32Array;
      this.trailNodes.forEach((n, k) => { dim(onTheme(m.nodes[n].color, this.theme), this.lit(n)).toArray(p, k * 6); c.toArray(p, k * 6 + 3); }); a.needsUpdate = true;
    }
  }
  private relabelFixed() {
    this.fixed.forEach((s) => s.dispose());
    this.fixed = this.fixedText.map((l) => { const s = new LabelSprite(); s.sprite.material.fog = false; s.set(l.text, this.theme, false, this.theme.soft); s.sprite.position.set(...l.p); s.sprite.visible = true; this.root.add(s.sprite); return s; });
  }

  /** Distance à l'œil du dernier objet essayé par `onScreen` */
  private eyeAt = 1;
  private onScreen(camera: THREE.Camera, v: typeof this.cur) {
    const e = new THREE.Matrix4().multiplyMatrices((camera as THREE.PerspectiveCamera).projectionMatrix, camera.matrixWorldInverse).multiply(this.root.matrixWorld).elements, p = v.node;
    return (i: number) => { const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], w = e[3] * x + e[7] * y + e[11] * z + e[15]; this.eyeAt = w; return w > 0.02 && Math.abs(e[0] * x + e[4] * y + e[8] * z + e[12]) < w * 1.05 && Math.abs(e[1] * x + e[5] * y + e[9] * z + e[13]) < w * 1.05; };
  }
  private candidates(see: (i: number) => boolean, chosen: Set<number>, hov: Hit | null): number[] {
    const v = this.live!, out = new Set<number>(chosen); if (hov?.kind === 'node') out.add(hov.i); for (const i of this.neighbours) { if (out.size > 200) break; out.add(i); }
    let left = 240; const take = (i: number) => { if (v.nodeR[i] > 0 && this.vis[i] !== 0 && !out.has(i) && see(i) && this.lit(i)) { out.add(i); left--; } };
    if (this.when) for (const i of this.ranked) { if (left < 120) break; if (this.glows(i)) take(i); }
    if (!this.selected && !this.quiet) for (const i of this.ranked) { if (!left) break; take(i); } return [...out];
  }

  /** Choisit les étiquettes qui tiennent sans se recouvrir, les plus utiles d'abord */
  labels(camera: THREE.Camera, now: number, heightRad: number) {
    const v = this.live, m = this.model; if (!v || !m) return; this.choosePhotos(camera, now);
    const eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld), w = new THREE.Vector3(), s = this.root.scale.x;
    const size = (sp: LabelSprite) => { const h = (this.root.localToWorld(w.copy(sp.sprite.position)).distanceTo(eye) * heightRad) / s; sp.sprite.scale.set(h * sp.aspect, h, 1); };
    this.fixed.forEach(size);
    const face = (o: THREE.Mesh, h: Hit | null) => {
      const p = h && this.pointOf(h); o.visible = !!p; if (!p) return;
      const r = h!.kind === 'group' ? this.layout!.groups[h!.i].r / 1.35 : h!.kind === 'node' ? this.reach(h!.i) / (this.layout!.of[h!.i] >= 0 ? 1.35 : 1) : h!.kind === 'occ' ? v.occR[h!.i] : 0.018; o.visible = r > 0;
      o.position.copy(p); o.scale.setScalar(r); o.quaternion.copy(this.root.quaternion).invert().multiply(camera.getWorldQuaternion(new THREE.Quaternion()));
    };
    face(this.halo, this.selected); face(this.ring, sameHit(this.hovered, this.selected) ? null : this.hovered);
    if (now >= this.labelClock) {
      this.labelClock = now + 180;
      const P = (camera as THREE.PerspectiveCamera).projectionMatrix, tan = 1 / P.elements[5], aspect = P.elements[5] / P.elements[0], boxes: number[][] = [];
      type C = { h: Hit; text: string; strong: boolean; p: THREE.Vector3; r: number; rank: number };
      const list: C[] = [];
      const push = (h: Hit, text: string, rank: number, r: number, strong = false) => { const p = this.pointOf(h); if (p && text) list.push({ h, text: clip(text, strong ? 60 : 30), strong, p, r, rank }); };
      const sel = this.names ? this.selected : null, hov = this.names ? this.hovered : null, selNodes = new Set(this.selectedNodes());
      const occText = (i: number) => m.occs[i].label;
      if (hov?.kind === 'occ') push(hov, `${m.nodes[m.occs[hov.i].node].label} · ${occText(hov.i)}`, 0, v.occR[hov.i], true);
      if (hov?.kind === 'group') { const g = this.layout!.groups[hov.i]; if (g) push(hov, `${g.ids.slice(0, 3).map((i) => m.nodes[i].label).join(', ')}${g.ids.length > 3 ? ` et ${g.ids.length - 3} autres` : ''}`, 0, g.r, true); }
      // L'élément choisi peut être dans un groupe : on dit lequel
      if (sel?.kind === 'node' && this.layout!.of[sel.i] >= 0) { const g = this.layout!.of[sel.i]; if (hov?.kind !== 'group' || hov.i !== g) push({ kind: 'group', i: g }, `${m.nodes[sel.i].label}, dans ce groupe`, 1, this.layout!.groups[g].r, true); }
      if (hov?.kind === 'link') push(hov, m.links[hov.i].label || 'lien', 0, 0.01, true);
      if (sel?.kind === 'occ') push(sel, occText(sel.i), 1, v.occR[sel.i], true);
      if (sel) for (const l of m.links) if (sel.kind === 'link' ? sel.i === l.i : selNodes.has(l.a) || selNodes.has(l.b)) if (list.length < 40) push({ kind: 'link', i: l.i }, l.label, 4, 0.004);
      // Un gros dossier : les plus liés parmi ce qui est à l'écran, en plus de la sélection et de ses voisins
      const see = this.dots && this.onScreen(camera, v), few = see ? this.candidates(see, selNodes, hov) : null;
      if (this.names) for (const n of few ? few.map((i) => m.nodes[i]) : m.nodes) {
        if (v.nodeR[n.i] <= 0 || this.vis[n.i] === 0) continue;
        const h: Hit = { kind: 'node', i: n.i }, hot = sameHit(h, hov), on = selNodes.has(n.i);
        if (!hot && (!this.lit(n.i) || (this.quiet && !on && !this.neighbours.has(n.i)))) continue;
        push(h, n.label, hot ? 0 : on ? (sel?.kind === 'occ' ? 2 : 1) : this.neighbours.has(n.i) ? 2 : (this.glows(n.i) ? 3 : 5) - n.degree / 1e4, this.reach(n.i), hot || on);
      }
      // À importance égale, un nom déjà affiché passe avant un nouveau venu
      for (const c of list) if (c.rank > 1 && this.sides.has(c.h.kind + c.h.i)) c.rank -= 0.4;
      list.sort((a, b) => a.rank - b.rank);
      const measure = document.createElement('canvas').getContext('2d')!; measure.font = '14px sans-serif';
      // Place occupée à l'écran par les objets, rangée par cases pour aller vite
      const CELL = 0.1, cells = new Map<number, number[][]>(), key = (x: number, y: number) => Math.floor(x / CELL) * 1000 + Math.floor(y / CELL);
      for (let i = 0; i < v.nodeR.length; i++) {
        if (v.nodeR[i] <= 0 || (see && (!see(i) || (v.nodeR[i] * s) / this.eyeAt < 0.004)) || !this.lit(i)) continue;
        const q = this.root.localToWorld(w.fromArray(v.node, i * 3)), dist = q.distanceTo(eye), sc = q.project(camera); if (sc.z > 1 || Math.abs(sc.x) > 1.1 || Math.abs(sc.y) > 1.1) continue;
        const ry = (this.reach(i) * s) / dist / tan, rx = ry / aspect, disc = [sc.x - rx, sc.y - ry, sc.x + rx, sc.y + ry, i];
        for (let x = disc[0]; x < disc[2] + CELL; x += CELL) for (let y = disc[1]; y < disc[3] + CELL; y += CELL) { const k = key(Math.min(x, disc[2]), Math.min(y, disc[3])), l = cells.get(k); if (l) l.push(disc); else cells.set(k, [disc]); }
      }
      this.layout!.groups.forEach((g, i) => {
        const q = this.root.localToWorld(w.set(...g.p)), dist = q.distanceTo(eye), sc = q.project(camera); if (sc.z > 1 || Math.abs(sc.x) > 1.1 || Math.abs(sc.y) > 1.1) return;
        const ry = (g.r * s) / dist / tan, rx = ry / aspect, disc = [sc.x - rx, sc.y - ry, sc.x + rx, sc.y + ry, -2 - i];
        for (let x = disc[0]; x < disc[2] + CELL; x += CELL) for (let y = disc[1]; y < disc[3] + CELL; y += CELL) { const k = key(Math.min(x, disc[2]), Math.min(y, disc[3])), l = cells.get(k); if (l) l.push(disc); else cells.set(k, [disc]); }
      });
      const hits = (a: number[], b: number[]) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
      const covered = (box: number[], own: number) => {
        const found = new Set<number>();
        for (let x = box[0]; x < box[2] + CELL; x += CELL) for (let y = box[1]; y < box[3] + CELL; y += CELL) for (const d of cells.get(key(Math.min(x, box[2]), Math.min(y, box[3]))) ?? []) if (d[4] !== own && hits(box, d)) found.add(d[4]);
        return found.size;
      };
      for (const f of this.fixed) {
        const sc = this.root.localToWorld(w.copy(f.sprite.position)).project(camera), hh = heightRad / tan, ww = (hh * f.aspect) / aspect; if (sc.z < 1) boxes.push([sc.x - ww / 2, sc.y - hh / 2, sc.x + ww / 2, sc.y + hh / 2]);
      }
      let used = 0, tried = 0; for (const o of this.pool) o.on = false; const held = new Map(this.pool.filter((o) => o.hit).map((o) => [o.id, o])); const kept = new Map<string, number>();
      for (const c of list) {
        if (used >= MAX_LABELS || tried++ > 1500) break;
        const q = this.root.localToWorld(w.copy(c.p)), dist = q.distanceTo(eye), sc = q.project(camera);
        if (sc.z > 1 || sc.z < -1 || Math.abs(sc.x) > 1.05 || Math.abs(sc.y) > 1.05) continue;
        const hh = heightRad / tan, ww = (hh * ((measure.measureText(c.text).width / 14) * 36 + 28)) / 52 / aspect, ry = (c.r * 1.15 * s) / dist / tan;
        const own = c.h.kind === 'node' ? c.h.i : c.h.kind === 'occ' ? m.occs[c.h.i].node : c.h.kind === 'group' ? -2 - c.h.i : -1, id = `${c.h.kind}${c.h.i}`, last = this.sides.get(id) ?? 0;
        // Dessous, sinon dessus, à droite, à gauche. On garde le côté précédent tant qu'il convient
        let side = -1, least = Infinity, box: number[] = [];
        for (const k of [last, 0, 1, 2, 3]) {
          // Un nom en place tolère un léger contact, ce qui évite les allers-retours
          const [dx, dy] = SIDES[k], sit = this.sides.get(id) === k ? 0.7 : 1, x = sc.x + dx * (ry / aspect + ww / 2 + (hh * 0.15) / aspect), y = sc.y + dy * (ry + hh * 0.62), b = [x - (ww / 2) * sit, y - (hh / 2) * sit, x + (ww / 2) * sit, y + (hh / 2) * sit];
          if (boxes.some((o) => hits(b, o))) continue;
          const n = covered(b, own); if (n < least) { least = n; side = k; box = b; } if (!n) break;
        }
        // Plutôt pas de nom qu'un objet caché : il revient au survol ou en zoomant
        if (side < 0 || (least > 0 && c.rank > 2)) { if (c.rank > 1) continue; if (side < 0) { side = 0; box = [sc.x - ww / 2, sc.y - ry - hh * 1.12, sc.x + ww / 2, sc.y - ry - hh * 0.12]; } }
        boxes.push(box); kept.set(id, side); used++;
        let slot = held.get(id);
        if (!slot) {
          // Une place libre, sinon celle du nom le plus effacé
          for (const o of this.pool) if (!o.on && (!slot || o.a < slot.a)) slot = o;
          if (!slot) continue; held.delete(slot.id); [slot.x, slot.y] = SIDES[side]; slot.a = slot.vx = slot.vy = 0; slot.id = id; held.set(id, slot);
        }
        slot.hit = c.h; slot.on = true; slot.s.set(c.text, this.theme, c.strong); slot.s.sprite.userData.r = c.r * 1.15; slot.s.sprite.renderOrder = c.strong ? 12 : 11;
      }
      this.sides = kept;
    }
    const back = this.root.quaternion.clone().invert().multiply(camera.getWorldQuaternion(new THREE.Quaternion())), up = new THREE.Vector3(0, 1, 0).applyQuaternion(back), right = new THREE.Vector3(1, 0, 0).applyQuaternion(back);
    const dt = Math.min(100, Math.max(0, now - this.labelTime)); this.labelTime = now; const calm = reduced.matches, W = 13, h = Math.min(dt, 40) / 1000;
    for (const o of this.pool) if (o.hit) {
      o.a = calm ? +o.on : Math.max(0, Math.min(1, o.a + (o.on ? dt / 260 : -dt / 200)));
      const sp = o.s.sprite, at = o.a > 0 || o.on ? this.pointOf(o.hit) : null; sp.visible = !!at && o.a > 0; if (!at) { o.hit = null; continue; }
      const side = SIDES[this.sides.get(o.id) ?? -1]; if (side && calm) [o.x, o.y] = side;
      else if (side) {
        // Ressort amorti : départ et arrivée en douceur, sans rebond
        o.vx += ((side[0] - o.x) * W * W - 2 * W * o.vx) * h; o.vy += ((side[1] - o.y) * W * W - 2 * W * o.vy) * h; o.x += o.vx * h; o.y += o.vy * h;
      }
      sp.material.opacity = o.a * o.a * (3 - 2 * o.a); const gap = sp.userData.r; sp.position.copy(at); size(o.s);
      sp.position.addScaledVector(right, o.x * (gap + sp.scale.x / 2 + sp.scale.y * 0.15)).addScaledVector(up, o.y * (gap + sp.scale.y * 0.62));
    }
  }
  get volume() { return this.mode === 'graph' && !this.flat && isKind(this.depth) && this.arranged.has(this.depth); }
  get moving() { return this.anim < 1 || this.poseT < 1; }
}
