/** Le dossier tel que la scène le montre : éléments, faits datés, liens. */
import type { Archive } from './archive';
import type { Lake } from './lake';

export type Shape = 'circle' | 'square' | 'diamond' | 'rectangle' | 'hexagon';
export type Precision = 'year' | 'month' | 'day' | 'minute';
export interface Geo { lat: number; lng: number }

export interface Node {
  i: number; id: string; label: string; tags: string[]; color: string; shape: Shape;
  /** Taille sur le canevas, en pixels */
  size: number; x: number; y: number; geo: Geo | null; image: string | null;
  /** Contour d'une zone, en [lng, lat] */
  zone: [number, number][] | null;
  degree: number; occs: number[]; raw: any;
  /** Identifiant dans le Datalake : le détail se lit à la demande */
  lake?: string;
}
/** Un fait daté : événement, date de l'élément ou propriété date */
export interface Occ {
  i: number; node: number; start: number; end: number; hasEnd: boolean; label: string;
  geo: Geo | null; precision: Precision; approx: boolean; kind: 'event' | 'date' | 'property';
  /** L'événement a son propre lieu ponctuel : il déplace l'élément */
  moves: boolean;
}
export interface Lnk {
  i: number; id: string; a: number; b: number; label: string; color: string; dashed: boolean;
  dir: 'none' | 'forward' | 'backward' | 'both'; start: number | null; end: number | null; precision: Precision; raw: any;
  /** Dernier instant où le lien a cours ; null si sa période reste ouverte */
  until: number | null;
  /** Liens du Datalake réunis sous ce trait, et leurs dates triées s'il y en a plusieurs */
  lake?: { a: string; b: string; count: number }; times?: Float64Array;
}
export interface Model {
  name: string; timeZone: string; nodes: Node[]; occs: Occ[]; links: Lnk[];
  /** Liens dont une extrémité manque dans l'archive */
  lostLinks: number;
  /** Onglets du dossier. `excluded` : voisins que l'analyste a écartés de l'onglet */
  tabs: { name: string; members: Set<string>; excluded: Set<string> }[];
  assetName: Map<string, string>;
  /** Part du Datalake montrée, null s'il n'est pas ouvert */
  lake: { shown: number; total: number; links: number; allLinks: number } | null;
}

const DAY = 86_400_000;
const SIZES: Record<string, number> = { small: 40, medium: 56, large: 72 };
const SHAPES = new Set(['circle', 'square', 'diamond', 'rectangle', 'hexagon']);
const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));
const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const color = (v: unknown, d: string) => (typeof v === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v) ? v : d);

export function geoOf(g: any): Geo | null {
  const p = g?.type === 'polygon' ? g.center : g;
  const lat = Number(p?.lat), lng = Number(p?.lng);
  return p && p.lat != null && p.lng != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

export function zoneOf(g: any): [number, number][] | null {
  if (g?.type !== 'polygon' || !Array.isArray(g.coordinates)) return null;
  const p = g.coordinates.filter((c: any) => Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1]) && Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90).map((c: any) => [c[0], c[1]] as [number, number]);
  return p.length >= 3 ? p : null;
}

export function validZone(tz: unknown): string {
  try { if (typeof tz === 'string') { new Intl.DateTimeFormat('fr', { timeZone: tz }); return tz; } } catch { /* zone inconnue */ }
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** Créer un format de date coûte cher : un par fuseau suffit */
const formats = new Map<string, Intl.DateTimeFormat>();
function formatOf(key: string, make: () => Intl.DateTimeFormat) { let f = formats.get(key); if (!f) formats.set(key, (f = make())); return f; }
function wallClock(ms: number, tz: string) {
  const p: Record<string, number> = {};
  for (const x of formatOf(`w${tz}`, () => new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })).formatToParts(ms)) p[x.type] = Number(x.value);
  return p;
}
/** Une date sans heure est minuit dans la zone de l'archive */
export function parseDate(v: unknown, tz: string): number | null {
  if (v == null || v === '') return null;
  const day = typeof v === 'string' ? /^(\d{4})-(\d\d)-(\d\d)$/.exec(v) : null;
  if (day) {
    const utc = Date.UTC(+day[1], +day[2] - 1, +day[3]);
    const w = wallClock(utc, tz);
    return utc - (Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second) - utc);
  }
  const t = new Date(v as any).getTime();
  return Number.isFinite(t) ? t : null;
}
export const startOfDay = (ms: number, tz: string) => { const w = wallClock(ms, tz); return ms - (((w.hour * 60 + w.minute) * 60 + w.second) * 1000 + (((ms % 1000) + 1000) % 1000)); };
function inferPrecision(ms: number, tz: string): Precision {
  const w = wallClock(ms, tz);
  return w.hour === 0 && w.minute === 0 ? 'day' : 'minute';
}
/** Une date sans heure vaut pour toute la journée */
export const endOfDate = (ms: number, tz: string) => (inferPrecision(ms, tz) === 'day' ? ms + DAY - 1 : ms + 59_999);
const SPAN: Record<Precision, number> = { year: 365 * DAY, month: 30 * DAY, day: DAY, minute: 60_000 };

export function formatDate(ms: number, precision: Precision, tz: string): string {
  const o: Intl.DateTimeFormatOptions = { timeZone: tz, year: 'numeric' };
  if (precision !== 'year') o.month = 'short';
  if (precision === 'day' || precision === 'minute') o.day = 'numeric';
  if (precision === 'minute') { o.hour = '2-digit'; o.minute = '2-digit'; }
  return formatOf(`${precision}${tz}`, () => new Intl.DateTimeFormat('fr-FR', o)).format(ms);
}
export function formatOcc(o: Occ, tz: string): string {
  const a = formatDate(o.start, o.precision, tz);
  return (o.approx ? 'vers ' : '') + (o.hasEnd ? `${a} au ${formatDate(o.end, o.precision, tz)}` : a);
}

const PALETTE = ['#93c5fd', '#fca5a5', '#86efac', '#fdba74', '#c4b5fd', '#67e8f9', '#f9a8d4', '#fde047'], NONE = {};
/** Ligne du Datalake dont le détail n'a pas encore été lu */
export const isBare = (raw: unknown) => raw === NONE;
export function buildModel(archive: Archive, lake: Lake | null = null): Model {
  const j = archive.json ?? { elements: [], dossier: { name: lake?.name } };
  const tz = validZone(j.timeZone);
  const elements = arr(j.elements).filter((e) => e && typeof e.id === 'string');
  const byId = new Map<string, any>(elements.map((e) => [e.id, e]));
  const linkedIds = new Set(arr(j.links).flatMap((l) => [l?.fromId, l?.toId]));

  const images = new Map<string, string>();
  const assetName = new Map<string, string>();
  for (const a of arr(j.assets)) {
    if (!a?.id) continue;
    assetName.set(a.id, str(a.filename));
    if (/^image\//.test(str(a.mimeType)) && archive.has(str(a.archivePath))) images.set(a.id, a.archivePath);
  }

  const nodes: Node[] = [], occs: Occ[] = [], index = new Map<string, number>();
  for (const e of elements) {
    // Un cadre ou une note n'est pas une entité, sauf si un lien s'y accroche
    if ((e.isGroup || e.isAnnotation) && !linkedIds.has(e.id)) continue;
    const v = e.visual ?? {};
    const size = typeof v.size === 'number' ? v.size : SIZES[v.size] ?? 56;
    // Les enfants d'un groupe ont une position relative à leur parent
    let x = Number(e.position?.x) || 0, y = Number(e.position?.y) || 0;
    const seen = new Set([e.id]);
    for (let p = byId.get(e.parentGroupId); p && !seen.has(p.id); p = byId.get(p.parentGroupId)) {
      seen.add(p.id); x += Number(p.position?.x) || 0; y += Number(p.position?.y) || 0;
    }
    const imageId = v.hideMedia ? null : [v.image, ...arr(e.assetIds)].find((id) => id && images.has(id));
    const n: Node = {
      i: nodes.length, id: e.id, label: str(e.label) || 'Sans nom', tags: arr(e.tags).map(str),
      color: color(v.color, '#9ca3af'), shape: SHAPES.has(v.shape) ? v.shape : 'circle', size,
      x: x + (Number(v.customWidth) || size) / 2, y: y + (Number(v.customHeight) || size) / 2,
      geo: geoOf(e.geo), zone: zoneOf(e.geo) ?? arr(e.events).map((v) => zoneOf(v?.geo)).filter(Boolean).pop() ?? null, image: imageId ? images.get(imageId)! : null, degree: 0, occs: [], raw: e,
    };
    index.set(e.id, n.i); nodes.push(n);

    const add = (start: number | null, end: number | null, o: any, label: string, kind: Occ['kind'], geo: Geo | null) => {
      if (start === null) return;
      const precision: Precision = o?.precision in SPAN ? o.precision : inferPrecision(start, tz);
      const hasEnd = end !== null && end > start;
      n.occs.push(occs.length);
      occs.push({ i: occs.length, node: n.i, start, end: hasEnd ? end! : start + SPAN[precision], hasEnd, label, geo, precision, approx: !!o?.approximate, kind, moves: kind === 'event' && !!o?.geo && o.geo.type !== 'polygon' && !!geo });
    };
    for (const ev of arr(e.events)) add(parseDate(ev?.date, tz), parseDate(ev?.dateEnd, tz), ev, str(ev?.label) || 'Événement', 'event', geoOf(ev?.geo) ?? n.geo);
    if (e.dateRange?.start) add(parseDate(e.dateRange.start, tz), parseDate(e.dateRange.end, tz), e.dateRange, 'Période', 'date', n.geo);
    // `date` est le jour où l'information a été recueillie, pas celui d'un fait : ZeroNeurone l'écarte aussi du temps
    // Une propriété date (naissance, achat) ne dit pas où : elle n'a pas de lieu
    for (const p of arr(e.properties)) if (p?.type === 'date' || p?.type === 'datetime') add(parseDate(p.value, tz), null, p, str(p.key), 'property', null);
    n.occs.sort((a, b) => occs[a].start - occs[b].start);
  }

  const links: Lnk[] = []; let lostLinks = 0;
  for (const l of arr(j.links)) {
    const a = index.get(l?.fromId), b = index.get(l?.toId);
    if (a === undefined || b === undefined) { lostLinks++; continue; }
    const start = parseDate(l.dateRange?.start ?? l.date, tz);
    links.push({
      i: links.length, id: str(l.id), a, b, label: str(l.label), color: color(l.visual?.color, '#9ca3af'),
      dashed: l.visual?.style === 'dashed' || l.visual?.style === 'dotted',
      dir: ['none', 'forward', 'backward', 'both'].includes(l.direction) ? l.direction : l.directed ? 'forward' : 'none',
      start, end: parseDate(l.dateRange?.end, tz),
      precision: l.dateRange?.precision in SPAN ? l.dateRange.precision : start === null ? 'day' : inferPrecision(start, tz), raw: l,
      until: start === null ? null : l.dateRange?.start ? (l.dateRange.end ? endOfDate(parseDate(l.dateRange.end, tz) ?? start, tz) : null) : endOfDate(start, tz),
    });
    nodes[a].degree++; nodes[b].degree++;
  }
  if (lake) {
    // Un élément copié du Datalake dans le graphe garde son identifiant d'origine : il n'apparaît qu'une fois
    const at = new Map<string, number>(); for (const n of nodes) { const own = arr(n.raw.properties), id = own.find((p) => p?.key === 'DataLake')?.value; if (typeof id === 'string' && !own.some((p) => p?.key === 'DataLakeRef')) { at.set(id, n.i); n.lake = id; } }
    const tally = new Map<string, number>(); for (const n of lake.nodes) tally.set(n.kind, (tally.get(n.kind) ?? 0) + 1);
    const tint = new Map([...tally].sort((a, b) => b[1] - a[1]).map(([k], i) => [k, k ? color(arr(j.tagSets).find((t) => t?.name === k)?.defaultVisual?.color, PALETTE[i % PALETTE.length]) : '#9ca3af'])), days = new Map<number, number>();
    // Un jour seul est noté à minuit UTC : on le ramène à minuit dans le fuseau du dossier
    const local = (t: number, day: boolean) => { if (!day) return t; let v = days.get(t); if (v === undefined) days.set(t, (v = parseDate(new Date(t).toISOString().slice(0, 10), tz) ?? t)); return v; };
    for (const e of lake.nodes) {
      if (at.has(e.id)) continue; const n: Node = { i: nodes.length, id: e.id, label: e.label, tags: e.kind ? [e.kind] : [], color: tint.get(e.kind)!, shape: 'circle', size: 40, x: e.x, y: e.y, geo: e.geo, zone: null, image: null, degree: 0, occs: [], raw: NONE, lake: e.id };
      at.set(e.id, n.i); nodes.push(n); if (e.t === null) continue;
      const start = local(e.t, e.day), precision: Precision = e.day ? 'day' : 'minute'; n.occs.push(occs.length); occs.push({ i: occs.length, node: n.i, start, end: start + SPAN[precision], hasEnd: false, label: 'Date', geo: e.geo, precision, approx: false, kind: 'date', moves: false });
    }
    for (const l of lake.links) {
      const a = at.get(l.a), b = at.get(l.b); if (a === undefined || b === undefined || a === b) continue; const times = l.times && (l.day ? l.times.map((t) => local(t, true)) : l.times), last = times?.[times.length - 1] ?? null, span = SPAN[l.day ? 'day' : 'minute'] - 1;
      links.push({ i: links.length, id: `${l.a} ${l.b}`, a, b, label: l.label, color: '#9ca3af', dashed: false, dir: 'forward', start: times?.[0] ?? null, end: times && times.length > 1 ? last : null, precision: l.day ? 'day' : 'minute', raw: NONE, until: last === null ? null : last + span, lake: { a: l.a, b: l.b, count: l.count }, ...(times && times.length > 1 ? { times } : {}) });
      nodes[a].degree++; nodes[b].degree++;
    }
  }
  return {
    lake: lake && { shown: lake.nodes.length, total: lake.total.nodes, links: lake.links.reduce((s, l) => s + l.count, 0), allLinks: lake.total.links },
    name: str(j.dossier?.name ?? j.investigation?.name) || 'Dossier', timeZone: tz, nodes, occs, links, lostLinks, assetName,
    tabs: arr(j.tabs).filter((t) => t && typeof t === 'object').sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0)).map((t, i) => ({ name: str(t.name) || `Onglet ${i + 1}`, members: new Set<string>(arr(t.memberElementIds)), excluded: new Set<string>(arr(t.excludedElementIds)) })),
  };
}

/** Ce que montre un onglet, comme dans ZeroNeurone : ses membres (2), leurs voisins directs en retrait (1), rien d'autre (0) */
export const MEMBER = 2, NEAR = 1, AWAY = 0;
export function scopeOf(m: Model, open: number[]): Uint8Array | null {
  const tabs = open.map((i) => m.tabs[i]).filter(Boolean); if (!tabs.length) return null;
  const s = new Uint8Array(m.nodes.length); for (const n of m.nodes) if (tabs.some((t) => t.members.has(n.id))) s[n.i] = MEMBER;
  for (const l of m.links) for (const [a, b] of [[l.a, l.b], [l.b, l.a]]) if (s[a] === MEMBER && s[b] === AWAY && !tabs.some((t) => t.excluded.has(m.nodes[b].id))) s[b] = NEAR;
  return s;
}

export function distanceKm(a: Geo, b: Geo): number {
  const r = Math.PI / 180, s = Math.sin(((b.lat - a.lat) * r) / 2), t = Math.sin(((b.lng - a.lng) * r) / 2);
  return 12742 * Math.asin(Math.min(1, Math.sqrt(s * s + Math.cos(a.lat * r) * Math.cos(b.lat * r) * t * t)));
}

export const MEET_KM = 0.5, MEET_MS = 3_600_000;
/** Deux éléments à moins de 500 m et d'une heure. Les dates trop vagues (mois, année) sont écartées. */
export function findMeetings(m: Model): [number, number][] {
  const list = m.occs.filter((o) => o.geo && m.nodes[o.node].raw !== NONE && (o.precision === 'minute' || o.precision === 'day')).sort((a, b) => a.start - b.start);
  // Rangés par carreaux d'un kilomètre environ : on ne compare qu'aux voisins
  const out: [number, number][] = [], cells = new Map<string, Occ[]>(), S = 0.01, cell = (g: Geo) => [Math.floor(g.lat / S), Math.floor(g.lng / (S / Math.max(0.05, Math.cos((Math.round(g.lat) * Math.PI) / 180))))];
  for (const o of list) {
    const [y, x] = cell(o.geo!);
    for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) {
      const key = `${y + u}:${x + v}`, l = cells.get(key)?.filter((p) => p.end + MEET_MS >= o.start); if (!l) continue; cells.set(key, l);
      for (const p of l) { if (p.node !== o.node && distanceKm(p.geo!, o.geo!) <= MEET_KM) out.push([p.i, o.i]); if (out.length >= 2000) return out; }
    }
    const key = `${y}:${x}`, l = cells.get(key); if (l) l.push(o); else cells.set(key, [o]);
  }
  return out;
}
