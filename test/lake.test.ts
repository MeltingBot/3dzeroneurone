import { expect, it } from 'vitest';
import { gzipSync, strToU8, zipSync } from 'fflate';
import { openArchive } from '../src/archive';
import { lakeSize, readLake } from '../src/lake';
import { buildModel, isBare } from '../src/model';
import { binOf } from '../src/when';
import { gather } from '../src/layout';

const nd = (rows: any[]) => gzipSync(strToU8(rows.map((r) => JSON.stringify(r)).join('\n') + '\n'));
const E = (id: string, x: number, more: object = {}) => ({ id, label: `n° ${id}`, position: { x, y: 0 }, ...more });
/** Trois fichiers, pour vérifier que la lecture les enchaîne */
function zip(extra: Record<string, Uint8Array> = {}, els: any[][] = [[E('a', 0, { kind: 'Tél', properties: { IMSI: 7, vide: '' } }), E('b', 100)], [E('c', 200, { geo: { lat: 48, lng: 2 }, t: 1_700_000_000_000 })]]) {
  const links = [{ id: '1', fromId: 'a', toId: 'b', at: 2000, type: 'Appel' }, { id: '2', fromId: 'a', toId: 'b', at: 1000, type: 'Appel' }, { id: '3', fromId: 'b', toId: 'c' }, { id: '4', fromId: 'c', toId: 'absent' }];
  const files = Object.fromEntries(els.map((e, i) => [`imported/importedElements/000${i + 1}.ndjson.gz`, nd(e)]));
  return zipSync({ 'imported/manifest.json': strToU8(JSON.stringify({ format: 1, collections: [{ name: 'importedElements', docs: els.flat().length, files: Object.keys(files) }, { name: 'importedLinks', docs: 4, files: ['imported/importedLinks/0001.ndjson.gz'] }] })), ...files, 'imported/importedLinks/0001.ndjson.gz': nd(links), ...extra }, { level: 6 });
}
const none = () => {}, all = { nodes: 100, links: 100 };
it('Datalake seul : éléments, liens réunis par paire, détail relu à la demande', async () => {
  const a = await openArchive(new Blob([zip({ 'datalake.json': strToU8('{"format":1,"name":"Appels"}') }) as BlobPart])); expect(a.json).toBeNull(); expect(await lakeSize(a)).toBe(3);
  const l = (await readLake(a, all, none))!; expect(l.name).toBe('Appels'); expect(l.nodes.map((n) => n.id)).toEqual(['a', 'b', 'c']); expect(l.links.length).toBe(2); expect(l.links[0].label).toBe('Appel ×2'); expect([...l.links[0].times!]).toEqual([1000, 2000]); expect(l.total).toEqual({ nodes: 3, links: 4 });
  const m = buildModel(a, l); expect(m.nodes.length).toBe(3); expect(isBare(m.nodes[0].raw)).toBe(true); expect(m.nodes[2].geo).toEqual({ lat: 48, lng: 2 });
  expect((await l.row('a')).properties.IMSI).toBe(7); expect((await l.linkRows('a', 'b')).map((d) => d.id)).toEqual(['1', '2']);
});
it('au-delà de la limite, les plus liés', async () => {
  const l = (await readLake(await openArchive(new Blob([zip() as BlobPart])), { nodes: 2, links: 1 }, none))!; expect(l.nodes.map((n) => n.id)).toEqual(['a', 'b']); expect(l.links.length).toBe(1); expect(l.total.nodes).toBe(3);
});
it('dossier avec Datalake : un élément copié n’apparaît qu’une fois', async () => {
  const a = await openArchive(new Blob([zip({ 'dossier.json': strToU8(JSON.stringify({ elements: [{ id: 'x', label: 'Copie', position: { x: 0, y: 0 }, properties: [{ key: 'DataLake', value: 'a' }] }], links: [] })) }) as BlobPart]));
  expect(buildModel(a).nodes.length).toBe(1); const m = buildModel(a, await readLake(a, all, none)); expect(m.nodes.map((n) => n.label).sort()).toEqual(['Copie', 'n° b', 'n° c']); expect(m.links.length).toBe(2);
});
it('manifeste vide ou d’un autre format : pas de Datalake', async () => {
  const a = await openArchive(new Blob([zip({ 'dossier.json': strToU8('{"elements":[],"links":[]}'), 'imported/manifest.json': strToU8('{"format":9}') }) as BlobPart])); expect(await lakeSize(a)).toBe(0); expect(await readLake(a, all, none)).toBeNull();
});
it('lecture du ZIP : fichier absent, archive tronquée, simple texte', async () => {
  const z = zip({ 'dossier.json': strToU8('{"elements":[],"links":[]}') }), a = await openArchive(new Blob([z as BlobPart])); expect(a.has('photo.jpg')).toBe(false); await expect(a.file('photo.jpg')).rejects.toThrow();
  await expect(openArchive(new Blob([z.slice(0, z.length - 40) as BlobPart]))).rejects.toThrow(); await expect(openArchive(new Blob(['bonjour']))).rejects.toThrow();
});
it('trop de dates : elles se groupent', () => {
  expect(binOf([1, 2, 3])).toBe(0);
});
it('regroupement : chaque élément une seule fois', () => {
  const g = gather(Array.from({ length: 900 }, (_, i) => ({ i, x: (i % 30) / 30, y: Math.floor(i / 30) / 30 })), 0.1); expect(g.flatMap((q) => q.ids).sort((a, b) => a - b)).toEqual(Array.from({ length: 900 }, (_, i) => i)); expect(g.length).toBeLessThan(200);
});
