import { strToU8, zlibSync } from 'fflate';
import { PbfWriter } from 'pbf';
import { fold, grade, paintTile } from '../src/vector';
import { describe, expect, it } from 'vitest';
import { Frame, HandReader, Lone, clearL, Manipulator, posture, type Pt } from '../src/gestures';
import { sample } from '../src/handview';
import { Dwell, orientation } from '../src/vr';
import { clipUnit } from '../src/basemap';
import { formatDate, parseDate, buildModel, findMeetings } from '../src/model';
import { computeLayout, regionOf, allGeo } from '../src/layout';
import { arrange, circle, communities, graphOf, ranks } from '../src/arrange';
import { exampleJson } from '../src/exemple';
import { exaggeration } from '../src/terrain';
import { assemble, cover, half, readHeights, readPng } from '../src/heights';
import * as THREE from 'three';

/** Main ouverte ou pincée, centrée en (cx, cy) */
function hand(cx: number, cy: number, pinch: boolean, open = true): Pt[] {
  const p: Pt[] = Array.from({ length: 21 }, () => ({ x: cx, y: cy }));
  p[0] = { x: cx, y: cy + 0.2 }; p[5] = { x: cx - 0.04, y: cy }; p[9] = { x: cx, y: cy };
  for (const [tip, mid, dx] of [[8, 6, -0.05], [12, 10, 0], [16, 14, 0.04], [20, 18, 0.08]]) { p[mid] = { x: cx + dx, y: cy - 0.05 }; p[tip] = { x: cx + dx, y: cy + (open ? -0.2 : 0.05) }; }
  p[4] = pinch ? { ...p[8] } : { x: cx - 0.25, y: cy + 0.05 };
  return p;
}
describe('mains', () => {
  const kinds = ['open', 'pinch', 'fist', 'frame'] as const;
  const play = (r: HandReader, f: (i: number) => Pt[], n: number, t0 = 0) => Array.from({ length: n }, (_, i) => r.read([{ pts: f(i) }], t0 + 33 * i, 1.33));
  it('chaque posture est reconnue, même penchée, petite et bruitée', () => {
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
    for (const k of kinds) { let bad = 0; for (let n = 0; n < 400; n++) { const a = rnd() * 0.6, c = Math.cos(a), s = Math.sin(a), z = 0.2 + Math.abs(rnd()); const p = sample(k).map((q) => ({ x: (q.x * c - q.y * s + rnd() * 2) * z, y: (q.x * s + q.y * c + rnd() * 2) * z })); const got = posture(p); if (got !== k) { bad++; expect(got).toBe('none'); } } expect(bad / 400).toBeLessThan(0.12); }
  });
  it('une image isolée ne déclenche rien, une posture tenue déclenche une fois', () => {
    const seq = (ks: (typeof kinds)[number][]) => { const r = new HandReader(); return ks.map((k, i) => r.read([{ pts: sample(k).map((q) => ({ x: 0.3 + q.x / 300, y: 0.3 + q.y / 300 })) }], 33 * i, 1).hands[0]).filter((h) => h.began).map((h) => h.pose); };
    expect(seq(['open', 'pinch', 'open', 'open'])).toEqual([]); expect(seq(['open', 'pinch', 'pinch', 'pinch', 'open', 'open'])).toEqual(['pinch']);
    // Du poing à la pince sans rouvrir : le poing se termine, la pince ne part pas dans la foulée
    expect(seq(['fist', 'fist', 'fist', 'pinch', 'pinch', 'pinch', 'pinch'])).toEqual(['fist']);
  });
  it('pince relevée sur la capture réelle, profondeur fausse comprise', () => {
    // Points lus sur la main dessinée ; pouce et index se touchent à l'image, mais la profondeur les sépare
    const xy = [[822, 414], [790, 395], [765, 360], [738, 325], [715, 292], [773, 321], [748, 300], [732, 292], [722, 298], [795, 304], [785, 270], [765, 248], [745, 233], [820, 305], [818, 272], [805, 245], [785, 222], [849, 307], [858, 280], [861, 255], [859, 230]];
    const p = xy.map(([x, y]) => ({ x, y })), deep = p.map((q, i) => ({ ...q, z: i === 4 ? 45 : i === 8 ? -20 : 0 })); expect(posture(deep, 'none', p)).toBe('pinch');
  });
  it('un L ne compte que si les deux mains en font un', () => {
    const at = (k: 'open' | 'frame', x: number) => ({ pts: sample(k).map((q) => ({ x: x + q.x / 400, y: 0.3 + q.y / 300 })) }), last = (l: ReturnType<typeof at>[]) => { const r = new HandReader(); let o; for (let i = 0; i < 5; i++) o = r.read(l, 33 * i, 1); return o!.hands.map((h) => h.pose); };
    expect(last([at('frame', 0.2)])).toEqual(['none']); expect(last([at('frame', 0.1), at('open', 0.6)])).toEqual(['none', 'open']); expect(last([at('frame', 0.1), at('frame', 0.6)])).toEqual(['frame', 'frame']);
  });
  it('mode 1 main : le L seul compte, mais pas une pince en train de se fermer', () => {
    const at = (k: 'open' | 'frame' | 'pinch', x = 0.4) => sample(k).map((q) => ({ x: x + q.x / 400, y: 0.3 + q.y / 300 })), mix = (u: Pt[], v: Pt[], k: number) => u.map((q, i) => ({ x: q.x + (v[i].x - q.x) * k, y: q.y + (v[i].y - q.y) * k }));
    const run = (seq: Pt[][]) => { const r = new HandReader(); r.solo = true; return seq.map((p, i) => r.read([{ pts: p }], 33 * i, 1).hands[0]).filter((h) => h.began).map((h) => h.pose); };
    expect(run(Array(12).fill(at('frame')))).toEqual(['frame']); expect(run(Array(4).fill(at('frame')))).toEqual([]);
    // Fermer la main vers la pince, doigts repliés ou non, en 6 à 20 images
    for (const from of [at('open'), at('frame')]) for (const n of [6, 12, 20]) { const s = run([...Array(3).fill(at('open')), ...Array.from({ length: n }, (_, i) => mix(from, at('pinch'), i / n)), ...Array(6).fill(at('pinch'))]); expect(s[s.length - 1]).toBe('pinch'); }
    expect(clearL(sample('frame'))).toBe(true); expect(clearL(sample('pinch'))).toBe(false);
  });
  it('mode 1 main : zoomer et tourner ne se mélangent pas, main tremblante', () => {
    let seed = 5; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * 0.01;
    const f = new Lone(); let t = 0, x = 0, y = 0; const go = (n: number, dx: number, dy: number) => { const got = { zoom: 0, turn: 0, k: 1, a: 0 }; for (let i = 0; i < n; i++) { x += dx; y += dy; const g = f.update({ x: x + rnd(), y: y + rnd() }, (t += 33)); if (g) got[g.kind]++; if (g?.kind === 'zoom') got.k *= g.k; if (g?.kind === 'turn') got.a += g.dx; } return got; };
    const up = go(20, 0.004, 0.025); expect(up.turn).toBe(0); expect(up.k).toBeGreaterThan(1.8);
    const side = go(25, 0.025, 0.003); expect(side.turn).toBeGreaterThan(14); expect(side.a).toBeGreaterThan(0.35);
    const still = go(40, 0, 0); expect(still.k).toBeGreaterThan(0.95); expect(still.k).toBeLessThan(1.05); expect(go(20, 0, -0.025).k).toBeLessThan(0.6);
  });
  it('balayage dans les deux sens, une seule fois, même avec des images floues', () => {
    for (const s of [1, -1] as const) for (const blur of [false, true]) { const got = play(new HandReader(), (i) => hand(0.5 + s * (i * 0.055 - 0.2), 0.5, false, !(blur && i > 2 && i < 6)), 9).map((q) => q.swipe).filter(Boolean); if (!blur) expect(got).toEqual([s]); else expect(got.length).toBeLessThan(2); }
  });
  it('déplacement lent ou poing fermé : pas de balayage', () => {
    expect(play(new HandReader(), (i) => hand(0.2 + i * 0.012, 0.5, false), 40).some((q) => q.swipe)).toBe(false);
    expect(play(new HandReader(), (i) => hand(0.3 + i * 0.055, 0.5, false, false), 9).some((q) => q.swipe)).toBe(false);
  });
  it('cadre : zoom, volant, déplacement, avec des mains qui tremblent, et passage de l\'un à l\'autre sans pause', () => {
    let seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * 0.012;
    const f = new Frame(); let t = 0, d = 0.8, x = 0, w = 0; const go = (n: number, dd: number, dx: number, dw: number) => { const got: Record<string, number> = {}; let twist = 0, k = 1; for (let i = 0; i < n; i++) { d += dd; x += dx; w += dw; const c = (Math.cos(w) * d) / 2, s = (Math.sin(w) * d) / 2, g = f.update({ x: x - c + rnd(), y: -s + rnd() }, { x: x + c + rnd(), y: s + rnd() }, (t += 40)); if (g) got[g.kind] = (got[g.kind] ?? 0) + 1; if (g?.kind === 'turn') twist += g.twist; if (g?.kind === 'zoom') k *= g.k; } return { got, twist, k }; };
    const z = go(20, 0.03, 0, 0); expect(z.got.turn).toBeUndefined(); expect(z.k).toBeGreaterThan(1.3);
    const v = go(25, 0, 0, 0.04); expect(v.got.turn).toBeGreaterThan(15); expect(v.twist).toBeGreaterThan(0.6);
    const m = go(25, 0, 0.03, 0); expect(m.got.zoom ?? 0).toBeLessThan(3); expect(m.got.turn).toBeGreaterThan(20);
    const back = go(25, -0.03, 0, 0); expect(back.got.zoom).toBeGreaterThan(15);
  });
});
it('clic, rotation, zoom à deux', () => {
  const log: string[] = []; const m = new Manipulator({ rotate: () => log.push('rot'), pan: () => {}, zoom: (k) => log.push(k > 1 ? 'in' : 'out'), click: () => log.push('clic') });
  m.down('a', 0, 0, 0); m.up('a', 100); m.down('a', 0, 0, 0); m.move('a', 0.2, 0); m.up('a', 100);
  m.down('a', 0, 0, 0); m.down('b', 0.3, 0, 0); m.move('b', 0.6, 0); m.up('a', 1); m.up('b', 1);
  expect(log).toEqual(['clic', 'rot', 'in']);
});
it('deux doigts sur une carte : incliner, ou zoomer, jamais les deux', () => {
  const run = (path: (k: number) => [number, number, number, number]) => {
    const log = new Set<string>(); let tilt = 0; const m = new Manipulator({ rotate: () => log.add('rot'), pan: () => log.add('pan'), zoom: () => log.add('zoom'), click: () => log.add('clic'), twist: () => log.add('twist'), canTilt: () => true, tilt: (d) => { log.add('tilt'); tilt += d; } });
    const [a, b, c, d] = path(0); m.down('a', a, b, 0, true); m.down('b', c, d, 0, true);
    for (let i = 1; i <= 20; i++) { const [x, y, z, w] = path(i / 20); m.move('a', x, y); m.move('b', z, w); } m.up('a', 9); m.up('b', 9); return { log: [...log], tilt };
  };
  const up = run((k) => [-0.2, k * 0.4, 0.2, k * 0.36]); expect(up.log).toEqual(['tilt']); expect(up.tilt).toBeGreaterThan(0.3); expect(up.tilt).toBeLessThan(0.4);
  expect(run((k) => [-0.2 - k * 0.2, 0, 0.2 + k * 0.2, 0]).log).not.toContain('tilt'); expect(run((k) => [0, -0.2 - k * 0.2, 0, 0.2 + k * 0.2]).log).toContain('zoom'); expect(run((k) => [k * 0.4, 0, 0.3 + k * 0.4, 0]).log).toContain('pan');
});
describe('regard', () => {
  it('valide une fois après le délai', () => { const d = new Dwell(); let n = 0; for (let t = 0; t <= 5000; t += 50) if (d.update('x', t)) n++; expect(n).toBe(1); });
  it('annule si le regard part', () => { const d = new Dwell(); for (let t = 0; t < 1400; t += 50) d.update('x', t); for (let t = 1400; t < 1700; t += 50) d.update(null, t); expect(d.progress).toBe(0); expect(d.update('x', 1750)).toBe(false); expect(d.update('x', 2000)).toBe(false); });
  it('tolère un clignement bref', () => { const d = new Dwell(); let ok = false; for (let t = 0; t <= 1600; t += 50) ok = d.update(t === 700 ? null : 'x', t) || ok; expect(ok).toBe(true); });
  it("téléphone tenu en paysage : regard à l'horizon", () => {
    // Paysage : gamma = -90, l'écran face au visage
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(orientation(0, 0, -90, 90)); expect(Math.abs(f.y)).toBeLessThan(1e-6);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(orientation(0, 0, -90, 90)); expect(up.y).toBeCloseTo(1);
  });
});
it('dates dans la zone du dossier', () => {
  const t = parseDate('1984-03-17', 'Europe/Paris')!; expect(new Date(t).toISOString()).toBe('1984-03-16T23:00:00.000Z'); expect(formatDate(t, 'day', 'Europe/Paris')).toBe('17 mars 1984');
  expect(parseDate('n/a', 'Europe/Paris')).toBeNull();
});
it('découpe au bord', () => { expect(clipUnit(-2, 0, 2, 0)).toEqual([-1, 0, 1, 0]); expect(clipUnit(2, 2, 3, 3)).toBeNull(); });

const dossier = (elements: any[], links: any[] = []) => buildModel({ json: { timeZone: 'Europe/Paris', elements, links }, has: () => false, file: async () => { throw new Error('absent'); }, stream: async () => { throw new Error('absent'); } });
const at = (id: string, lat: number, date: string) => ({ id, label: id, position: { x: 0, y: 0 }, events: [{ date, label: 'vu', geo: { type: 'point', lat, lng: 2 } }] });
it('proximités : même lieu et même moment seulement', () => {
  expect(findMeetings(dossier([at('a', 47, '2026-01-01T10:00:00Z'), at('b', 47.001, '2026-01-01T10:30:00Z'), at('c', 47, '2026-01-01T15:00:00Z'), at('d', 48, '2026-01-01T10:00:00Z')])).length).toBe(1);
});
it('groupes relatifs, liens orphelins, dossier pauvre', () => {
  const m = dossier([{ id: 'g', isGroup: true, position: { x: 100, y: 0 } }, { id: 'a', parentGroupId: 'g', position: { x: 10, y: 0 } }, { id: 'z' }], [{ id: 'l', fromId: 'a', toId: 'absent' }]);
  expect(m.nodes.map((n) => n.id)).toEqual(['a', 'z']); expect(m.nodes[0].x).toBe(110 + 28); expect(m.lostLinks).toBe(1);
  for (const mode of ['graph', 'map', 'time', 'cube'] as const) for (const scale of ['real', 'order'] as const) {
    const l = computeLayout(m, mode, { depth: 'date', scale, props: true, region: regionOf(allGeo(m)) });
    for (const a of [l.node, l.occ, l.link, l.nodeR]) expect([...a].every(Number.isFinite)).toBe(true);
    if (mode !== 'graph') expect(l.empty).toBe(true);
  }
});
it('la main dessinée se ferme sur le curseur', async () => {
  const { onScreen } = await import('../src/handview'); const r = new HandReader();
  for (const pinch of [false, true]) { const h = r.read([{ pts: hand(0.4, 0.5, pinch) }], pinch ? 66 : 33, 1.33).hands[0], p = onScreen(h, 1000, 600); expect((p[4].x + p[8].x) / 2).toBeCloseTo(h.x * 1000); expect((p[4].y + p[8].y) / 2).toBeCloseTo(h.y * 600); }
  expect(r.read([{ pts: hand(0.05, 0.5, false) }], 99, 1.33).hands[0].outside).toBe(true);
});
describe('volume', () => {
  const chain = (n: number) => dossier(Array.from({ length: n }, (_, i) => ({ id: `e${i}`, position: { x: (i % 7) * 200, y: Math.floor(i / 7) * 150 } })), Array.from({ length: n - 1 }, (_, i) => ({ id: `l${i}`, fromId: `e${i + 1}`, toId: `e${Math.floor(i / 3)}` })));
  it('occupe les trois axes, reste reproductible et rapproche les éléments liés', async () => {
    const { spaceLayout } = await import('../src/space'); const m = chain(40), a = (await spaceLayout(m))!, b = (await spaceLayout(m))!;
    expect([...a]).toEqual([...b]);
    const sd = [0, 1, 2].map((k) => Math.sqrt(m.nodes.reduce((s, _, i) => s + a[i * 3 + k] ** 2, 0) / 40)); expect(Math.min(...sd) / Math.max(...sd)).toBeGreaterThan(0.5);
    const d = (i: number, j: number) => Math.hypot(a[i * 3] - a[j * 3], a[i * 3 + 1] - a[j * 3 + 1], a[i * 3 + 2] - a[j * 3 + 2]);
    let all = 0, n = 0; for (let i = 0; i < 40; i++) for (let j = 0; j < i; j++) { all += d(i, j); n++; }
    expect(m.links.reduce((s, l) => s + d(l.a, l.b), 0) / m.links.length).toBeLessThan((all / n) * 0.7);
  });
  it('un ou deux éléments, un lien sur soi-même', async () => {
    const { spaceLayout } = await import('../src/space');
    for (const m of [dossier([{ id: 'a' }], [{ id: 'l', fromId: 'a', toId: 'a' }]), dossier([{ id: 'a' }, { id: 'b' }])]) expect([...(await spaceLayout(m))!].every(Number.isFinite)).toBe(true);
  });
});
it('écarte les objets superposés sans les envoyer loin', async () => {
  const { spread } = await import('../src/layout'); const N = 40, p = new Float32Array(N * 3); for (let i = 0; i < N; i++) { p[i * 3] = (i % 4) * 0.01; p[i * 3 + 2] = (i % 3) * 0.01; }
  spread(p, Array.from({ length: N }, (_, i) => i), 0.09); let min = 9, max = 0;
  for (let i = 0; i < N; i++) { max = Math.max(max, Math.hypot(p[i * 3], p[i * 3 + 2])); for (let j = 0; j < i; j++) min = Math.min(min, Math.hypot(p[i * 3] - p[j * 3], p[i * 3 + 2] - p[j * 3 + 2])); }
  expect(min).toBeGreaterThan(0.08); expect(max).toBeLessThan(0.5);
});
it("réduit une description WebRTC à un code court, et refuse le reste", async () => {
  const { pack, unpack } = await import('../src/link'); const print = Array.from({ length: 32 }, (_, i) => (i * 7).toString(16).padStart(2, '0').slice(-2).toUpperCase()).join(':');
  const code = pack('offer', `a=ice-ufrag:Ab+/\r\na=ice-pwd:0123456789abcdefghijklmn\r\na=fingerprint:sha-256 ${print}\r\na=candidate:1 1 udp 2113937151 192.168.1.20 50000 typ host\r\na=candidate:2 1 tcp 1 192.168.1.20 9 typ host\r\n`);
  expect(code.length).toBeLessThan(130); const d = unpack(`https://exemple.fr/#${code}`)!;
  expect(d.type).toBe('offer'); expect(d.sdp).toContain(print); expect(d.sdp).toContain('192.168.1.20 50000'); expect(d.sdp).not.toContain('tcp');
  expect(unpack('https://exemple.fr')).toBeNull(); expect(unpack('ZN3D1|o|ab\r\na=x|y|z')).toBeNull();
});
it('découpe le temps comme ZeroNeurone', async () => {
  const { slice, stepsOf } = await import('../src/when'); const { clipZone } = await import('../src/basemap');
  const ev = (id: string, date?: string, dateEnd?: string) => ({ id, label: id, events: date ? [{ id: id + 'e', label: 'f', date, dateEnd }] : [] });
  const m = buildModel({ json: { timeZone: 'Europe/Paris', elements: [ev('a', '2020-01-01'), ev('b', '2020-03-01', '2020-05-01'), ev('c'), { ...ev('d'), date: '2021-01-01' }, ev('e')], links: [{ id: 'l', fromId: 'c', toId: 'a', date: '2020-04-01' }, { id: 'o', fromId: 'e', toId: 'e', dateRange: { start: '2020-04-15' } }] }, file: () => null } as any);
  const s = stepsOf(m, false); expect(s.length).toBe(5);
  const at = (kind: any, a: number, b: number) => [...slice(m, s, { on: true, kind, a, b, undated: true }, false).node].join('');
  expect(at('until', 0, 0)).toBe('10020'); expect(at('at', 0, 2)).toBe('11120'); expect(at('span', 3, 4)).toBe('01021'); expect(at('at', 0, 4)).toBe('01021');
  const z = clipZone([[-3, -3], [3, -3], [3, 3], [-3, 3]], 1.7, 1); expect(Math.max(...z.map((p) => p[0]))).toBeCloseTo(1.7); expect(Math.max(...z.map((p) => p[1]))).toBeCloseTo(1); expect(clipZone([[5, 5], [6, 5], [6, 6]], 1.7, 1)).toHaveLength(0);
});
it('allume pendant les périodes, éteint entre deux', async () => {
  const { slice, stepsOf } = await import('../src/when');
  const el = (id: string, ...events: any[]) => ({ id, label: id, events: events.map(([date, dateEnd], i) => ({ id: id + i, label: 'f', date, dateEnd })) });
  const m = buildModel({ json: { timeZone: 'Europe/Paris', elements: [el('a', ['2020-01-01T10:00:00Z', '2020-01-01T12:00:00Z'], ['2020-01-02T10:00:00Z', '2020-01-02T12:00:00Z']), el('b', ['2020-01-02T11:00:00Z']), el('c')], links: [{ id: 'ab', fromId: 'a', toId: 'b' }, { id: 'ac', fromId: 'a', toId: 'c' }, { id: 'bc', fromId: 'b', toId: 'c', dateRange: { start: '2020-01-01T12:00:00Z', end: '2020-01-02T10:00:00Z' } }] }, file: () => null } as any);
  const s = stepsOf(m, false); expect(s.length).toBe(5);
  const g = (b: number, kind: any = 'at') => { const w = slice(m, s, { on: true, kind, a: 0, b, undated: true }, false); return w.glow.node.join('') + ' ' + w.glow.link.join(''); };
  expect(g(0)).toBe('100 110'); expect(g(0.5)).toBe('100 110'); expect(g(1)).toBe('100 112'); expect(g(1.5)).toBe('000 002'); expect(g(2)).toBe('100 112'); expect(g(3)).toBe('110 210'); expect(g(3.5)).toBe('100 110');
  expect(g(1.5, 'until')).toBe('000 002'); expect(g(4, 'span')).toBe('110 212');
});
it('réunit les éléments proches, pas les autres', async () => {
  const { gather } = await import('../src/layout');
  const g = gather([{ i: 0, x: 0, y: 0 }, { i: 1, x: 0.05, y: 0 }, { i: 2, x: 1, y: 1 }, { i: 3, x: 0.02, y: 0.03 }], 0.2);
  expect(g.map((q) => q.ids.sort().join())).toEqual(['0,1,3', '2']);
  // Une fois finies, les pastilles sont toutes à distance
  const many = gather(Array.from({ length: 400 }, (_, i) => ({ i, x: ((i * 0.618) % 1) * 3, y: ((i * 0.377) % 1) * 2 })), 0.2);
  expect(many.reduce((s, q) => s + q.ids.length, 0)).toBe(400);
  let near = 0; many.forEach((a, i) => many.forEach((b, j) => { if (j > i && Math.hypot(a.x - b.x, a.y - b.y) < 0.15) near++; })); expect(near).toBeLessThan(4);
});
it('monte les bâtiments : toits vers le ciel, murs vers la rue, hauteurs', async () => {
  const { buildGeometry, Heights } = await import('../src/buildings');
  for (const ring of [[0.1, 0.1, 0.2, 0.1, 0.2, 0.2, 0.1, 0.2], [0.1, 0.1, 0.1, 0.2, 0.2, 0.2, 0.2, 0.1]]) {
    const b = { rings: [ring], top: 20, base: 0, box: [0.1, 0.1, 0.2, 0.2] as [number, number, number, number] }, g = buildGeometry([b]), p = g.attributes.position, n = g.attributes.normal, ix = g.index!;
    for (let i = 0; i < ix.count; i += 3) {
      const v = [0, 1, 2].map((k) => [p.getX(ix.getX(i + k)), p.getY(ix.getX(i + k)) / 100, p.getZ(ix.getX(i + k))]), a = v[1].map((q, k) => q - v[0][k]), c = v[2].map((q, k) => q - v[0][k]);
      const f = [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]], j = ix.getX(i), N = [n.getX(j), n.getY(j), n.getZ(j)];
      expect(f[0] * N[0] + f[1] * N[1] + f[2] * N[2]).toBeGreaterThan(0);
      const mid = v.reduce((s, q) => [s[0] + q[0] / 3, s[1] + q[2] / 3], [0, 0]); if (!N[1]) expect((mid[0] - 0.15) * N[0] + (mid[1] - 0.15) * N[2]).toBeGreaterThan(0);
    }
    const h = new Heights([b]); expect(h.at(0.15, 0.15, 0.001)).toBe(20); expect(h.at(0.205, 0.15, 0.01)).toBe(20); expect(h.at(0.25, 0.15, 0.01)).toBe(0);
  }
});

it('onglet : membres, voisins directs non écartés, le reste caché', async () => {
  const { scopeOf } = await import('../src/model'); const el = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, label: id }));
  const m = buildModel({ has: () => false, file: async () => { throw new Error('absent'); }, stream: async () => { throw new Error('absent'); }, json: { elements: el, links: [['a', 'b'], ['b', 'c'], ['a', 'd']].map(([fromId, toId], i) => ({ id: `l${i}`, fromId, toId })), tabs: [{ name: 'Deux', order: 1, memberElementIds: ['e'] }, { name: 'Un', order: 0, memberElementIds: ['a'], excludedElementIds: ['d'] }] } } as any);
  expect(m.tabs.map((t) => t.name)).toEqual(['Un', 'Deux']); expect([...scopeOf(m, [0])!]).toEqual([2, 1, 0, 0, 0]); expect([...scopeOf(m, [0, 1])!]).toEqual([2, 1, 0, 0, 2]); expect(scopeOf(m, [])).toBe(null);
});

it('carte et temps : on ne réunit que le même lieu vers la même date', () => {
  const m = dossier([at('a', 47, '2026-01-01T10:00:00Z'), at('b', 47.0001, '2026-01-01T12:00:00Z'), at('c', 47, '2026-06-01T10:00:00Z'), at('d', 40, '2026-01-01T10:00:00Z')]);
  const l = (group: boolean) => computeLayout(m, 'cube', { depth: 'none', scale: 'real', props: true, region: regionOf(allGeo(m)), group });
  expect(l(true).groups.map((g) => g.ids)).toEqual([[0, 1]]); expect(l(true).nodeR[2]).toBeGreaterThan(0); expect(l(false).groups).toEqual([]);
});

describe('dispositions', () => {
  const make = (n: number, links: [number, number, string?][]) => dossier(Array.from({ length: n }, (_, i) => ({ id: `e${i}`, label: `e${i}`, position: { x: (i % 40) * 100, y: Math.floor(i / 40) * 100 } })), links.map(([a, b, direction = 'forward'], i) => ({ id: `l${i}`, fromId: `e${a}`, toId: `e${b}`, direction })));
  const clique = (o: number, n: number) => Array.from({ length: n }, (_, a) => Array.from({ length: a }, (_, b) => [o + a, o + b] as [number, number])).flat();
  const near = (p: Float32Array) => { let d = Infinity; for (let i = 0; i < p.length; i += 3) for (let j = 0; j < i; j += 3) d = Math.min(d, Math.hypot(p[i] - p[j], p[i + 1] - p[j + 1], p[i + 2] - p[j + 2])); return d; };
  const rnd = (n: number, k: number) => { let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; return make(n, Array.from({ length: k }, () => [Math.floor(r() * n), Math.floor(r() * r() * n)] as [number, number])); };
  it('communautés : deux ensembles serrés reliés par un lien, et un isolé', () => { const c = communities(graphOf(make(11, [...clique(0, 5), ...clique(5, 5), [0, 5]]))); expect(new Set(c.slice(0, 5)).size).toBe(1); expect(new Set(c.slice(5, 10)).size).toBe(1); expect(new Set(c).size).toBe(3); });
  it('hiérarchie : les flèches descendent, sens inverse et boucle compris', async () => {
    const g = graphOf(make(7, [[0, 1], [1, 2], [3, 2, 'backward'], [2, 4], [4, 1], [5, 4]])), { rank } = ranks(g); expect([rank[0], rank[1], rank[2], rank[4]]).toEqual([0, 1, 2, 3]); expect(rank[3]).toBe(3); expect(rank[5]).toBe(2);
    for (const flat of [true, false]) { const m = make(7, [[0, 1], [1, 2], [3, 2, 'backward'], [2, 4], [4, 1], [5, 4]]), { p } = (await arrange(m, 'tree', flat))!; expect(p[1]).toBeGreaterThan(p[4]); expect(p[4]).toBeGreaterThan(p[7]); expect(p[19]).toBeLessThan(p[10] + 1e-6); }
  });
  it('hiérarchie : un couple partage son niveau, côte à côte, sans contredire les flèches', async () => {
    // 0 et 1 ont 2 et 3 ; 3 épouse 4, d'où 5 ; 0 et 5 se parlent : 0 reste tout en haut
    const m = make(6, [[0, 1, 'both'], [0, 2], [1, 2], [0, 3], [1, 3], [3, 4, 'both'], [3, 5], [4, 5], [0, 5, 'both']] as any); expect(ranks(graphOf(m)).rank).toEqual([0, 0, 1, 1, 1, 2]);
    for (const flat of [true, false]) { const { p, plates } = (await arrange(m, 'tree', flat))!; for (const [a, b] of [[0, 1], [2, 3], [3, 4]]) expect(p[a * 3 + 1]).toBeCloseTo(p[b * 3 + 1]); expect(p[1]).toBeGreaterThan(p[10]); expect(p[10]).toBeGreaterThan(p[16]); if (!flat) { expect(plates).toHaveLength(12); expect(p[2]).toBeLessThan(p[11]); } }
    expect(ranks(graphOf(make(3, [[0, 1, 'both'], [1, 2, 'both']] as any))).rank).toEqual([0, 1, 2]);
  });
  it('rien ne se chevauche ni ne manque, petit ou grand dossier, en volume et à plat', async () => {
    for (const m of [make(1, []), make(2, [[0, 1]]), make(30, []), make(60, Array.from({ length: 59 }, (_, i) => [0, i + 1] as [number, number])), rnd(40, 50), rnd(400, 600)]) for (const kind of ['space', 'clusters', 'tree', 'circle'] as const) for (const flat of [true, false]) {
      const a = (await arrange(m, kind, flat))!, d = near(a.p); expect(a.p.every(Number.isFinite)).toBe(true); expect(a.r).toBeGreaterThan(0.004); if (m.nodes.length > 1) expect(d, `${kind} ${flat} ${m.nodes.length}`).toBeGreaterThan(kind === 'space' || kind === 'clusters' ? 0.0005 : a.r * 1.1);
      if (flat) for (let i = 0; i < a.p.length; i += 3) { expect(Math.abs(a.p[i])).toBeLessThan(1.91); expect(Math.abs(a.p[i + 1])).toBeLessThan(1.06); }
    }
  }, 60000);
  it('cercle : moins de croisements que dans l\'ordre du dossier', () => { const m = make(24, Array.from({ length: 24 }, (_, i) => [i, (i * 7 + 7) % 24] as [number, number])), g = graphOf(m), { p } = circle(g, true); let len = 0; for (const l of m.links) len += Math.hypot(p[l.a * 3] - p[l.b * 3], p[l.a * 3 + 1] - p[l.b * 3 + 1]); expect(len / m.links.length).toBeLessThan(0.6); });
  it('hiérarchie à plat : la page ne se fige pas', async () => { for (const n of [200, 500, 1500]) { const t = performance.now(); expect((await arrange(rnd(n, n * 1.4), 'tree', true))!.p.every(Number.isFinite)).toBe(true); const ms = Math.round(performance.now() - t); console.log('tree 2D', n, ms, 'ms'); expect(ms).toBeLessThan(2500); } }, 60000);
  it('10 000 éléments en quelques secondes', async () => { const m = rnd(10000, 15000); for (const kind of ['clusters', 'tree', 'circle'] as const) for (const flat of [true, false]) { const t = performance.now(); expect((await arrange(m, kind, flat))!.p.every(Number.isFinite)).toBe(true); console.log(kind, flat ? '2D' : '3D', Math.round(performance.now() - t), 'ms'); } }, 120000);
});
it('relief : altitudes lues, mer à zéro, échelle réelle de près', () => {
  expect([...readHeights(Uint8Array.from([128, 0, 0, 255, 146, 200, 128, 255, 127, 0, 0, 255]))]).toEqual([0, 4808.5, 0]);
  const at = (half: number) => exaggeration({ cx: 0.52, cy: 0.35, half }); expect(at(3e-5)).toBe(1); expect(at(0.014)).toBeGreaterThan(5); expect(at(0.5)).toBeLessThanOrEqual(60);
});
it('relief : éléments posés au sol, et rien ne passe dessous avec le temps', () => {
  const m = dossier([at('a', 47, '2026-01-01T10:00:00Z'), at('b', 47.2, '2026-01-02T10:00:00Z')]), opt = { depth: 'space', scale: 'real', props: true, region: regionOf(allGeo(m)), open: true } as const, y = (mode: 'map' | 'cube', ground?: () => number) => computeLayout(m, mode, { ...opt, ground }).node[1];
  expect(y('map', () => 0.3) - y('map')).toBeCloseTo(0.3); expect(y('cube', () => -0.2)).toBeCloseTo(y('cube')); expect(y('cube', () => 0.4)).toBeCloseTo(-0.85 + 0.05 + 0.4);
});
it('plan vectoriel : largeurs, noms pliés, tuile dessinée sans nom coupé', () => {
  expect(grade(5, [[10, 1], [20, 9]])).toBe(1); expect(grade(25, [[10, 1], [20, 9]])).toBe(9); expect(grade(15, [[10, 1], [20, 9]], 1)).toBe(5);
  expect(fold('Saint-Germain en Laye', (s) => s.length, 16)).toEqual(['Saint-Germain en', 'Laye']);
  const w = new PbfWriter(); w.writeMessage(3, (_: unknown, l: any) => {
    l.writeVarintField(15, 2); l.writeStringField(1, 'place'); l.writeVarintField(5, 4096);
    for (const x of [10, 2048]) l.writeMessage(2, (_: unknown, f: any) => { f.writePackedVarint(2, [0, 0, 1, x === 10 ? 1 : 2]); f.writeVarintField(3, 1); f.writePackedVarint(4, [9, x * 2, 4096]); }, null);
    l.writeStringField(3, 'class'); l.writeStringField(3, 'name:fr'); for (const v of ['city', 'Bordure', 'Milieu']) l.writeMessage(4, (_: unknown, b: any) => b.writeStringField(1, v), null);
  }, null);
  const said: [string, number][] = []; let at = 0; const pen: any = new Proxy({}, { get: (_, k) => k === 'measureText' ? (s: string) => ({ width: s.length * 8 }) : k === 'translate' ? (x: number) => { at = x; } : k === 'fillText' ? (s: string) => said.push([s, at]) : () => {}, set: () => true });
  paintTile(pen, w.finish(), 8, 0, 0, 512, false); expect(said.map((s) => s[0]).sort()).toEqual(['Bordure', 'Milieu']); expect(said.find((s) => s[0] === 'Bordure')![1]).toBeGreaterThanOrEqual(28); expect(said.find((s) => s[0] === 'Milieu')![1]).toBe(256);
  said.length = 0; paintTile(pen, w.finish(), 8, 0, 0, 512, false, false); paintTile(pen, null, 8, 0, 0, 512, true); expect(said).toEqual([]);
});
it('relief : sol grossier en attendant le détail', () => {
  const a = { z: 5, x0: -1, x1: 2, y0: 4, y1: 7 }, flat = (v: number) => new Float32Array(65536).fill(v), seen: string[] = [];
  expect(cover(a, 2)).toHaveLength(2); expect(cover(a, 6)).toEqual([]);
  const h = assemble(a, (z, x, y) => { seen.push(`${z}/${x}/${y}`); return z === 5 && x === 0 && y === 4 ? flat(900) : z === 3 ? flat(x < 0 ? 100 : 300) : null; });
  expect([h.m[0], h.m[256], h.m[256 * 3], h.m[1024 * 1023]]).toEqual([100, 900, 300, 100]); expect(h.mean).toHaveLength(32 * 32); expect(seen).toContain('3/-1/1'); expect(h.slopes[2 * 1024 * 100 + 2 * 60]).toBe(0);
  const ramp = Float32Array.from({ length: 65536 }, (_, i) => i % 256), r = assemble({ z: 2, x0: 1, x1: 1, y0: 0, y1: 0 }, (z) => z === 1 ? ramp : null); expect(r.m[128]).toBeCloseTo(191.75); expect(r.m[129] - r.m[128]).toBeCloseTo(0.5);
  for (const v of [0, 1, -0.5, 3.14159, 0.01, 100]) expect(THREE.DataUtils.fromHalfFloat(half(v))).toBeCloseTo(v, 1);
});
it('relief : image PNG lue sans le navigateur, avec ses cinq filtres', () => {
  const w = 5, h = 5, px = (x: number, y: number) => [(x * 60 + y * 7) & 255, (x * x * 31 + y * 90) & 255, (255 - x * y * 13) & 255], raw: number[] = [], at = (x: number, y: number, c: number) => (x < 0 || y < 0 ? 0 : px(x, y)[c]);
  for (let y = 0; y < h; y++) { raw.push(y); for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) { const a = at(x - 1, y, c), b = at(x, y - 1, c), d = at(x - 1, y - 1, c), p = a + b - d, near = [a, b, d].reduce((m, v) => (Math.abs(p - v) < Math.abs(p - m) ? v : m)); raw.push((at(x, y, c) - [0, a, b, (a + b) >> 1, near][y]) & 255); } }
  const chunk = (t: string, d: Uint8Array) => { const o = new Uint8Array(d.length + 12); new DataView(o.buffer).setUint32(0, d.length); o.set(strToU8(t), 4); o.set(d, 8); return o; }, head = new Uint8Array(13); new DataView(head.buffer).setUint32(0, w); new DataView(head.buffer).setUint32(4, h); head[8] = 8; head[9] = 2;
  const z = zlibSync(Uint8Array.from(raw)), png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, ...chunk('IHDR', head), ...chunk('IDAT', z.subarray(0, 9)), ...chunk('IDAT', z.subarray(9)), ...chunk('IEND', new Uint8Array(0))]), r = readPng(png)!;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) expect([...r.rgba.subarray((y * w + x) * 4, (y * w + x) * 4 + 4)]).toEqual([...px(x, y), 255]); expect(readPng(strToU8('pas une image, vraiment pas une image'))).toBeNull();
});
it('exemple : rien ne manque, et chaque vue a de quoi montrer', () => {
  const j = exampleJson(), ids = new Set(j.elements.map((e) => e.id)), m = buildModel({ json: j, has: () => true } as never); expect(ids.size).toBe(j.elements.length); expect(m.lostLinks).toBe(0);
  for (const t of j.tabs) for (const id of t.memberElementIds) expect(ids.has(id), id).toBe(true); expect(m.nodes.filter((n) => n.image)).toHaveLength(6); expect(m.nodes.filter((n) => n.zone)).toHaveLength(2); expect(m.nodes.every((n) => n.degree > 0)).toBe(true);
  expect(m.occs.filter((o) => o.moves).length).toBeGreaterThan(20); expect(m.links.filter((l) => l.start !== null).length).toBeGreaterThan(15); expect(findMeetings(m).length).toBeGreaterThan(3); expect(m.occs.every((o) => o.end > o.start)).toBe(true);
});
