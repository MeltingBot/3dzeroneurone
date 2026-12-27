// Dossiers fictifs de grande taille : un graphe de N éléments, un Datalake seul, un dossier avec son Datalake
import { zipSync, strToU8, gzipSync } from 'fflate'; import { writeFileSync } from 'node:fs';
const [, , out] = process.argv; let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, pick = (a) => a[Math.floor(r() * a.length)];
const COL = ['#93c5fd', '#fca5a5', '#86efac', '#fde047'], SH = ['circle', 'square', 'diamond', 'hexagon'], iso = (i) => new Date(1.76e12 + i * 6e5).toISOString();
const graph = (N, L) => ({ version: '1.2.0', timeZone: 'Europe/Paris', dossier: { name: `Graphe ${N}` }, elements: Array.from({ length: N }, (_, i) => ({ id: `e${i}`, label: `Élément ${i}`, tags: [['Personne', 'Lieu', 'Véhicule', 'Compte'][i % 4]], position: { x: (i % 125) * 200, y: Math.floor(i / 125) * 150 }, visual: { color: COL[i % 4], shape: SH[i % 4] }, properties: [{ key: 'Réf', value: `R-${i}`, type: 'text' }], events: i % 2 ? [{ id: 'v' + i, date: iso(i), label: 'Vu', geo: { type: 'point', lat: 43 + r() * 6, lng: -1 + r() * 8 } }] : [] })),
  links: Array.from({ length: L }, (_, i) => { const a = Math.floor(r() * N), c = Math.floor(a / 60) * 60; return { id: `l${i}`, fromId: `e${a}`, toId: `e${r() < 0.8 ? Math.min(N - 1, c + Math.floor(r() * 60)) : Math.floor(r() * N)}`, direction: 'forward', visual: { color: '#9ca3af' } }; }) });
const lake = (N, L) => {
  const el = [], li = []; for (let i = 0; i < N; i++) el.push(JSON.stringify({ id: `sites#${i}`, label: `06${String(1e7 + i * 37).slice(-8)}`, kind: i % 10 ? 'Téléphone' : 'Compte', position: { x: (i % 400) * 120, y: Math.floor(i / 400) * 120 }, ...(i % 3 ? {} : { geo: { lat: 43 + r() * 6, lng: -1 + r() * 8 } }), ...(i % 5 ? {} : { t: 1.76e12 + i * 1e4 }), properties: { Opérateur: pick(['Alpha', 'Bravo', 'Delta']), IMSI: `20801${i}` }, source: 'export.csv', rev: 1 }));
  for (let i = 0; i < L; i++) { const a = Math.floor(r() * r() * N), c = Math.floor(a / 40) * 40, t = 1.76e12 + Math.floor(r() * 2.6e9); li.push(JSON.stringify({ id: `call#${i}`, fromId: `sites#${a}`, toId: `sites#${r() < 0.8 ? Math.min(N - 1, c + Math.floor(r() * 40)) : Math.floor(r() * N)}`, type: r() < 0.7 ? 'Appel' : 'SMS', at: t, t, properties: { Durée: Math.floor(r() * 600) } })); }
  const parts = (name, rows, k) => { const f = []; for (let i = 0; i < rows.length; i += k) f.push([`imported/${name}/${String(f.length + 1).padStart(4, '0')}.ndjson.gz`, gzipSync(strToU8(rows.slice(i, i + k).join('\n') + '\n'), { level: 1 })]); return f; };
  const E = parts('importedElements', el, 60000), K = parts('importedLinks', li, 200000);
  return { ...Object.fromEntries([...E, ...K].map(([n, b]) => [n, [b, { level: 0 }]])), 'imported/manifest.json': strToU8(JSON.stringify({ format: 1, collections: [{ name: 'importedElements', edges: null, indexes: [], docs: N, files: E.map((x) => x[0]) }, { name: 'importedLinks', edges: { from: 'fromId', to: 'toId', at: 'at' }, indexes: [], docs: L, files: K.map((x) => x[0]) }] })) };
};
const save = (n, f) => { const z = zipSync(f, { level: 6 }); writeFileSync(`${out}/${n}.zip`, z); console.log(n, (z.length / 1e6).toFixed(1), 'Mo'); };
save('graphe12k', { 'dossier.json': strToU8(JSON.stringify(graph(12000, 20000))) });
const marker = strToU8(JSON.stringify({ format: 1, exportedAt: iso(0), name: 'Téléphonie' }));
save('lac100k', { 'datalake.json': marker, ...lake(100000, 300000) });
const small = graph(40, 60); small.elements[0].properties.push({ key: 'DataLake', value: 'sites#5', type: 'text' }); save('mixte', { 'dossier.json': strToU8(JSON.stringify(small)), ...lake(20000, 50000) });
save('lac1M', { 'datalake.json': marker, ...lake(1000000, 1500000) });
