import './style.css';
import * as THREE from 'three';
import { BadArchive, PasswordNeeded, openArchive, type Archive } from './archive';
import { LIMIT, lakeSize, readLake, type Lake } from './lake';
import { MEMBER, NEAR, buildModel, findMeetings, isBare, formatDate, formatOcc, scopeOf, type Model } from './model';
import { DARK, LIGHT } from './labels';
import { View, sameHit, type Hit, type Pics } from './view';
import type { Depth, Mode } from './layout';
import { Frame, Lone, Manipulator, ZONE, posture } from './gestures';
import { Guide, drawCamera, drawScene } from './handview';
import type { Hands } from './hands';
import { SimpleStereo, VrUi } from './vr';
import { Link, Scanner, drawQr } from './link';
import { CREDIT } from './buildings';
import { RELIEF_CREDIT } from './terrain';
import { exampleZip } from './exemple';
import { ACTIVE, FULL, binOf, slice, stepsOf, timeAt, type Kind, type When } from './when';
import { icon, type Icon } from './icons';
import { PadEdges, glide, packPad, readPad, unpackPad, type Pad } from './pad';

type Tab = Mode | 'list';
const MODES: { id: Tab; label: string; icon: Icon }[] = [
  { id: 'graph', label: 'Graphe', icon: 'network' }, { id: 'map', label: 'Carte', icon: 'map' }, { id: 'time', label: 'Timeline', icon: 'chart-gantt' }, { id: 'cube', label: 'Carte + temps', icon: 'box' }, { id: 'list', label: 'Matrice', icon: 'table-2' },
];
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
// Le numéro vient de package.json ; la version affichée tait un dernier zéro
declare const __VERSION__: string; $('version').textContent = `v${__VERSION__.replace(/\.0$/, '')}`;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e;
}
/** Commande en icône. Le nom reste lisible par un lecteur d'écran, dans l'infobulle, et sous l'icône sur téléphone */
function dress<T extends HTMLElement>(b: T, name: Icon | '2D', label: string, tip = label): T {
  b.replaceChildren(name === '2D' ? el('b', { className: 'glyph', textContent: '2D' }) : icon(name), el('span', { className: 'lb', textContent: label })); b.setAttribute('aria-label', label); b.dataset.tip = tip; return b;
}
const DRESS: [string, Icon | '2D', string, string?][] = [
  ['find', 'search', 'Rechercher et filtrer'], ['more', 'settings-2', 'Réglages'], ['flat', '2D', 'Vue 2D', 'Vue 2D (D)'], ['hands', 'hand', 'Mains', 'Mains devant la webcam'], ['vr', 'rectangle-goggles', 'VR'], ['link', 'monitor-smartphone', 'Lier', 'Lier un téléphone et un PC'], ['open', 'folder-open', 'Ouvrir', 'Ouvrir une archive'],
  ['tprev', 'chevron-left', 'Date précédente', 'Date précédente (,)'], ['tnext', 'chevron-right', 'Date suivante', 'Date suivante (.)'], ['tundated', 'calendar-off', 'Sans date', "Montrer aussi ce qui n'a pas de date"], ['help', 'circle-question-mark', 'Guide', 'Afficher ou masquer le guide'],
  ['pick', 'folder-open', 'Ouvrir une archive'], ['sample', 'play', 'Voir un exemple'], ['link0', 'monitor-smartphone', 'Lier un téléphone et un PC'], ['vrxr', 'rectangle-goggles', 'Entrer en VR'], ['vrsimple', 'smartphone', 'Vue double simple'], ['vrcancel', 'x', 'Fermer'], ['linkcancel', 'x', 'Fermer'],
  ['aspc', 'monitor', 'Je suis sur le PC'], ['asphone', 'smartphone', 'Je suis sur le téléphone'], ['linkcut', 'unlink', 'Couper la liaison'], ['swap', 'monitor', 'Utiliser cet appareil comme écran'], ['copycode', 'copy', 'Copier'],
];
for (const [id, name, label, tip] of DRESS) dress($(id), name, label, tip);
for (const e of document.querySelectorAll<HTMLElement>('[data-icon]')) e.prepend(icon(e.dataset.icon as Icon, e.tagName === 'A' ? 14 : 16));

const canvas = $<HTMLCanvasElement>('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const camera = new THREE.PerspectiveCamera(50, 1, 0.02, 200), dolly = new THREE.Group();
renderer.toneMapping = THREE.NeutralToneMapping;
const view = new View(); view.light(renderer); dolly.add(camera); view.scene.add(dolly);

let model: Model | null = null, archive: Archive | null = null, tab: Tab = 'graph', meetings: [number, number][] = [];
let pending: Blob | null = null, toastTimer = 0, imageUrl = '';

function toast(text: string) { const t = $('toast'); t.textContent = text; t.hidden = false; clearTimeout(toastTimer); toastTimer = window.setTimeout(() => (t.hidden = true), 5000); }
// ─── Mode discret ────────────────────────────────────────────
/** Pour montrer l'écran sans montrer le dossier. Les noms deviennent des numéros, partout où un texte du dossier s'affiche */
const HIDE = 'Mode discret : le contenu du dossier est masqué.';
let veil: { on: boolean; names: boolean; pics: Pics } = { on: false, names: false, pics: 'blur' };
try { const v = JSON.parse(localStorage.getItem('zn3d-discret') ?? 'null'); if (v && ['sharp', 'blur', 'none'].includes(v.pics)) veil = { on: !!v.on, names: !!v.names, pics: v.pics }; } catch { /* stockage refusé : réglages de départ */ }
const nameOf = (i: number) => (view.names ? model!.nodes[i].label : `Élément ${i + 1}`);
function drawName() { $('name').textContent = $('name').title = !model ? '' : view.names ? model.name : 'Dossier'; }
function applyVeil() {
  view.setDiscreet(!veil.on || veil.names, veil.on ? veil.pics : 'sharp'); dress($('discreet'), veil.on ? 'eye-off' : 'eye', 'Discret', 'Mode discret : masquer noms et images (M)').setAttribute('aria-pressed', String(veil.on)); $('filter').hidden = !view.names;
  try { localStorage.setItem('zn3d-discret', JSON.stringify(veil)); } catch { /* idem */ }
  if (!model) return; drawName(); drawTabs(); drawOptions(); if (tab === 'list') drawList(); if (view.selected || $('detail').hidden) drawDetail(); else showMeetings(); vrUi?.refresh();
}
// ─── Téléphone ───────────────────────────────────────────────
/** Petit écran : barre des vues en bas, réglages dans un volet, fiche en tiroir. `tall` : tenu en hauteur */
const small = matchMedia('(max-width: 700px), (pointer: coarse) and (max-height: 500px)'), fingers = matchMedia('(pointer: coarse)').matches;
let phone = false, tall = false, card = 0; const HEAD = [...$('top').children], CARD_LOW = 104;
function arrange() {
  const was = phone; phone = small.matches; tall = phone && innerHeight > innerWidth;
  document.body.classList.toggle('phone', phone); document.body.classList.toggle('tall', tall); if (was === phone) return;
  if (phone) $('acts').append(...['vr', 'flat', 'discreet', 'theme', 'open'].map($)); else { $('top').append(...HEAD); openSheet(false); document.body.classList.remove('finding'); }
  drawOptions(); drawStatus();
}
function openSheet(on: boolean) { document.body.classList.toggle('sheeted', on && phone); $('more').setAttribute('aria-expanded', String(on && phone)); }
$('more').onclick = () => openSheet(!document.body.classList.contains('sheeted'));
$('acts').addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('#vr, #open')) openSheet(false); });
$('find').onclick = () => { const on = document.body.classList.toggle('finding'); openSheet(false); if (on) $('search').focus(); };
const cardMax = () => innerHeight - $('top').offsetHeight - $('modes').offsetHeight - 8, cardMid = () => Math.round(innerHeight * 0.42);
/** Hauteur du tiroir de la fiche, en pixels */
function setCard(h: number, glide = false) {
  card = Math.max(0, Math.min(cardMax(), h)); $('detail').classList.toggle('gliding', glide); document.documentElement.style.setProperty('--card', `${card}px`); offset();
}
{
  let from: { y: number; h: number; t: number; moved: boolean } | null = null; const box = $('detail');
  box.addEventListener('pointerdown', (e) => { const t = e.target as HTMLElement; if (tall && (t.closest('.grip') || (t.tagName === 'H2' && box.scrollTop <= 0))) { from = { y: e.clientY, h: card, t: e.timeStamp, moved: false }; t.setPointerCapture(e.pointerId); } });
  box.addEventListener('pointermove', (e) => { if (!from) return; const d = from.y - e.clientY; if (!from.moved && Math.abs(d) < 6) return; from.moved = true; setCard(from.h + d); });
  box.addEventListener('pointerup', (e) => {
    if (!from) return; const f = from, v = (f.y - e.clientY) / Math.max(1, e.timeStamp - f.t); from = null; const stops = [CARD_LOW, cardMid(), cardMax()];
    if (!f.moved) { setCard(card > cardMid() + 4 ? cardMid() : card < cardMid() - 4 ? cardMid() : cardMax(), true); return; }
    if (card < CARD_LOW * 0.6 || (v < -0.5 && f.h <= CARD_LOW + 4)) { select(null); return; }
    // Un geste vif va au cran suivant, un geste lent au cran le plus proche
    const next = v > 0.5 ? stops.find((s) => s > f.h + 4) : v < -0.5 ? [...stops].reverse().find((s) => s < f.h - 4) : undefined;
    setCard(next ?? stops.reduce((a, b) => (Math.abs(b - card) < Math.abs(a - card) ? b : a)), true);
  });
  box.addEventListener('pointercancel', () => { from = null; });
}
const cardHead = () => [el('button', { className: 'grip', ariaLabel: 'Agrandir ou réduire la fiche' }), dress(el('button', { className: 'x', onclick: () => select(null) }), 'x', 'Fermer')];
function showCard(on: boolean) { const was = !$('detail').hidden; $('detail').hidden = !on; document.body.classList.toggle('detail-open', on); if (on && !was) setCard(cardMid()); else offset(); }
function resize() {
  arrange();
  if (renderer.xr.isPresenting) return;
  renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.fov = 50;
  // En portrait, on élargit le champ pour garder la scène entière
  if (camera.aspect < 1.3) camera.fov = Math.min(102, (2 * Math.atan((Math.tan(Math.PI * 25 / 180) * 1.3) / camera.aspect) * 180) / Math.PI);
  document.documentElement.style.setProperty('--top', `${$('top').offsetHeight || 49}px`); document.documentElement.style.setProperty('--bar', `${tall ? $('modes').offsetHeight : 0}px`);
  if (tall && !$('detail').hidden) setCard(card || cardMid()); else offset();
}
/** Les panneaux couvrent une part de l'écran : la scène se recentre dans ce qui reste */
function offset() {
  if (stereo || renderer.xr.isPresenting) { camera.clearViewOffset(); return; }
  const open = !$('detail').hidden, bar = tall ? $('modes').offsetHeight : 0, low = bar + (tall && open ? card : 0), high = open && tall && card > CARD_LOW + 40;
  document.documentElement.style.setProperty('--low', `${low}px`); document.body.classList.toggle('card-high', high);
  const r = open && !tall ? $('detail').offsetWidth : 0, l = !$('list').hidden && !phone ? $('list').offsetWidth : 0, b = bar + (tall && open ? Math.min(card, innerHeight * 0.45) : 0) + ($('timebar').hidden || high ? 0 : phone ? $('timebar').offsetHeight + 8 : 70);
  camera.setViewOffset(innerWidth, innerHeight, (r - l) / 2, (b - ($('top').offsetHeight || 0)) / 2, innerWidth, innerHeight); camera.updateProjectionMatrix();
}

// ─── Ouverture ───────────────────────────────────────────────
let source: { file: Blob; password?: string } | null = null, opening = 0;
/** Datalake : `size` éléments annoncés par l'archive, ouvert ou non, avec la limite de cet appareil ou celle d'un téléphone */
let lakeSizeNow = 0, lakeOn: '' | keyof typeof LIMIT = '', lake: Lake | null = null;
const capNow = (): keyof typeof LIMIT => (phone || link?.open ? 'phone' : 'pc');
function loading(text: string) { $('load').textContent = text; $('load').hidden = !text; }
async function open(src: Blob | ArrayBuffer, password?: string, fromLink = false, lakeToo = false) {
  const err = $('error'), turn = ++opening; err.textContent = ''; const blob = src instanceof Blob ? src : new Blob([src]);
  try {
    if (blob.size > 5e6) loading('Ouverture du dossier');
    const next = await openArchive(blob, password), size = await lakeSize(next); if (turn !== opening) return;
    // Un Datalake seul s'ouvre tout de suite ; à côté d'un graphe, il attend qu'on le demande
    const alone = size > 0 && !buildModel(next).nodes.length; let l: Lake | null = null, cap: typeof lakeOn = '';
    if (fromLink ? lakeToo : alone) { cap = capNow(); l = await readLake(next, LIMIT[cap], loading, () => turn !== opening); if (turn !== opening) return; }
    const m = buildModel(next, l); if (!m.nodes.length && !alone) throw new BadArchive('Ce dossier ne contient aucun élément.');
    archive = next; pending = null; lakeSizeNow = size; lakeOn = cap; lake = l; source = { file: blob, password };
    $('start').hidden = $('pass').hidden = true; for (const id of ['top', 'options', 'status']) $(id).hidden = false;
    $<HTMLInputElement>('search').value = ''; show(m); if (!fromLink) sendArchive();
    if (m.lostLinks) toast(`${m.lostLinks} lien(s) ignoré(s) : une extrémité manque dans l'archive.`);
  } catch (e) {
    if (turn !== opening) return; $('start').hidden = false; $('pass').hidden = !(e instanceof PasswordNeeded);
    if (e instanceof PasswordNeeded) { pending = blob; if (password) err.textContent = e.message; $('pw').focus(); }
    else { err.textContent = e instanceof BadArchive ? e.message : `Ouverture impossible : ${(e as Error).message}`; if (!(e instanceof BadArchive)) console.error(e); }
  } finally { if (turn === opening) loading(''); }
}
/** Met un dossier en scène */
function show(m: Model) {
  shared.clear(); model = m; meetings = findMeetings(m); drawName(); stopPlay(); steps = stepsOf(m, true); when = { ...when, on: false, a: 0, b: steps.length - 1 }; openTabs = [];
  view.load(m, archive!); steps = stepsOf(m, view.props); when.b = steps.length - 1; fillFilter(); drawTabs(); setTab('graph', false); select(null); resize();
}
/** Ouvre ou ferme le Datalake du dossier. `cap` vide : fermé */
async function setLake(cap: typeof lakeOn): Promise<void> {
  if (!archive || cap === lakeOn) return; const turn = ++opening;
  try {
    const next = cap ? await readLake(archive, LIMIT[cap], loading, () => turn !== opening) : null; if (turn !== opening) return; if (cap && !next) throw new BadArchive('Datalake illisible.');
    const t = tab; lake = next; lakeOn = cap; show(buildModel(archive, next)); applyFilter(); if (t !== tab) setTab(t, false);
  } catch (e) { if (turn === opening) toast(`Datalake : ${(e as Error).message}`); console.error(e); } finally { if (turn === opening) loading(''); }
}
/** Le détail d'une ligne du Datalake se lit dans l'archive quand on ouvre sa fiche */
const reading = new Set<string>();
function readRow(h: Hit) {
  const m = model!, from = lake; if (!from || h.kind === 'group') return; const o = h.kind === 'link' ? m.links[h.i] : m.nodes[view.selectedNodes(h)[0]], key = `${h.kind === 'link' ? 'l' : 'n'}${o.i}`; if (!isBare(o.raw) || !o.lake || reading.has(key)) return; reading.add(key);
  const fields = (d: any) => Object.entries(d?.properties ?? {}).filter(([, v]) => v !== null && v !== '').map(([k, v]) => ({ key: k, value: v }));
  const got = typeof o.lake === 'string' ? from.row(o.lake).then((d) => ({ properties: fields(d), notes: d?.notes, source: d?.source }))
    : from.linkRows(o.lake.a, o.lake.b).then((l) => (l.length === 1 ? { properties: fields(l[0]), notes: l[0].notes, source: l[0].source } : { rows: l.map((d) => ({ at: typeof d.at === 'number' ? d.at : typeof d.t === 'number' ? d.t : null, day: d.atDay === true, type: d.type, text: fields(d).map((p) => `${p.key} : ${valueOf(p)}`).join(', ') })) }));
  got.then((raw) => { o.raw = raw; }, () => { o.raw = { notes: 'Détail illisible dans l’archive.' }; }).finally(() => { reading.delete(key); if (model === m && sameHit(view.selected, h)) { drawDetail(); vrUi?.refresh(); } });
}
const file = $<HTMLInputElement>('file');
$('pick').onclick = $('open').onclick = () => file.click();
$('sample').onclick = () => open(exampleZip());
file.onchange = () => { const f = file.files?.[0]; file.value = ''; if (f) open(f); };
$('pass').onsubmit = (e) => { e.preventDefault(); const pw = $<HTMLInputElement>('pw'); if (pending && pw.value) open(pending, pw.value); pw.value = ''; };
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer?.files[0]; if (f) open(f); });

// ─── Modes et réglages ───────────────────────────────────────
for (const [i, m] of MODES.entries()) $('modes').append(dress(el('button', { onclick: () => setTab(m.id) }), m.icon, m.label, `${m.label} (${i + 1})`));
function setFlat(b: boolean) { if (!model) return; if (b && tab === 'cube') setTab('map', false); view.setFlat(b); $('flat').setAttribute('aria-pressed', String(b)); drawOptions(); drawStatus(); }
$('discreet').onclick = () => { veil.on = !veil.on; applyVeil(); };
$('flat').onclick = () => { if (!led()) setFlat(!view.flat); };
function setTab(t: Tab, animate = true) {
  if (!model) return; openSheet(false);
  // Le temps en hauteur n'a pas de sens vu de dessus
  if (t === 'cube' && view.flat) setFlat(false);
  tab = t; [...$('modes').children].forEach((b, i) => b.setAttribute('aria-pressed', String(MODES[i].id === t)));
  $('list').hidden = t !== 'list'; if (t === 'list') drawList(); else view.setMode(t, animate);
  drawOptions(); drawStatus(); drawTime(); offset(); vrUi?.refresh();
  if ((t === 'map' || t === 'cube') && !hinted && !view.flat && !inVr() && matchMedia('(pointer: fine)').matches) { hinted = true; toast('Glisser : déplacer la carte. Clic droit et glisser : tourner et incliner.'); }
}
/** Ce que fait le glisser au bouton gauche ; clic droit, molette enfoncée et Maj font l'autre geste. Sur une carte, on attrape d'abord le sol */
const drags = { map: true, scene: false }, dragKey = () => (view.onMap ? 'map' : 'scene'), dragPans = () => drags[dragKey()];
let hinted = false;
function toggleSpin() { if (view.flat) return; view.spin = !view.spin; $('spin')?.setAttribute('aria-pressed', String(view.spin)); }
const relayout = () => { view.setMode(view.mode, true, false); drawOptions(); drawStatus(); };
function drawOptions() {
  const box = $('options'); box.replaceChildren(); box.hidden = tab === 'list'; if (!model || tab === 'list') return;
  const tools = el('div', { className: 'tools' }), choices = el('div', { className: 'choices' }); box.append(tools, choices);
  const choice = (name: Icon, label: string, value: string, items: [string, string][], on: (v: string) => void, tip = label) => {
    const s = el('select', { onchange: () => on(s.value), ariaLabel: label }, ...items.map(([v, t]) => el('option', { value: v, textContent: t }))); s.value = value;
    const l = el('label', {}, icon(name, 18), el('span', { className: 'lb', textContent: label }), s); l.dataset.tip = tip; choices.append(l);
  };
  const button = (name: Icon, text: string, on: () => void, pressed?: boolean, id = '', count = '') => {
    const b = dress(el('button', { onclick: on, id }), name, text); if (count) b.append(el('i', { textContent: count })); if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed)); tools.append(b);
  };
  if (tab === 'graph') choice('waypoints', 'Disposition', view.shape, SHAPES.filter(([, , flat]) => flat || !view.flat).map(([v, t]) => [v, t]), (v) => setShape(v as Depth));
  if (tab === 'time' || tab === 'cube') choice('ruler', 'Échelle', view.scale, [['real', 'durées réelles'], ['order', 'ordre seul']], (v) => { view.scale = v as any; relayout(); });
  if (tab === 'time' && model.occs.some((o) => o.kind === 'property')) button('calendar-days', 'Dates des fiches', () => { view.props = !view.props; steps = stepsOf(model!, view.props); when.a = 0; when.b = steps.length - 1; relayout(); }, view.props);
  if (tab === 'map' || tab === 'cube') {
    choice('layers', 'Fond', view.tiles, [['none', 'hors ligne'], ['ofm', 'OpenFreeMap'], ['osm', 'OpenStreetMap'], ['satellite', 'satellite']], (v) => {
      view.tiles = v as any; view.refreshBasemap(); drawStatus();
    });
    button('group', 'Regrouper', toggleGroups, view.grouping);
    if (!view.flat) button('mountain', 'Relief', toggleHills, view.hills);
    if (tab === 'map' && !view.flat) button('building-2', 'Bâtiments 3D', toggleBuilt, view.built);
    button('focus', 'Cadrer la sélection', () => { view.frameSelection(); drawStatus(); });
    if (meetings.length) button('users', 'Proximités', showMeetings, undefined, '', `${meetings.length}${meetings.length >= 2000 ? '+' : ''}`);
  }
  if (tab === 'cube' || (tab === 'graph' && view.shape !== 'none' && !view.flat)) choice('cloud-fog', 'Brouillard', view.haze, [['none', 'aucun'], ['light', 'léger'], ['medium', 'moyen'], ['strong', 'fort']], (v) => { view.haze = v as any; });
  if (link?.open && isPc) button('smartphone', 'Suivre le téléphone', () => { follow = !follow; drawOptions(); }, follow);
  if (lakeSizeNow && model.nodes.length !== 0 && (!lakeOn || archive?.json)) button('database', lakeOn ? 'Fermer le Datalake' : `Ouvrir le Datalake (${lakeSizeNow.toLocaleString('fr-FR')} éléments)`, () => setLake(lakeOn ? '' : capNow()), !!lakeOn, 'lake');
  if (steps.length > 1 && tab !== 'time') button('clock', 'Temporel', toggleTime, when.on, 'timetoggle');
  button('maximize', 'Réinitialiser la vue', () => { mineNow(); view.overview(); drawStatus(); });
  if (view.names) choice('tag', 'Libellés', String(view.quiet), [['false', 'tous'], ['true', 'à la sélection']], (v) => view.setQuiet(v === 'true'));
  if (veil.on) {
    choice('user', 'Noms', String(veil.names), [['false', 'masqués'], ['true', 'visibles']], (v) => { veil.names = v === 'true'; applyVeil(); });
    choice('image', 'Images', veil.pics, [['blur', 'floues, noir et blanc'], ['none', 'masquées'], ['sharp', 'visibles']], (v) => { veil.pics = v as Pics; applyVeil(); });
  }
  if (view.flat) return;
  if (view.onMap) button('compass', 'Nord en haut', () => { mineNow(); view.north(); });
  button('rotate-3d', 'Rotation auto', toggleSpin, view.spin, 'spin');
  // Au doigt, le deuxième doigt fait déjà l'autre geste
  if (phone) return;
  choice('move', 'Glisser', dragPans() ? 'pan' : 'turn', [['turn', 'tourner'], ['pan', 'déplacer']], (v) => { drags[dragKey()] = v === 'pan'; }, "Glisser. Clic droit, molette enfoncée ou Maj : l'autre geste");
}
/** Mêmes noms que « Arranger » dans ZeroNeurone. Le dernier champ : existe aussi en 2D */
const SHAPES: [Depth, string, boolean][] = [['space', 'force', true], ['clusters', 'clusters (îlots)', true], ['tree', 'hiérarchique', true], ['circle', 'circulaire', true], ['none', 'canevas ZN', true], ['family', 'canevas, relief par tag', false], ['degree', 'canevas, relief par liens', false], ['date', 'canevas, relief par date', false]];
function setShape(d: Depth) { mineNow(1500); view.setShape(d); drawOptions(); drawStatus(); vrUi?.refresh(); }
function toggleGroups() { view.grouping = !view.grouping; view.apart.clear(); relayout(); vrUi?.refresh(); }
function toggleBuilt() {
  view.setBuilt(!view.built); drawOptions(); drawStatus(); vrUi?.refresh();
  if (view.built && !view.closeEnough) toast("Zoome jusqu'au quartier pour voir les bâtiments.");
}
function toggleHills() { view.setHills(!view.hills); drawOptions(); drawStatus(); vrUi?.refresh(); }
view.frugal = fingers; view.basemap.terrain.onFail = () => toast("Le relief n'a pas pu être chargé.");
view.buildings.onFail = () => toast("Les bâtiments n'ont pas pu être chargés.");
view.basemap.onFail = () => toast(location.protocol === 'file:' && view.tiles === 'osm' ? "OpenStreetMap refuse les pages ouvertes par double-clic. Choisis le fond OpenFreeMap." : "Le fond de carte en ligne n'a pas pu être chargé.");
view.onSlow = () => toast('Calcul de la disposition.');
view.onRegion = () => drawStatus();
function drawStatus() {
  if (!model || !view.layout) return;
  const s = view.scope, p = s ? [`${s.reduce((k, v) => k + +(v === MEMBER), 0)} éléments sur ${count(model.nodes.length)}`, `${s.reduce((k, v) => k + +(v === NEAR), 0)} voisins en retrait`] : [`${count(model.nodes.length)} éléments`, `${count(model.links.length)} liens`], miss = view.layout.missing;
  if (tab === 'map' || tab === 'cube') { if (miss) p.push(`${count(miss)} sans lieu`); if (view.layout.outside) p.push(`${count(view.layout.outside)} hors du cadre`); p.push(view.tiles === 'none' ? `carreau de ${view.gridKm.toLocaleString('fr-FR', { maximumSignificantDigits: 2 })} km` : view.basemap.credit); if (tab === 'map' && view.built && !view.flat) if (!view.closeEnough) p.push('zoome pour voir les bâtiments'); else if (view.tiles !== 'ofm') p.push(CREDIT); if (view.hilly) { const k = view.exaggerated; p.push(k < 1.2 ? 'relief à l’échelle' : `relief exagéré ${k.toLocaleString('fr-FR', { maximumFractionDigits: k < 5 ? 1 : 0 })} fois`, RELIEF_CREDIT); } }
  if (tab === 'time' && miss) p.push(`${count(miss)} sans date`);
  if ((tab === 'time' || tab === 'cube') && view.scale === 'order') p.push('écarts de temps non proportionnels');
  if (model.lake) { const k = model.lake, f = count; p.push(k.shown < k.total ? `Datalake : les ${f(k.shown)} éléments les plus liés sur ${f(k.total)}` : `Datalake : ${f(k.total)} éléments, ${f(k.allLinks)} liens`); }
  if (view.layout.empty && tab !== 'list') p.push('rien à placer dans ce mode');
  if (when.on && view.when && canTime()) { const w = view.when, n = w.glow.node.reduce((s, v) => s + v, 0), l = w.glow.link.reduce((s, v) => s + +(v === FULL), 0); if (!w.keep) p.push(`${w.node.reduce((s, v) => s + +(v === ACTIVE), 0)} à cette date`); p.push(n || l ? `en cours : ${n} élément${n > 1 ? 's' : ''}, ${l} lien${l > 1 ? 's' : ''}` : 'rien en cours'); }
  $('info').textContent = p.join(' · ');
  // Sur téléphone, seule la mention de la source, obligatoire, reste sur la carte
  const credit = [view.onMap && view.tiles !== 'none' && view.basemap.credit, view.tiles !== 'ofm' && tab === 'map' && view.built && !view.flat && view.closeEnough && CREDIT, view.hilly && RELIEF_CREDIT].filter(Boolean).join(' · ');
  $('status').textContent = phone ? credit : p.join(' · '); $('status').hidden = phone && (!credit || tab === 'list');
}
function fillFilter() {
  const tags = new Map<string, number>(); for (const n of model!.nodes) for (const t of new Set(n.tags)) tags.set(t, (tags.get(t) ?? 0) + 1);
  const f = $<HTMLSelectElement>('filter'); f.replaceChildren(el('option', { value: '', textContent: 'Tous' }));
  f.append(el('optgroup', { label: 'Tags' }, ...[...tags].sort((a, b) => b[1] - a[1]).map(([t, n]) => el('option', { value: `t${t}`, textContent: `${t} (${n})` }))));
}
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
// ─── Onglets du dossier ──────────────────────────────────────
/** Onglets ouverts ; aucun : tout le dossier. Ctrl et clic en réunit plusieurs, comme dans ZeroNeurone */
let openTabs: number[] = [];
const tabName = (i: number) => (view.names ? model!.tabs[i].name : `Onglet ${i + 1}`), within = (i: number) => !view.scope || view.scope[i] > 0;
function setTabs(list: number[], frame = true) {
  openTabs = list; view.setScope(scopeOf(model!, list), frame); drawTabs(); drawOptions(); drawStatus(); drawDetail(); if (tab === 'list') drawList(); vrUi?.refresh();
}
function drawTabs() {
  const box = $('tabs'), t = model?.tabs ?? [], had = box.hidden; box.hidden = !t.length;
  const one = (text: string, on: boolean, run: (e: MouseEvent) => void) => { const b = el('button', { textContent: text, onclick: run }); b.setAttribute('aria-pressed', String(on)); return b; };
  box.replaceChildren(...(t.length ? [one('Tout le dossier', !openTabs.length, () => setTabs([])), ...t.map((_, i) => one(tabName(i), openTabs.includes(i), (e) => setTabs(e.ctrlKey || e.metaKey ? (openTabs.includes(i) ? openTabs.filter((k) => k !== i) : [...openTabs, i]) : [i])))] : []));
  if (had !== box.hidden) resize();
}
function applyFilter() {
  if (!model) return;
  const q = fold($<HTMLInputElement>('search').value.trim()), f = $<HTMLSelectElement>('filter').value;
  view.setMatches(!q && !f ? null : new Set(model.nodes.filter((n) =>
    (!q || fold([n.label, ...n.tags, n.raw.notes ?? '', ...(n.raw.properties ?? []).map((p: any) => p?.value ?? '')].join(' ')).includes(q)) && (!f || n.tags.includes(f.slice(1))) && within(n.i)).map((n) => n.i)));
  $('find').setAttribute('aria-pressed', String(!!(q || f))); if (tab === 'list') drawList(); vrUi?.refresh();
}
let typing = 0; $('filter').onchange = applyFilter; $('search').oninput = () => { clearTimeout(typing); if ((model?.nodes.length ?? 0) > 5000) typing = window.setTimeout(applyFilter, 250); else applyFilter(); };
$('search').onkeydown = (e) => { if (e.key === 'Enter' && view.matches?.size) { const i = [...view.matches][0]; if (phone) $('search').blur(); mineNow(); select({ kind: 'node', i }); view.bring({ kind: 'node', i }, 1, 2.2); } };
const system = matchMedia('(prefers-color-scheme: dark)'); let chosen: typeof DARK | null = null;
function applyTheme() { const t = chosen ?? (system.matches ? DARK : LIGHT); document.documentElement.dataset.theme = t === DARK ? 'dark' : 'light'; const other = t === DARK ? 'Thème clair' : 'Thème sombre'; dress($('theme'), t === DARK ? 'sun' : 'moon', 'Thème', other); $('theme0').replaceChildren(icon(t === DARK ? 'sun' : 'moon', 14), other); view.setTheme(t); guide?.icons(); vrUi?.refresh(); }
$('theme').onclick = $('theme0').onclick = () => { chosen = view.theme === DARK ? LIGHT : DARK; applyTheme(); };
system.onchange = applyTheme;

// ─── Navigation dans le temps ────────────────────────────────
let steps: number[] = [], when: When = { on: false, kind: 'at', a: 0, b: 0, undated: true }, playing = 0;
const timeText = () => { const f = (i: number) => formatDate(timeAt(steps, i), new Date(timeAt(steps, i)).toLocaleTimeString('fr-FR', { timeZone: model!.timeZone, hour: '2-digit', minute: '2-digit' }) === '00:00' ? 'day' : 'minute', model!.timeZone); return when.kind === 'span' ? `${f(when.a)} au ${f(when.b)}` : f(when.b); };
const canTime = () => !!model && steps.length > 1 && (tab === 'graph' || tab === 'map' || tab === 'cube');
function applyTime() { if (!model) return; view.setWhen(when.on ? slice(model, steps, when, view.props) : null); drawTime(); drawStatus(); vrUi?.refresh(); }
function toggleTime() { stopPlay(); when.on = !when.on; if (when.on) { when.a = 0; if (when.kind !== 'span') when.b = 0; } applyTime(); $('timetoggle')?.setAttribute('aria-pressed', String(when.on)); }
/** Avance d'une date ; une période glisse en gardant sa largeur. Faux au bout */
function stepTime(d: number): boolean {
  // Depuis un entre-deux, on rejoint la date voisine
  const lo = when.kind === 'span' ? when.a : when.b, b = d > 0 ? Math.floor(when.b) + d : Math.ceil(when.b) + d; if (lo + d < 0 && b < 0 || when.kind === 'span' && lo + d < 0 || b >= steps.length) return false;
  if (when.kind === 'span') when.a += d; when.b = b; applyTime(); return true;
}
function stopPlay() { clearTimeout(playing); playing = 0; }
/** Entre deux dates, ce qui vient de finir s'éteint avant que la suite ne s'allume. Faux s'il ne se passe rien entre les deux */
function rest(): boolean {
  if (when.kind === 'span' || binOf(steps) || !Number.isInteger(when.b) || when.b + 1 >= steps.length || !model || !view.when) return false;
  const was = view.when.glow, next = { ...when, b: when.b + 0.5 }, g = slice(model, steps, next, view.props).glow; if (was.node.every((v, i) => v === g.node[i]) && was.occ.every((v, i) => v === g.occ[i]) && was.link.every((v, i) => v === g.link[i])) return false;
  when = next; applyTime(); return true;
}
function playOn() {
  if (!when.on || !canTime()) { stopPlay(); drawTime(); vrUi?.refresh(); return; }
  if (rest()) playing = window.setTimeout(playOn, 400); else if (stepTime(1)) playing = window.setTimeout(playOn, 800); else { stopPlay(); drawTime(); vrUi?.refresh(); }
}
function playTime() {
  if (playing) stopPlay(); else { if (when.b >= steps.length - 1) { when.b -= when.kind === 'span' ? when.a : when.b; when.a = 0; } playing = window.setTimeout(playOn, 800); applyTime(); }
  drawTime(); vrUi?.refresh();
}
function drawTime() {
  const show = when.on && canTime(); $('timebar').hidden = !show; document.body.classList.toggle('timed', show); if (!following()) offset(); if (!show) return;
  const a = $<HTMLInputElement>('ta'), b = $<HTMLInputElement>('tb'), n = steps.length - 1; a.max = b.max = String(n); b.step = when.kind === 'span' || binOf(steps) ? '1' : '0.5'; a.value = String(when.a); b.value = String(when.b); a.hidden = when.kind !== 'span';
  $('track').style.setProperty('--a', String(when.kind === 'span' ? when.a / n : when.kind === 'until' ? 0 : when.b / n)); $('track').style.setProperty('--b', String(when.b / n));
  $('tdate').textContent = timeText(); dress($('tplay'), playing ? 'pause' : 'play', playing ? 'Pause' : 'Lire', playing ? 'Pause (espace)' : 'Lire (espace)'); $('tplay').setAttribute('aria-pressed', String(!!playing)); $<HTMLSelectElement>('tkind').value = when.kind; $('tundated').setAttribute('aria-pressed', String(when.undated));
}
$('ta').oninput = () => { when.a = Math.min(+$<HTMLInputElement>('ta').value, when.b); applyTime(); };
$('tb').oninput = () => { when.b = Math.max(+$<HTMLInputElement>('tb').value, when.kind === 'span' ? when.a : 0); applyTime(); };
$('tprev').onclick = () => { stepTime(-1); }; $('tnext').onclick = () => { stepTime(1); }; $('tplay').onclick = playTime;
$('tkind').onchange = () => { when.kind = $<HTMLSelectElement>('tkind').value as Kind; if (when.kind === 'span') { when.a = 0; when.b = Math.floor(when.b); if (!when.b) when.b = steps.length - 1; } applyTime(); };
$('tundated').onclick = () => { when.undated = !when.undated; applyTime(); };

// ─── Matrice ─────────────────────────────────────────────────
let sort = { k: 0, up: true };
const cellsOf = (i: number) => {
  // Une date de fiche, comme une naissance, identifie : le mode discret la tait
  const m = model!, n = m.nodes[i], o = n.occs.map((k) => m.occs[k]).filter((q) => view.names || q.kind !== 'property');
  return [nameOf(i), view.names ? n.tags.join(', ') : '', o.length ? (o.length === 1 ? formatOcc(o[0], m.timeZone) : `${o.length} dates`) : '', n.geo || o.some((q) => q.geo) ? 'oui' : '', String(n.degree)];
};
const LIST_MAX = 1000;
const count = (n: number) => n.toLocaleString('fr-FR'), inOrder = new Intl.Collator('fr', { numeric: true });
/** Triées sur une seule colonne ; les autres cellules ne sont écrites que pour les lignes affichées */
function sortedRows() {
  const m = model!, key = (n: Model['nodes'][number]): string | number => (sort.k === 0 ? nameOf(n.i) : sort.k === 1 ? (view.names ? n.tags.join(', ') : '') : sort.k === 2 ? (n.occs.length ? m.occs[n.occs[0]].start : Infinity) : sort.k === 3 ? +!(n.geo || n.occs.some((k) => m.occs[k].geo)) * -1 : n.degree);
  const rows = m.nodes.filter((n) => within(n.i) && (!view.matches || view.matches.has(n.i))).map((n) => ({ node: n.i, key: key(n), get cells() { return cellsOf(n.i); } })), up = sort.up ? 1 : -1;
  return rows.sort((a, b) => (typeof a.key === 'string' ? inOrder.compare(a.key, b.key as string) : a.key === b.key ? 0 : a.key - (b.key as number)) * up);
}
function drawList() {
  const rows = sortedRows(), on = new Set(view.selectedNodes());
  const head = ['Nom', 'Tags', 'Dates', 'Lieu', 'Liens'].map((t, k) => el('th', {}, el('button', { textContent: t + (sort.k === k ? (sort.up ? ' ↑' : ' ↓') : ''), onclick: () => { sort = { k, up: sort.k === k ? !sort.up : true }; drawList(); } })));
  const body = el('tbody', {}, ...rows.slice(0, LIST_MAX).map((r) => {
    const tr = el('tr', { onclick: () => select({ kind: 'node', i: r.node }), onmouseenter: () => view.hover({ kind: 'node', i: r.node }) }, ...r.cells.map((c) => el('td', { textContent: c, title: c })));
    if (on.has(r.node)) tr.className = 'on'; return tr;
  }));
  const top = $('list').scrollTop; $('list').replaceChildren(el('table', {}, el('thead', {}, el('tr', {}, ...head)), body), ...(rows.length > LIST_MAX ? [el('p', { className: 'hint', textContent: `${LIST_MAX} lignes affichées sur ${rows.length}. Affine la recherche.` })] : []));
  $('list').scrollTop = top;
}

// ─── Fiche ───────────────────────────────────────────────────
function select(h: Hit | null) { if (h?.kind === 'group') { view.openGroup(h.i); drawStatus(); return; }
  // Un élément hors de l'onglet, atteint depuis une fiche : on rouvre tout le dossier
  if (h && view.selectedNodes(h).some((i) => !within(i))) { openTabs = []; view.setScope(null, false); drawTabs(); drawStatus(); toast('Hors de l\'onglet ouvert : tout le dossier est affiché.'); }
  view.select(h); drawDetail(); if (tab === 'list') { drawList(); $('list').querySelector('.on')?.scrollIntoView({ block: 'nearest' }); } vrUi?.refresh(); }
const plain = (s: unknown) => String(s ?? '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
const valueOf = (p: any) => {
  if (p?.type === 'date' || p?.type === 'datetime') { const o = model!.occs.find((q) => q.kind === 'property' && q.label === String(p.key) && (model!.nodes[q.node].raw.properties ?? []).includes(p)); if (o) return formatOcc(o, model!.timeZone); }
  return typeof p?.value === 'boolean' ? (p.value ? 'oui' : 'non') : typeof p?.value === 'object' ? JSON.stringify(p.value) : String(p?.value ?? '');
};
const grade = (raw: any) => (raw.evaluation?.source || raw.evaluation?.info ? `${raw.evaluation.source ?? '-'}${raw.evaluation.info ?? '-'}` : raw.confidence != null ? `${raw.confidence} %` : '');
const linkDate = (i: number) => { const l = model!.links[i]; return l.start === null ? '' : formatDate(l.start, l.precision, model!.timeZone) + (l.end ? ` au ${formatDate(l.end, l.precision, model!.timeZone)}` : ''); };
const linkTitle = (i: number) => { const m = model!, l = m.links[i], s = { none: '–', forward: '→', backward: '←', both: '↔' }[l.dir]; return `${nameOf(l.a)} ${s} ${nameOf(l.b)}`; };

function drawDetail() {
  const box = $('detail'), h = view.selected; showCard(!!h); if (!h || !model) return; if (view.names) readRow(h);
  const m = model, kids: Node[] = cardHead();
  const section = (t: string, ...c: Node[]) => { if (c.length) kids.push(el('h3', { textContent: t }), ...c); };
  const common = (raw: any) => {
    if (!view.names) { kids.push(el('p', { className: 'hint', textContent: HIDE })); return; }
    if (isBare(raw) && lake) { kids.push(el('p', { className: 'hint', textContent: 'Lecture du détail dans l’archive.' })); return; }
    const props = (Array.isArray(raw.properties) ? raw.properties : []).filter((p: any) => p?.key);
    if (props.length) section('Propriétés', el('dl', {}, ...props.flatMap((p: any) => [el('dt', { textContent: p.key }), el('dd', { textContent: valueOf(p) })])));
    if (raw.rows) section(raw.rows.length > 99 ? 'Détail, 100 premiers' : 'Détail', ...raw.rows.map((r: any) => el('p', { textContent: [r.at === null ? '' : formatDate(r.at, r.day ? 'day' : 'minute', r.day ? 'UTC' : m.timeZone), r.type, r.text].filter(Boolean).join(' · ') })));
    if (raw.notes) section('Notes', el('p', { textContent: plain(raw.notes) }));
    if (grade(raw)) section('Évaluation', el('p', { textContent: grade(raw) }));
    if (raw.source) section('Source', el('p', { textContent: plain(raw.source) }));
    const files = (Array.isArray(raw.assetIds) ? raw.assetIds : []).map((id: string) => m.assetName.get(id)).filter(Boolean);
    section('Fichiers joints', ...files.map((f: string) => el('p', { textContent: f })));
  };
  const item = (title: string, sub: string, hit: Hit) => { const b = el('button', { className: 'item', onclick: () => select(hit), onmouseenter: () => view.hover(hit) }, title); if (sub) b.append(el('small', { textContent: sub })); return b; };
  if (h.kind === 'link') {
    const l = m.links[h.i]; kids.push(el('h2', { textContent: (view.names && l.label) || 'Lien' }), el('p', { textContent: linkTitle(l.i) }));
    if (linkDate(l.i)) section('Date', el('p', { textContent: linkDate(l.i) }));
    common(l.raw); section('Extrémités', ...[l.a, l.b].map((i) => item(nameOf(i), view.names ? m.nodes[i].tags.join(', ') : '', { kind: 'node', i })));
  } else {
    const n = m.nodes[view.selectedNodes()[0]]; kids.push(el('h2', { textContent: nameOf(n.i) })); if (n.tags.length && view.names) kids.push(el('p', { className: 'hint', textContent: n.tags.join(' · ') }));
    if (h.kind === 'occ') { const o = m.occs[h.i]; section('Fait sélectionné', el('p', { textContent: !view.names ? (o.kind === 'property' ? 'Date masquée' : formatOcc(o, m.timeZone)) : `${o.label}\n${formatOcc(o, m.timeZone)}${o.geo ? `\n${o.geo.lat.toFixed(5)}, ${o.geo.lng.toFixed(5)}` : ''}` })); }
    if (view.pics === 'blur') { const c = view.photo(n.i); if (c) kids.push(el('img', { src: c.toDataURL(), alt: 'Image floutée' })); }
    else if (n.image && view.pics === 'sharp') {
      const img = el('img', { alt: nameOf(n.i) }), of = archive; img.hidden = true; kids.push(img);
      archive!.file(n.image).then((b) => { if (archive !== of || !img.isConnected || view.pics !== 'sharp') return; URL.revokeObjectURL(imageUrl); img.src = imageUrl = URL.createObjectURL(new Blob([b as BlobPart])); img.hidden = false; }).catch(() => img.remove());
    }
    common(n.raw); if (n.raw.date) { const d = new Date(n.raw.date); if (!isNaN(+d)) section('Information recueillie le', el('p', { textContent: formatDate(+d, 'day', m.timeZone) })); }
    section('Dates', ...n.occs.filter((i) => m.occs[i].kind !== 'property').slice(0, 200).map((i) => item(formatOcc(m.occs[i], m.timeZone), view.names ? m.occs[i].label : '', { kind: 'occ', i })));
    section('Liens', ...m.links.filter((l) => l.a === n.i || l.b === n.i).slice(0, 200).map((l) => item(nameOf(l.a === n.i ? l.b : l.a), [view.names && l.label, linkDate(l.i)].filter(Boolean).join(' · '), { kind: 'link', i: l.i })));
  }
  box.replaceChildren(...kids); box.scrollTop = 0;
}
function showMeetings() {
  const m = model!, box = $('detail'); view.select(null); showCard(true); openSheet(false);
  box.replaceChildren(...cardHead(), el('h2', { textContent: 'Proximités' }),
    el('p', { className: 'hint', textContent: "Deux éléments à moins de 500 m et de 1 h l'un de l'autre. Calcul sur les dates et lieux du dossier : à vérifier, ce n'est pas une preuve de contact." }),
    ...meetings.filter(([a, b]) => within(m.occs[a].node) && within(m.occs[b].node)).slice(0, 300).map(([a, b]) => el('button', { className: 'item', onclick: () => select({ kind: 'occ', i: b }) }, `${nameOf(m.occs[a].node)} et ${nameOf(m.occs[b].node)}`, el('small', { textContent: formatOcc(m.occs[a], m.timeZone) + (view.names ? ` : ${m.occs[a].label}` : '') }), el('small', { textContent: formatOcc(m.occs[b], m.timeZone) + (view.names ? ` : ${m.occs[b].label}` : '') }))));
}

// ─── Souris, doigts, clavier ─────────────────────────────────
const ndc = (x: number, y: number) => new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2);
const caster = new THREE.Raycaster();
const pickAt = (x: number, y: number, tol: number) => { caster.setFromCamera(ndc(x, y), camera); return view.pick(caster.ray, tol); };
const toUnit = (x: number, y: number): [number, number] => [(x - innerWidth / 2) / (innerHeight / 2), (innerHeight / 2 - y) / (innerHeight / 2)];
const fromUnit = (x: number, y: number): [number, number] => [x * (innerHeight / 2) + innerWidth / 2, innerHeight / 2 - y * (innerHeight / 2)];
const metres = () => Math.tan((camera.fov * Math.PI) / 360) * Math.max(0.5, -view.root.position.z);
const mapShown = () => view.onMap;
let warned = 0;
/** Relié sans VR, chacun peut prendre la main : la dernière vue touchée l'emporte sur les deux écrans */
let mine = 0; const mineNow = (ms = 900) => { if (following() && !farVr()) mine = performance.now() + ms; };
/** Quand l'écran suit un téléphone en VR, tourner la vue ici n'aurait aucun effet : on le dit */
const led = () => { if (!following()) return false; if (!farVr()) { mineNow(250); return false; } if (performance.now() - warned > 8000) { warned = performance.now(); toast('La vue suit le téléphone. Désactive « Suivre le téléphone » pour la tourner ici.'); } return true; };
const moves = (tol: number) => ({
  rotate: (dx: number, dy: number) => { if (view.flat) (mapShown() ? view.panMap : view.pan).call(view, dx * metres(), dy * metres()); else if (!led()) view.rotate(dx * 1.4, -dy * 1.4); },
  pan: (dx: number, dy: number, x: number, y: number) => (mapShown() ? view.dragMap(rayAt(x - dx, y - dy), rayAt(x, y), dx * metres(), dy * metres()) : led() ? undefined : view.pan(dx * metres(), dy * metres())),
  zoom: (k: number, x: number, y: number) => { caster.setFromCamera(ndc(...fromUnit(x, y)), camera); if (mapShown()) view.zoomMap(k, caster.ray); else if (!led()) view.zoomAt(k, caster.ray); },
  twist: (a: number) => { if (mapShown() && !view.flat && !led()) view.rotate(a, 0); },
  canTilt: () => mapShown() && !view.flat,
  tilt: (dy: number) => { if (!led()) view.rotate(0, -dy * 1.8); },
  release: () => { if (mapShown()) view.release(); },
  click: (x: number, y: number) => { const h = pickAt(...fromUnit(x, y), tol); select(sameHit(h, view.selected) ? null : h); },
});
const rayAt = (x: number, y: number) => { caster.setFromCamera(ndc(...fromUnit(x, y)), camera); return caster.ray.clone(); };
const mouse = new Manipulator(moves(0.012), 0.012), touch = new Manipulator(moves(0.03), 0.03);
const man = (e: PointerEvent) => (e.pointerType === 'touch' ? touch : mouse);
/** Au pouce : toucher deux fois et garder le doigt posé, puis glisser vers le bas pour zoomer, vers le haut pour dézoomer */
let tap = { t: -1e9, x: 0, y: 0, down: 0 }, thumb: { id: number; at: [number, number]; y: number; moved: boolean } | null = null;
canvas.onpointerdown = (e) => { openSheet(false); view.stop(); canvas.setPointerCapture(e.pointerId);
  if (e.pointerType === 'touch' && model) {
    if (thumb) { touch.down(String(thumb.id), ...thumb.at, e.timeStamp); thumb = null; }
    else if (e.isPrimary && e.timeStamp - tap.t < 320 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 36) { thumb = { id: e.pointerId, at: toUnit(e.clientX, e.clientY), y: e.clientY, moved: false }; tap.t = -1e9; return; }
    tap = { t: -1e9, x: e.clientX, y: e.clientY, down: e.isPrimary ? e.timeStamp : -1e9 };
  }
  (document.activeElement as HTMLElement)?.blur(); man(e).down(String(e.pointerId), ...toUnit(e.clientX, e.clientY), e.timeStamp, (view.flat || (e.pointerType === 'touch' ? mapShown() && dragPans() : (e.button === 1 || e.button === 2 || e.shiftKey) !== dragPans()))); };
canvas.onpointermove = (e) => {
  if (thumb?.id === e.pointerId) { const d = e.clientY - thumb.y; if (!thumb.moved && Math.abs(d) < 8) return; thumb.moved = true; thumb.y = e.clientY; moves(0).zoom(Math.exp((d / innerHeight) * 4), ...thumb.at); return; }
  const m = man(e), id = String(e.pointerId); if (m.has(id)) m.move(id, ...toUnit(e.clientX, e.clientY)); else if (e.pointerType !== 'touch' && !inVr()) { const h = pickAt(e.clientX, e.clientY, 0.012); view.hover(h); canvas.style.cursor = h ? 'pointer' : 'grab'; } };
canvas.onpointerup = (e) => {
  if (thumb?.id === e.pointerId) { if (!thumb.moved) moves(0).zoom(1.8, ...thumb.at); thumb = null; return; }
  if (e.pointerType === 'touch' && e.timeStamp - tap.down < 250 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 12) tap.t = e.timeStamp;
  man(e).up(String(e.pointerId), e.timeStamp);
};
canvas.onpointercancel = (e) => { thumb = null; man(e).cancel(String(e.pointerId)); };
// Sans cela, la molette enfoncée lance le défilement automatique de Windows
canvas.onmousedown = (e) => { if (e.button === 1) e.preventDefault(); };
let finger = false; canvas.addEventListener('pointerdown', (e) => { finger = e.pointerType === 'touch'; });
canvas.ondblclick = (e) => { if (!finger && mapShown() && model && !pickAt(e.clientX, e.clientY, 0.012)) moves(0).zoom(2, ...toUnit(e.clientX, e.clientY)); };
canvas.oncontextmenu = (e) => e.preventDefault();
canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (!model) return; const k = Math.exp(-Math.max(-60, Math.min(60, e.deltaY || e.deltaX)) * 0.004); if (e.shiftKey) view.zoom(k); else moves(0).zoom(k, ...toUnit(e.clientX, e.clientY)); }, { passive: false });
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !($('linkask').hidden && $('vrask').hidden)) { layers()[0](); return; }
  if (!model || e.ctrlKey || e.metaKey || e.altKey || /INPUT|SELECT/.test((e.target as HTMLElement).tagName)) return;
  const arrow = (x: number, y: number) => { if (view.onMap && !e.shiftKey) view.panMap(-x * 0.25 * metres(), -y * 0.25 * metres()); else view.rotate(x * 0.1, -y * 0.1); };
  const i = '12345'.indexOf(e.key), a: Record<string, () => void> = { Escape: () => (simpleOn ? exitVr() : select(null)), ArrowLeft: () => arrow(-1, 0), ArrowRight: () => arrow(1, 0), ArrowUp: () => arrow(0, 1), ArrowDown: () => arrow(0, -1), n: () => { if (view.onMap) { mineNow(); view.north(); } }, '+': () => (view.onMap ? view.zoomMap(1.4) : view.zoom(1.2)), '-': () => (view.onMap ? view.zoomMap(1 / 1.4) : view.zoom(1 / 1.2)), '0': () => { mineNow(); view.overview(); }, r: toggleSpin, d: () => $('flat').click(), m: () => $('discreet').click(), l: () => { view.setQuiet(!view.quiet); drawOptions(); }, t: () => { if (canTime()) toggleTime(); }, ',': () => { if (when.on) stepTime(-1); }, '.': () => { if (when.on) stepTime(1); }, ' ': () => { if (when.on && canTime()) playTime(); } };
  if (i >= 0) setTab(MODES[i].id); else if (a[e.key]) { a[e.key](); e.preventDefault(); }
});

// ─── Mains devant la webcam ──────────────────────────────────
let hands: Hands | null = null; const cursors = new Map<string, HTMLElement>();
const frameHands = new Frame(), loneHand = new Lone(); let fist: { id: string; x: number; y: number; box: HTMLElement | null; scene: boolean } | null = null, aimed: { h: Hit; id: string; t: number } | null = null; const pinchSay = new Map<string, string>();
const hitName = (h: Hit) => (h.kind === 'link' ? 'Lien' : h.kind === 'group' ? `${view.selectedNodes(h).length} éléments` : nameOf(view.selectedNodes(h)[0]));
$('hands').onclick = async () => {
  if (hands) { stopHands(); return; }
  const b = $<HTMLButtonElement>('hands'); b.disabled = true; b.classList.add('busy');
  try {
    const { Hands } = await import('./hands'); const h = new Hands(); await h.start(); hands = h; h.solo = solo; $('shot').prepend(h.video); $('cam').hidden = false; guide = new Guide($('guide'), solo);
  } catch (e) { const n = (e as Error).name; toast(n === 'NotAllowedError' ? "L'accès à la caméra est refusé." : n === 'NotFoundError' ? 'Aucune caméra trouvée.' : `Suivi des mains indisponible : ${(e as Error).message ?? e}`); console.error(e); }
  b.disabled = false; b.classList.remove('busy'); b.setAttribute('aria-pressed', String(!!hands));
};
let guide: Guide | null = null;
/** Mode 1 main : tout se fait d'une main, y compris le L */
let solo = false; try { solo = localStorage.getItem('zn3d-1main') === '1'; } catch { /* stockage refusé */ }
function setSolo(on: boolean) {
  solo = on; $('solo').setAttribute('aria-pressed', String(on)); if (hands) { hands.solo = on; guide = new Guide($('guide'), on); } loneHand.reset(); frameHands.reset();
  try { localStorage.setItem('zn3d-1main', on ? '1' : '0'); } catch { /* idem */ }
}
$('solo').onclick = () => setSolo(!solo); $('solo').setAttribute('aria-pressed', String(solo));
$('help').onclick = () => { const on = ($('guide').hidden = !$('guide').hidden); $('help').setAttribute('aria-pressed', String(!on)); };
function stopHands() { hands?.stop(); drawScene($<HTMLCanvasElement>('handview'), []); guide = null; hands?.video.remove(); hands = null; $('cam').hidden = true; for (const c of cursors.values()) c.remove(); cursors.clear(); fist = aimed = null; frameHands.reset(); loneHand.reset(); $('hands').setAttribute('aria-pressed', 'false'); }
function handClick(x: number, y: number) {
  const t = document.elementFromPoint(x, y)?.closest<HTMLElement>('button, select, tbody tr');
  // La liste d'un select ne s'ouvre pas sans vrai clic : on passe au choix suivant
  if (t instanceof HTMLSelectElement) { t.selectedIndex = (t.selectedIndex + 1) % t.options.length; t.dispatchEvent(new Event('change')); } else t?.click();
}
function readHands(now: number) {
  const r = hands?.read(now); if (!r) return;
  document.querySelectorAll('.hot').forEach((e) => e.classList.remove('hot')); let hover: Hit | null = null;
  const seen = new Set<string>(), say = new Map<string, string>(), any = r.hands.some((h) => h.held);
  const spot = (x: number, y: number) => { const o = document.elementFromPoint(Math.min(x, innerWidth - 1), Math.min(y, innerHeight - 1)); return o && o !== canvas ? (o as HTMLElement) : null; };
  for (const h of r.hands) {
    const x = h.x * innerWidth, y = h.y * innerHeight, ui = spot(x, y);
    if (h.pose === 'pinch') {
      if (h.began) {
        // On choisit ce qui était visé avant que la main se ferme
        const X = h.ax * innerWidth, Y = h.ay * innerHeight; const button = spot(X, Y)?.closest<HTMLElement>('button, select, tbody tr');
        if (button) { pinchSay.set(h.id, 'Choisi'); handClick(X, Y); }
        else {
          // Aimanté : l'objet sous le point visé, sinon le dernier survolé, sinon le plus proche
          const o = spot(X, Y) ? null : pickAt(X, Y, 0.05) ?? (aimed && aimed.id === h.id && now - aimed.t < 800 ? aimed.h : null) ?? pickAt(X, Y, 0.13);
          pinchSay.set(h.id, o ? `Choisi : ${hitName(o)}` : 'Rien à choisir ici'); if (o) select(o);
        }
      }
      say.set(h.id, pinchSay.get(h.id) ?? 'Choisir');
    } else if (h.pose === 'fist') {
      if (h.began && !fist) { view.stop(); fist = { id: h.id, x, y, box: ui?.closest('aside') ?? null, scene: !ui }; }
      if (fist?.id === h.id) {
        say.set(h.id, fist.box ? 'Faire défiler' : fist.scene ? 'Déplacer' : 'Rien à déplacer ici');
        if (fist.box) fist.box.scrollTop -= y - fist.y; else if (fist.scene) { const [a, b] = toUnit(fist.x, fist.y), [c, d] = toUnit(x, y); if (a !== c || b !== d) moves(0).pan(c - a, d - b, c, d); }
        fist.x = x; fist.y = y;
      }
    } else if (h.pose !== 'frame' && !any) { ui?.closest('button, tbody tr, select')?.classList.add('hot'); if (!ui && !hover) { hover = pickAt(x, y, 0.07); if (hover) { aimed = { h: hover, id: h.id, t: now }; say.set(h.id, hitName(hover)); } } }
  }
  if (fist && !r.hands.some((h) => h.id === fist!.id && h.pose === 'fist')) fist = null;
  const [a, b] = r.hands.filter((h) => h.pose === 'frame').sort((p, q) => p.id.localeCompare(q.id));
  if (a && b) {
    const unit = (h: typeof a) => ({ x: h.pts[9].x * 2, y: -h.pts[9].y * 2, size: h.palm }), g = frameHands.update(unit(a), unit(b), now, !view.flat); view.stop();
    if (g?.kind === 'zoom') moves(0).zoom(g.k, ...toUnit(((a.x + b.x) / 2) * innerWidth, ((a.y + b.y) / 2) * innerHeight));
    // Volant vers la droite : le graphe tourne comme si on le poussait vers la droite. Une carte, vue de haut, suit le sens du volant
    else if (g) moves(0).rotate(g.dx * 1.6 + g.twist * (mapShown() ? 1 : -1.4) + g.depth * 0.8, g.dy * 1.6);
    const text = { zoom: 'Zoomer', turn: 'Tourner' }[frameHands.lock!] ?? (view.flat ? 'Cadre : écarte' : 'Cadre : écarte ou tourne'); say.set(a.id, text); say.set(b.id, text);
  } else frameHands.reset();
  if (solo && a && !b) {
    const g = loneHand.update({ x: a.pts[9].x * 2, y: -a.pts[9].y * 2 }, now, !view.flat); view.stop();
    if (g?.kind === 'zoom') {
      // On zoome vers l'objet choisi s'il est à l'écran, sinon vers le centre
      const v = view.selected && tab !== 'list' ? view.pointOf(view.selected) : null; if (v) view.root.localToWorld(v).project(camera); const on = v && Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.95 && v.z < 1;
      moves(0).zoom(g.k, ...toUnit(...(on ? [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight] : [innerWidth / 2, innerHeight / 2]) as [number, number]));
    } else if (g) moves(0).rotate(g.dx * 1.6, 0);
    say.set(a.id, { zoom: 'Zoomer', turn: 'Tourner' }[loneHand.lock!] ?? (view.flat ? 'L : monte ou descends' : 'L : monte, descends ou va sur le côté'));
  } else loneHand.reset();
  for (const h of r.hands) {
    seen.add(h.id); let c = cursors.get(h.id); if (!c) { c = el('div', { className: 'cur' }); cursors.set(h.id, c); $('cursors').append(c); }
    c.style.transform = `translate(${h.x * innerWidth}px,${h.y * innerHeight}px)`; c.classList.toggle('down', h.held); c.dataset.say = say.get(h.id) ?? '';
  }
  view.hover(hover ?? (any ? view.hovered : null));
  drawScene($<HTMLCanvasElement>('handview'), r.hands, !!frameHands.lock); drawCamera($<HTMLCanvasElement>('marks'), r.hands, hands!.aspect, ZONE);
  if (r.swipe) guide?.mark('swipe', now); guide?.update(r.hands, now);
  for (const [id, c] of cursors) if (!seen.has(id)) { c.remove(); cursors.delete(id); }
  if (r.swipe) { const i = MODES.findIndex((m) => m.id === tab), to = MODES[(i - r.swipe + MODES.length) % MODES.length]; setTab(to.id); toast(`Vue : ${to.label}`); }
}

// ─── VR ──────────────────────────────────────────────────────
let vrUi: VrUi | null = null, stereo: SimpleStereo | null = null, simpleOn = false, wake: WakeLockSentinel | null = null;
const inVr = () => !!vrUi;
let recentre = 0, heading = 0;
/** Ramène la scène devant le regard : on peut entrer en VR tourné n'importe où */
function faceHead() {
  const yaw = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ').y;
  heading = 0; dolly.rotation.y = -yaw; dolly.position.copy(camera.position).applyAxisAngle(new THREE.Vector3(0, 1, 0), -yaw).negate(); dolly.updateMatrixWorld(true);
}
function enterVr() {
  setFlat(false); stopHands(); $('vrask').hidden = true; document.body.classList.add('vr'); view.vr = true; view.setFramed(true); view.background(); recentre = 5; camera.clearViewOffset();
  vrUi = new VrUi({
    view, theme: () => view.theme, modes: MODES, current: () => tab, setMode: (m) => setTab(m), select, built: () => (tab === 'map' ? { on: view.built, toggle: toggleBuilt } : null), hills: () => (view.onMap && tab !== 'list' ? { on: view.hills, toggle: toggleHills } : null), recentre: () => { recentre = 1; }, heading: () => heading, groups: () => (view.onMap && tab !== 'list' ? { on: view.grouping, toggle: toggleGroups } : null),
    tabs: () => { const n = model?.tabs.length ?? 0, cut = (s: string) => (s.length > 18 ? `${s.slice(0, 17)}…` : s); return n ? { text: openTabs.length ? cut(openTabs.map(tabName).join(', ')) : 'Onglet : tous', on: openTabs.length > 0, next: () => { const i = openTabs.length ? openTabs[0] + 1 : 0; setTabs(i < n ? [i] : []); } } : null; },
    time: () => (canTime() ? { on: when.on, text: when.on ? timeText() : '', playing: !!playing, toggle: toggleTime, step: stepTime, play: playTime } : null), exit: () => exitVr(),
    shape: () => (tab === 'graph' ? { text: `Forme : ${SHAPES.find(([d]) => d === view.shape)![1].replace(/ \(.*|canevas, relief /, '')}`, next: () => { const i = SHAPES.findIndex(([d]) => d === view.shape); setShape(SHAPES[(i + 1) % 5][0]); } } : null),
    rows: () => sortedRows(),
    card: (h) => {
      const m = model!; if (view.names) readRow(h);
      if (!view.names) {
        if (h.kind === 'link') return { title: 'Lien', lines: [linkTitle(h.i), linkDate(h.i), HIDE].filter(Boolean) };
        const i = view.selectedNodes(h)[0], q = (h.kind === 'occ' ? [h.i] : m.nodes[i].occs).filter((k) => m.occs[k].kind !== 'property').slice(0, 5); return { title: nameOf(i), lines: [...q.map((k) => formatOcc(m.occs[k], m.timeZone)), HIDE] };
      }
      if (h.kind === 'link') { const l = m.links[h.i]; return { title: l.label || 'Lien', lines: [linkTitle(h.i), linkDate(h.i), grade(l.raw) && `Évaluation : ${grade(l.raw)}`, plain(l.raw.notes)].filter(Boolean) }; }
      const n = m.nodes[view.selectedNodes(h)[0]], o = h.kind === 'occ' ? m.occs[h.i] : null;
      return { title: n.label, lines: [n.tags.join(', '), ...(o ? [o.label, formatOcc(o, m.timeZone)] : []), ...(n.raw.properties ?? []).slice(0, 8).map((p: any) => `${p.key} : ${valueOf(p)}`), ...(o ? [] : n.occs.filter((i) => m.occs[i].kind !== 'property').slice(0, 5).map((i) => `${formatOcc(m.occs[i], m.timeZone)} : ${m.occs[i].label}`)), plain(n.raw.notes)].filter(Boolean) };
    },
  });
  view.scene.add(vrUi.group); if (tab !== 'list') view.home(false); vrUi.refresh();
}
function leftVr() {
  if (!vrUi) return; vrUi.dispose(); view.hover(null); vrUi = null; drawOptions(); stereo?.stop(); stereo = null; simpleOn = false; wake?.release().catch(() => {}); wake = null; view.vr = false; view.setFramed(false); view.background();
  document.body.classList.remove('vr'); camera.position.set(0, 0, 0); camera.quaternion.identity(); dolly.position.set(0, 0, 0); dolly.rotation.y = heading = 0; renderer.setScissorTest(false); renderer.setViewport(0, 0, innerWidth, innerHeight); resize(); view.home(false); drawDetail();
}
function exitVr() { const s = renderer.xr.getSession(); if (s) s.end(); else { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); leftVr(); } }
$('vr').onclick = async () => {
  if (!model) return; $('vrask').hidden = false; const xr = $<HTMLButtonElement>('vrxr'); xr.disabled = true;
  const ok = !!navigator.xr && (await navigator.xr.isSessionSupported('immersive-vr').catch(() => false)); xr.disabled = !ok; xr.hidden = !ok; $('vrsimple').classList.toggle('primary', !ok);
  $('vrnote').textContent = !isSecureContext ? "Cette page n'est pas en HTTPS : le navigateur bloque la VR et le gyroscope." : ok ? 'Si l\'entrée en VR échoue, essaie la vue double simple.' : "Ce navigateur n'annonce pas de VR. La vue double simple marche avec le gyroscope du téléphone.";
};
$('vrcancel').onclick = () => { $('vrask').hidden = true; };
$('vrxr').onclick = async () => {
  try {
    const s = await navigator.xr!.requestSession('immersive-vr', { optionalFeatures: ['local'] });
    s.addEventListener('end', leftVr); renderer.xr.setReferenceSpaceType('local'); await renderer.xr.setSession(s); enterVr();
  } catch (e) { $('vrnote').textContent = `Entrée en VR refusée : ${(e as Error).message}. Essaie la vue double simple.`; }
};
$('vrsimple').onclick = async () => {
  await document.documentElement.requestFullscreen?.().catch(() => {}); await (screen.orientation as any)?.lock?.('landscape').catch(() => {});
  wake = await navigator.wakeLock?.request('screen').catch(() => null) ?? null;
  stereo = new SimpleStereo(renderer); simpleOn = true; stereo.start(); enterVr(); camera.fov = 75; camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  setTimeout(() => { if (simpleOn && !stereo?.tracking) { exitVr(); toast('Aucun gyroscope détecté sur cet appareil.'); } }, 4000);
};
document.addEventListener('fullscreenchange', () => { if (simpleOn && !document.fullscreenElement) leftVr(); });

// ─── Liaison téléphone et PC ─────────────────────────────────
/** Le téléphone mène la vue. Mode, sélection, filtre et réglages se commandent des deux côtés. */
let link: Link | null = null, isPc = true, synced = false, follow = true, lastState = '', lastSent = 0, lastCheck = 0, spaceDue = false, scanner: Scanner | null = null;
let seen: Float32Array | null = null, told = 0; const shared = new Set<string>();
/** Le téléphone relié est dans le Cardboard */
const farVr = () => !!seen && seen[14] > 0;
const following = () => !!link?.open && synced && isPc && follow && tab !== 'list';
const stateNow = () => JSON.stringify({ lake: lakeOn, tab, flat: inVr() || (isPc && farVr()) ? null : view.flat, openTabs, quiet: view.quiet, depth: view.depth, flatDepth: view.flatDepth, scale: view.scale, props: view.props, tiles: view.tiles, spin: view.spin, haze: view.haze, veil, built: view.built, hills: view.hills, grouping: view.grouping, apart: [...view.apart], when, region: view.region, sel: view.selected, q: $<HTMLInputElement>('search').value, f: $<HTMLSelectElement>('filter').value });
async function sendArchive() {
  if (!link?.open || !source) return;
  // Un téléphone ne porte pas autant d'éléments qu'un PC, et les deux doivent montrer les mêmes
  if (lakeOn === 'pc') { synced = false; await setLake('phone'); if (!link?.open || !source) return; }
  synced = false; spaceDue = true; shared.clear(); link.blob(source.file, { name: 'archive', password: source.password, lake: !!lakeOn });
}
let laking = false, wanted = '';
function applyState(text: string) {
  const s = JSON.parse(text), now = JSON.parse(stateNow());
  // Les deux appareils doivent montrer les mêmes éléments avant tout le reste
  if (s.lake !== lakeOn) { wanted = text; if (!laking) { laking = true; setLake(s.lake ? 'phone' : '').finally(() => { laking = false; lastState = ''; if (JSON.parse(wanted).lake === lakeOn) applyState(wanted); }); } return; }
  if (s.q !== now.q || s.f !== now.f) { $<HTMLInputElement>('search').value = s.q; $<HTMLSelectElement>('filter').value = s.f; applyFilter(); }
  if (JSON.stringify(s.when) !== JSON.stringify(now.when) && s.when.b < steps.length) { stopPlay(); when = s.when; view.props = s.props; applyTime(); }
  const layout = (['depth', 'flatDepth', 'scale', 'props', 'grouping', 'apart'] as const).some((k) => String(s[k]) !== String(now[k])); view.grouping = s.grouping; if (s.built !== view.built) view.setBuilt(s.built); if (s.hills !== view.hills) view.setHills(s.hills); view.apart = new Set(s.apart);
  if (JSON.stringify(s.veil) !== JSON.stringify(now.veil)) { veil = s.veil; applyVeil(); }
  if (s.quiet !== view.quiet) view.setQuiet(s.quiet);
  if (String(s.openTabs) !== String(openTabs)) setTabs(s.openTabs, false);
  view.haze = s.haze; view.depth = s.depth; view.flatDepth = s.flatDepth; view.scale = s.scale; view.props = s.props;
  if (s.tiles !== now.tiles) { view.tiles = s.tiles; view.refreshBasemap(); }
  if (JSON.stringify(s.region) !== JSON.stringify(now.region)) view.showRegion(s.region);
  if (s.tab !== now.tab) setTab(s.tab); else if (layout && s.tab !== 'list') view.setMode(view.mode, true, false);
  if (s.flat !== null && now.flat !== null && s.flat !== view.flat) setFlat(s.flat);
  if (JSON.stringify(s.sel) !== JSON.stringify(now.sel)) select(s.sel);
  if (s.spin !== view.spin) toggleSpin();
  drawOptions(); drawStatus(); vrUi?.refresh(); lastState = stateNow();
}
function useLink(l: Link) {
  l.onOpen = () => {
    closeLinkDialog(); synced = false; seen = null; lastState = ''; $('link').setAttribute('aria-pressed', 'true'); dress($('link'), 'monitor-smartphone', 'Relié', 'Relié : voir ou couper la liaison'); if (!isPc) stayAwake();
    toast(isPc ? 'Téléphone relié : cet écran suit ce que tu y fais, avec ou sans VR.' : "PC relié : il suit ce que tu touches ici. La VR reste dans « Réglages ».");
    if (isPc) { if (source) sendArchive(); else l.text({ t: 'want' }); }
  };
  l.onBlob = async (b, head) => {
    if (head.name === 'space') { const a = await b.arrayBuffer(); if (model && a.byteLength === model.nodes.length * 12) view.useArranged(head.key, { p: new Float32Array(a), r: head.r, rings: head.rings, plates: head.plates }); return; }
    synced = false; spaceDue = false; await open(b, head.password, true, head.lake === true); if (!pending && model) { lastState = stateNow(); synced = true; l.text({ t: 'ready' }); }
  };
  l.onText = (m) => {
    if (m.t === 'want') sendArchive();
    else if (m.t === 'ready') { synced = true; lastState = ''; drawOptions(); }
    else if (m.t === 'state' && synced) { if (isPc && performance.now() - lastSent < 300) lastState = ''; else applyState(m.s); }
    else if (m.t === 'aim') { $('aim').textContent = m.text; }
  };
  l.onPose = (p) => { if (p.length === 18) seen = p; else if (p.length === 6) { if (!inVr() && !touch.active) view.pose = [...p]; } else if (p.length === 7) far = { pad: unpackPad(p), t: performance.now() }; };
  l.onClose = () => { if (link !== l) return; link = null; awake?.release().catch(() => {}); awake = null; if (!$('linkcut').hidden) closeLinkDialog(); synced = false; seen = null; stopFollowing(); $('link').setAttribute('aria-pressed', 'false'); dress($('link'), 'monitor-smartphone', 'Lier', 'Lier un téléphone et un PC'); if (l.opened) toast('Liaison coupée.'); if (model) drawOptions(); };
}
const KIND = ['node', 'occ', 'link', 'group'] as const;
let aimSent = '', wasFollowing = false;
function stopFollowing() {
  $('gaze').hidden = $('aim').hidden = true; if (!wasFollowing) return; wasFollowing = false; if (!inVr()) view.setFramed(false);
  if (!inVr()) { camera.position.set(0, 0, 0); camera.quaternion.identity(); resize(); view.home(); }
}
function runLink(now: number, dt: number) {
  if (!link?.open || !synced || !model) { if (wasFollowing) stopFollowing(); return; }
  // L'appareil qui a envoyé le dossier fait foi : deux processeurs n'arrondissent pas pareil
  if (spaceDue) for (const [key, a] of view.arranged) if (!shared.has(key)) { shared.add(key); link.blob(a.p.slice().buffer, { name: 'space', key, r: a.r, rings: a.rings, plates: a.plates }); }
  if (now - lastCheck > 33) { lastCheck = now; const s = stateNow(); if (s !== lastState) { lastState = s; lastSent = performance.now(); link.text({ t: 'state', s }); } }
  if (!isPc) {
    if (now - told < 15) return; told = now;
    const p = camera.getWorldPosition(new THREE.Vector3()), q = camera.getWorldQuaternion(new THREE.Quaternion()), h = view.hovered;
    link.pose(new Float32Array([...p.toArray(), ...q.toArray(), ...view.pose, vrUi?.dwell.progress ?? 0, inVr() ? 1 : 0, h ? KIND.indexOf(h.kind) : -1, h?.i ?? 0, Math.tan((camera.fov * Math.PI) / 360) * Math.min(1, camera.aspect)]));
    const aim = vrUi?.aim ?? ''; if (aim !== aimSent) { aimSent = aim; link.text({ t: 'aim', text: aim }); }
    return;
  }
  if (!following() || !seen) { if (wasFollowing) stopFollowing(); return; }
  wasFollowing = true; if (farVr() && view.flat) setFlat(false); view.setFramed(farVr());
  // La main est ici : on envoie la vue au lieu de la suivre
  if (now < mine && !farVr()) { if (now - told > 15) { told = now; link.pose(new Float32Array(view.pose)); } return; }
  // Entre deux envois, on rejoint la dernière pose en douceur pour gommer les à-coups du réseau
  const s = seen, k = 1 - Math.exp(-dt / 35), vr = s[14] > 0;
  camera.position.lerp(new THREE.Vector3(s[0], s[1], s[2]), k); camera.quaternion.slerp(new THREE.Quaternion(s[3], s[4], s[5], s[6]), k);
  const a = view.pose; view.pose = a.map((v, i) => { let to = s[7 + i]; if (i === 3) to = v + Math.atan2(Math.sin(to - v), Math.cos(to - v)); return Math.abs(to - v) > 1.5 ? to : v + (to - v) * k; });
  view.hover(s[15] >= 0 ? { kind: KIND[s[15]], i: s[16] } : null);
  $('gaze').hidden = !vr; $('aim').hidden = !vr || !$('aim').textContent;
  // Hors VR, l'écran montre au moins le carré que voit le téléphone, sans la déformation d'un écran étroit
  camera.fov = vr ? 50 : Math.min(75, Math.max(50, (Math.atan(s[17]) * 360) / Math.PI));
  offset(); if (!vr) return; camera.updateMatrixWorld();
  placeGaze(s[13]);
}

function closeLinkDialog() { $('linkask').hidden = true; scanner?.close(); scanner = null; if (link && !link.opened) { const l = link; link = null; l.close(); } }
/** Étape affichée : `null` hors du parcours du téléphone */
function linkStep(k: number | null) { $('steps').hidden = k === null; [...$('steps').children].forEach((e, i) => { e.className = i < k! ? 'done' : i === k ? 'now' : ''; }); }
function linkDialog() {
  closeLinkDialog(); openSheet(false); $('linkask').hidden = false; linkStep(null);
  for (const id of ['roles', 'pair', 'bytext', 'qr', 'scan', 'finder', 'linkcut', 'swap']) $(id).hidden = true; ($('bytext') as HTMLDetailsElement).open = false;
  $<HTMLTextAreaElement>('mycode').value = $<HTMLTextAreaElement>('yourcode').value = '';
}
function askLink() {
  linkDialog();
  if (link?.open) {
    $('linkcut').hidden = false; if (!isPc) linkStep(2);
    $('linktext').textContent = isPc ? 'Téléphone relié. Cet écran suit sa vue, et tu peux aussi agir ici. « Suivre le téléphone » détache la vue sans couper.' : "Ce que tu touches ici s'affiche sur l'écran du PC. Garde cette page ouverte.";
    return;
  }
  // Un téléphone n'a qu'un rôle probable : on va droit à la caméra
  if (phone && fingers) { asPhone(); return; }
  $('linktext').textContent = "Les deux appareils doivent être sur le même réseau Wi-Fi. La liaison est directe et chiffrée, le dossier ne passe par aucun serveur. Le casque VR n'est pas nécessaire."; $('roles').hidden = false;
  $('aspc').classList.toggle('primary', !fingers); $('asphone').classList.toggle('primary', fingers); $('roles').prepend($(fingers ? 'asphone' : 'aspc'));
}
$('link').onclick = $('link0').onclick = askLink;
$('linkcancel').onclick = closeLinkDialog; $('linkcut').onclick = () => { closeLinkDialog(); link?.close(); }; $('swap').onclick = () => { closeLinkDialog(); asPc(); };
$('copycode').onclick = async () => { const t = $<HTMLTextAreaElement>('mycode'); try { await navigator.clipboard.writeText(t.value); toast('Code copié.'); } catch { t.focus(); t.select(); } };
/** Un téléphone qui s'endort couperait la liaison */
let awake: WakeLockSentinel | null = null;
async function stayAwake() { if (link?.open && !isPc && document.visibilityState === 'visible' && (!awake || awake.released)) awake = await navigator.wakeLock?.request('screen').catch(() => null) ?? null; }
document.addEventListener('visibilitychange', stayAwake);
async function startCamera(back: boolean) {
  const s = new Scanner($<HTMLVideoElement>('scan')); scanner = s;
  try { await s.open(back); if (scanner !== s) { s.close(); return null; } $('scan').hidden = $('finder').hidden = false; $('finder').classList.toggle('mirror', !back); return s; } catch { scanner = null; ($('bytext') as HTMLDetailsElement).open = true; return null; }
}
const showCode = (code: string, url = false) => { drawQr($<HTMLCanvasElement>('qr'), url && location.protocol === 'https:' ? `${location.origin}${location.pathname}#${code}` : code); $('qr').hidden = false; $<HTMLTextAreaElement>('mycode').value = code; };
/** PC : montre son code, puis lit celui du téléphone avec la webcam */
async function asPc() {
  linkDialog(); isPc = true; follow = true; stopHands(); $('pair').hidden = $('bytext').hidden = false; $('linktext').textContent = 'Préparation du code.';
  const cam = await startCamera(false); if ($('linkask').hidden) return;
  const l = (link = new Link()); useLink(l); showCode(await l.offer(), true);
  $('linktext').textContent = cam ? "Sur le téléphone : ouvre ZN3D, touche « Lier », puis vise ce code. Présente ensuite à la webcam le code que le téléphone affiche." : "Pas de webcam disponible : échange les codes en texte.";
  let done = false; const got = async (c: string) => { if (done) return; done = true; $('linktext').textContent = 'Connexion.'; try { await l.accept(c); setTimeout(() => { if (link === l && !l.open) $('linktext').textContent = "Pas de réponse du téléphone. Vérifie que les deux appareils sont sur le même Wi-Fi et que ce réseau les laisse communiquer, puis recommence."; }, 12000); } catch (e) { done = false; $('linktext').textContent = (e as Error).message; } };
  cam?.read('answer', got); $('yourcode').oninput = () => { const v = $<HTMLTextAreaElement>('yourcode').value; if (v.includes('|a|')) got(v); };
}
$('aspc').onclick = asPc;
/** Téléphone : lit le code du PC, puis montre sa réponse */
async function asPhone(code?: string) {
  linkDialog(); isPc = false; $('pair').hidden = $('bytext').hidden = $('swap').hidden = false; linkStep(0); $('linktext').textContent = 'Sur le PC, ouvre ZN3D et touche « Lier », puis vise le code affiché. Même Wi-Fi des deux côtés.';
  const l = (link = new Link()); useLink(l); let done = false;
  const got = async (c: string) => {
    if (done) return; done = true;
    try { const reply = await l.answer(c); scanner?.close(); scanner = null; $('scan').hidden = $('finder').hidden = $('swap').hidden = true; linkStep(1); showCode(reply); $('linktext').textContent = 'Présente ce code à la webcam du PC, écran bien lumineux, à une vingtaine de centimètres.'; }
    catch (e) { done = false; $('linktext').textContent = `Code refusé : ${(e as Error).message}`; }
  };
  $('yourcode').oninput = () => { const v = $<HTMLTextAreaElement>('yourcode').value; if (v.includes('|o|')) got(v); };
  if (code) { got(code); return; }
  const cam = await startCamera(true); if (cam) cam.read('offer', got); else $('linktext').textContent = isSecureContext ? "La caméra n'est pas accessible : échange les codes en texte." : "Cette page n'est pas en HTTPS, la caméra est bloquée : échange les codes en texte.";
}
$('asphone').onclick = () => asPhone();
// Code du PC lu par l'appareil photo du téléphone : la page s'ouvre avec le code après le #
if (location.hash.includes('ZN3D1')) { const c = location.hash.slice(1); history.replaceState(null, '', location.pathname + location.search); asPhone(c); }

// ─── Fermer du pouce ─────────────────────────────────────────
/** Ce qui est ouvert, du dessus vers le dessous */
const layers = (): (() => void)[] => [
  ...(!$('linkask').hidden ? [closeLinkDialog] : []), ...(!$('vrask').hidden ? [() => { $('vrask').hidden = true; }] : []),
  ...(document.body.classList.contains('sheeted') ? [() => openSheet(false)] : []), ...(document.body.classList.contains('finding') ? [() => { document.body.classList.remove('finding'); }] : []), ...(!$('detail').hidden ? [() => select(null)] : []),
];
$('shade').onclick = () => layers()[0]?.();
/** Tirer une fenêtre vers le bas la ferme */
for (const g of document.querySelectorAll<HTMLElement>('.pull')) {
  const box = g.parentElement!; let y = 0, t = 0, on = false; const shut = () => (box.id === 'sheet' ? openSheet(false) : box.id === 'vrask' ? $('vrcancel').click() : closeLinkDialog());
  g.onpointerdown = (e) => { on = true; y = e.clientY; t = e.timeStamp; g.setPointerCapture(e.pointerId); };
  g.onpointermove = (e) => { if (on) box.style.transform = `translateY(${Math.max(0, e.clientY - y)}px)`; };
  g.onpointerup = g.onpointercancel = (e) => { if (!on) return; on = false; const d = e.clientY - y; box.style.transform = ''; if (e.type === 'pointerup' && (d > 90 || d / Math.max(1, e.timeStamp - t) > 0.5 || Math.abs(d) < 5)) shut(); };
  g.onclick = (e) => { if (e.detail === 0) shut(); };
}
// Retour d'Android : ferme ce qui est ouvert avant de quitter la page, et avec elle le dossier
const guard = () => { if (fingers && history.state !== 'zn3d') history.pushState('zn3d', ''); };
addEventListener('pointerup', () => { if (layers().length) guard(); });
addEventListener('popstate', () => { const top = layers()[0]; if (top) { top(); guard(); } });

// ─── Manette ─────────────────────────────────────────────────
/** Manette branchée sur l'autre appareil, reçue par la liaison */
let far: { pad: Pad; t: number } | null = null, padSeen = -1e9, padAim = false;
let turning = 0;
const edges = new PadEdges(), Y = new THREE.Vector3(0, 1, 0);
addEventListener('gamepadconnected', () => toast('Manette reconnue. Stick gauche : avancer. Stick droit : tourner et monter. Gâchettes : zoomer. A : choisir.'));
/** Tourne la personne sur elle-même, sans déplacer sa tête */
function turnHead(a: number) {
  const head = camera.getWorldPosition(new THREE.Vector3()); heading += a; dolly.rotation.y += a; dolly.position.sub(head).applyAxisAngle(Y, a).add(head); dolly.updateMatrixWorld(true);
}
function runPad(now: number, dt: number) {
  let p = readPad(renderer.xr.getSession());
  // Les manettes d'un casque sont toujours présentes : au repos, elles laissent la place à celle de l'autre appareil
  if (p && far && now - far.t < 300 && !(p.lx || p.ly || p.rx || p.ry || p.lt || p.rt || p.mask)) p = null;
  // Le PC suit le téléphone : sa manette conduit la personne en VR
  if (p && following()) { link!.pose(packPad(p)); p = null; }
  if (!p && far && now - far.t < 300) p = far.pad;
  if (p && model) {
    const s = dt / 1000, free = tab !== 'list', q = camera.getWorldQuaternion(new THREE.Quaternion()), used = p.lx || p.ly || p.rx || p.ry || p.lt > 0.05 || p.rt > 0.05 || p.mask;
    if (used) padSeen = now;
    if (free && (p.lx || p.ly)) if (view.open) view.panMap(-p.lx * 1.6 * s, p.ly * 1.6 * s); else view.walk(new THREE.Vector3(p.lx, 0, p.ly).applyQuaternion(q).multiplyScalar(1.4 * s));
    if (!inVr() && free && p.rx) view.rotate(-p.rx * 1.6 * s, 0);
    if (free && p.ry) { if (inVr()) view.walk(new THREE.Vector3(0, -p.ry * 0.9 * s, 0)); else view.rotate(0, p.ry * 1.2 * s); }
    const z = p.rt - p.lt;
    if (free && Math.abs(z) > 0.05) { const ray = new THREE.Ray(camera.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(0, 0, -1).applyQuaternion(q)), k = Math.exp(z * 1.3 * s); if (view.onMap) view.zoomMap(k, ray); else view.zoomAt(k, ray); }
    for (const b of edges.pressed(p)) {
      if (b === 'a') { if (vrUi) vrUi.press(); else if (free) select(sameHit(view.hovered, view.selected) ? null : view.hovered); }
      else if (b === 'b') select(null);
      else if (b === 'x') toggleSpin();
      else if (b === 'menu') vrUi?.toggleMenu();
      else if (b === 'left' || b === 'right') { if (when.on) stepTime(b === 'right' ? 1 : -1); }
      else if (b === 'y') { select(null); view.overview(); if (inVr()) recentre = 1; }
      else { const i = MODES.findIndex((m) => m.id === tab); setTab(MODES[(i + (b === 'rb' ? 1 : -1) + MODES.length) % MODES.length].id); }
      vrUi?.refresh();
    }
  }
  turning = inVr() ? glide(turning, p?.rx ?? 0, dt) : 0; if (turning) turnHead(-turning * 1.25 * (dt / 1000));
  // À l'écran, une mire au centre remplace la souris tant que la manette sert
  const aim = !!model && !inVr() && !following() && tab !== 'list' && now - padSeen < 8000;
  if (aim) { camera.updateMatrixWorld(); placeGaze(0); view.hover(view.pick(new THREE.Ray(camera.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(0, 0, -1).applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()))), 0.03, false)); $('gaze').hidden = false; }
  else if (padAim && !following()) { $('gaze').hidden = true; view.hover(null); }
  padAim = aim;
}
/** Pose la mire là où regarde la caméra, même quand un panneau décale la vue */
function placeGaze(progress: number) {
  const c = new THREE.Vector3(0, 0, -1).applyMatrix4(camera.matrixWorld).project(camera);
  $('gaze').style.transform = `translate(${((c.x + 1) / 2) * innerWidth}px,${((1 - c.y) / 2) * innerHeight}px)`; $('gaze').style.setProperty('--p', String(progress));
}

// ─── Boucle ──────────────────────────────────────────────────
renderer.xr.enabled = true;
let last = 0;
function frame(now: number) {
  const dt = Math.max(0, Math.min(100, now - last)); last = now; view.hold = mouse.active || touch.active || !!fist || !!frameHands.lock || !!loneHand.lock || !!thumb; if (model) view.step(dt);
  if (hands && !inVr()) readHands(now);
  runPad(now, dt); runLink(now, dt);
  if (stereo) { stereo.pose(camera); camera.fov = 75; camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
  camera.updateMatrixWorld();
  if (renderer.xr.isPresenting) renderer.xr.updateCamera(camera);
  // Les premières poses d'une session ne sont pas fiables : on attend quelques images
  if (inVr() && recentre && !--recentre) { faceHead(); if (renderer.xr.isPresenting) renderer.xr.updateCamera(camera); else camera.updateMatrixWorld(true); }
  if (model) { vrUi?.update(camera, now); view.labels(camera, now, inVr() ? 0.036 : (20 / innerHeight) * 2 * Math.tan((camera.fov * Math.PI) / 360)); }
  if (stereo) stereo.render(view.scene, camera); else renderer.render(view.scene, camera);
}
addEventListener('resize', resize); applyVeil(); applyTheme(); resize(); renderer.setAnimationLoop(frame);
// Pour les essais automatisés
(window as any).zn3d = { view, posture, ray: (x: number, y: number) => { caster.setFromCamera(ndc(x, y), camera); return caster.ray; }, get card() { return card; }, get link() { return { open: !!link?.open, synced, following: following(), wasFollowing }; }, open, setTab, select, frame, get model() { return model; }, get vr() { return vrUi; }, get hands() { return hands; }, get heading() { return heading; }, camera, renderer };
