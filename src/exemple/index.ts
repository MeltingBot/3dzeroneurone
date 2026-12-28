/** Dossier d'exemple : une histoire inventée, écrite pour donner quelque chose à voir dans chaque vue. Même format qu'une archive exportée */
import { strToU8, zipSync } from 'fflate';
import basile from './basile.webp?inline'; import fourgon from './fourgon.webp?inline'; import heron from './heron.webp?inline'; import iris from './iris.webp?inline'; import octave from './octave.webp?inline'; import vera from './vera.webp?inline';

const IMAGES: Record<string, string> = { basile, fourgon, heron, iris, octave, vera };
type Place = [lat: number, lng: number];
const LYON: Place = [45.7672, 4.8335], QUAI: Place = [45.7702, 4.8276], GIVORS: Place = [45.5912, 4.7702], CHAMBERY: Place = [45.5646, 5.9178], CHALET: Place = [45.8905, 6.7987], TUNNEL: Place = [45.9009, 6.8612], AOSTE: Place = [45.7376, 7.3201], MILAN: Place = [45.4722, 9.1881], GENES: Place = [44.4072, 8.9264];
const at = (day: number, time: string) => `2025-03-${String(day).padStart(2, '0')}T${time}:00+01:00`;
const dot = ([lat, lng]: Place) => ({ type: 'point', lat, lng });
const ring = ([lat, lng]: Place, km: number, n = 28) => ({ type: 'polygon', center: { lat, lng }, coordinates: Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * Math.PI, r = km * (1 + 0.16 * Math.sin(3 * a)); return [+(lng + (r * Math.cos(a)) / (111.3 * Math.cos((lat * Math.PI) / 180))).toFixed(5), +(lat + (r * Math.sin(a)) / 111.3).toFixed(5)]; }) });

const KINDS = { Personne: ['#93c5fd', 'circle'], Lieu: ['#fdba74', 'hexagon'], Véhicule: ['#86efac', 'rectangle'], Objet: ['#fde047', 'diamond'], Société: ['#c4b5fd', 'square'], Téléphone: ['#67e8f9', 'rectangle'], Zone: ['#f9a8d4', 'circle'] } as const;
interface More { image?: string; geo?: Place; zone?: object; size?: string; notes?: string; info?: Record<string, string>; seen?: [string, string, Place?, string?][] }
/** Identifiant, nom, sorte, place sur le canevas */
const E: [string, string, keyof typeof KINDS, number, number, More?][] = [
  ['heron', 'Le Héron bleu', 'Objet', 0, 0, { image: 'heron', size: 'large', notes: 'Huile sur toile, 60 × 60 cm. Tableau et peintre inventés.', info: { Valeur: '340 000 €', Assurance: 'Déclarée le 15 mars' }, seen: [[at(14, '22:20'), 'Décroché du mur', LYON], [at(15, '09:30'), 'Vu dans le chalet', CHALET], [at(16, '12:10'), 'Présenté à la galerie', MILAN], [at(17, '15:40'), 'Retrouvé dans un conteneur', GENES]] }],
  ['basile', 'Basile Corvin', 'Personne', -420, -260, { image: 'basile', size: 'large', notes: 'Antiquaire. Aurait commandé le vol.', info: { Rôle: 'Commanditaire supposé' }, seen: [[at(12, '18:30'), 'Rendez-vous sur le quai', QUAI], [at(17, '15:00'), 'Arrivée au port', GENES]] }],
  ['iris', 'Iris Montclair', 'Personne', -200, 120, { image: 'iris', notes: 'Régisseuse du musée. Son badge a ouvert la réserve.', info: { Rôle: 'Complice supposée' }, seen: [[at(12, '18:35'), 'Rendez-vous sur le quai', QUAI], [at(14, '22:12'), 'Badge utilisé', LYON]] }],
  ['octave', 'Octave Lerouge', 'Personne', 220, -220, { image: 'octave', notes: 'Chauffeur. Loue le fourgon sous un autre nom.', info: { Rôle: 'Transporteur' }, seen: [[at(14, '22:15'), 'Filmé devant le musée', LYON], [at(15, '09:20'), 'Arrivée au chalet', CHALET], [at(16, '11:50'), 'Livraison', MILAN]] }],
  ['vera', 'Vera Stellini', 'Personne', 460, 60, { image: 'vera', notes: 'Galeriste. Cherchait un acheteur.', info: { Rôle: 'Intermédiaire' }, seen: [[at(15, '10:00'), 'Rencontre au chalet', CHALET], [at(16, '12:05'), 'Reçoit la livraison', MILAN], [at(17, '14:50'), 'Arrivée au port', GENES]] }],
  ['lino', 'Lino Baldacci', 'Personne', 640, 260, { notes: 'Transitaire au port. A réservé le conteneur.', info: { Rôle: 'Logistique' }, seen: [[at(17, '14:30'), 'Ouverture du conteneur', GENES]] }],
  ['temoin', 'Gardien de nuit', 'Personne', -420, 220, { notes: 'A entendu un moteur vers 22 h 20.', geo: LYON, seen: [[at(14, '22:20'), 'Entend un moteur']] }],
  ['fourgon', 'Fourgon gris', 'Véhicule', 180, 40, { image: 'fourgon', size: 'large', notes: 'Suivi par les péages et une balise.', info: { Plaque: 'Fictive' }, seen: [[at(14, '22:10'), 'Garé devant le musée', LYON], [at(14, '23:05'), 'Entre dans l\'entrepôt', GIVORS], [at(15, '06:40'), 'Péage', CHAMBERY], [at(15, '09:20'), 'Garé au chalet', CHALET], [at(16, '05:30'), 'Passe le tunnel', TUNNEL], [at(16, '07:10'), 'Plein de carburant', AOSTE], [at(16, '11:45'), 'Livraison', MILAN], [at(17, '14:40'), 'Entre au port', GENES]] }],
  ['berline', 'Berline noire', 'Véhicule', -620, -120, { notes: 'Louée par la société de Basile Corvin.', seen: [[at(12, '18:20'), 'Stationnée sur le quai', QUAI], [at(17, '10:15'), 'Pause à Aoste', AOSTE], [at(17, '14:55'), 'Garée au port', GENES]] }],
  ['tel', 'Téléphone prépayé', 'Téléphone', 40, -340, { notes: 'Activé la veille du vol, muet depuis le 17 mars.', seen: [[at(13, '09:00'), 'Première activation', GIVORS], [at(14, '22:05'), 'Borne près du musée', LYON], [at(15, '11:00'), 'Borne de la vallée', CHALET], [at(17, '16:00'), 'Dernier signal', GENES]] }],
  ['musee', 'Musée des Brumes', 'Lieu', -160, 320, { geo: LYON, size: 'large', notes: 'Musée inventé.', seen: [[at(15, '08:00'), 'Vol découvert']] }],
  ['quai', 'Quai du rendez-vous', 'Lieu', -640, 100, { geo: QUAI }],
  ['entrepot', 'Entrepôt de Givors', 'Lieu', 60, 300, { geo: GIVORS }],
  ['chalet', 'Chalet des Houches', 'Lieu', 320, 260, { geo: CHALET, notes: 'Loué pour deux nuits.', seen: [[at(15, '09:20'), 'Halte de nuit', undefined, at(16, '05:00')]] }],
  ['galerie', 'Galerie Stellini', 'Lieu', 640, -80, { geo: MILAN, notes: 'Galerie inventée.' }],
  ['port', 'Port de Gênes', 'Lieu', 460, 420, { geo: GENES }],
  ['antiquites', 'Corvin Antiquités', 'Société', -640, -360, { geo: [45.7578, 4.8320] }],
  ['altiver', 'Transports Altiver', 'Société', 320, -420, { geo: GIVORS }],
  ['compte', 'Compte de passage', 'Objet', 80, -520, { notes: 'Deux virements en trois jours.' }],
  ['zlyon', 'Secteur du vol', 'Zone', -380, 420, { zone: ring(LYON, 6) }],
  ['zalpes', 'Secteur de la balise', 'Zone', 240, 480, { zone: ring([45.92, 6.86], 14) }],
];
/** De, vers, libellé, début, fin */
const L: [string, string, string, string?, string?, string?][] = [
  ['basile', 'iris', 'recrute', at(12, '18:35')], ['basile', 'octave', 'engage', at(13, '09:10')], ['basile', 'vera', 'cherche un acheteur', at(13, '11:00'), at(17, '15:00')], ['basile', 'antiquites', 'dirige'], ['basile', 'berline', 'conduit', at(12, '18:20'), at(17, '14:55')], ['basile', 'quai', 'rendez-vous', at(12, '18:30')], ['iris', 'quai', 'rendez-vous', at(12, '18:35')],
  ['iris', 'musee', 'travaille à'], ['iris', 'heron', 'décroche', at(14, '22:20')], ['musee', 'heron', 'propriétaire'], ['temoin', 'musee', 'surveille'], ['octave', 'fourgon', 'conduit', at(14, '22:10'), at(17, '14:40')], ['octave', 'altiver', 'gère'], ['octave', 'tel', 'utilise', at(13, '09:00'), at(17, '16:00')], ['fourgon', 'heron', 'transporte', at(14, '22:25'), at(16, '11:45')],
  ['fourgon', 'entrepot', 'halte', at(14, '23:05')], ['fourgon', 'chalet', 'halte', at(15, '09:20'), at(16, '05:00')], ['fourgon', 'galerie', 'livre', at(16, '11:45')], ['altiver', 'entrepot', 'loue'], ['altiver', 'fourgon', 'possède'], ['vera', 'galerie', 'dirige'], ['vera', 'chalet', 'rencontre', at(15, '10:00')], ['vera', 'lino', 'mandate', at(16, '14:00')], ['lino', 'port', 'travaille à'],
  ['heron', 'port', 'saisi', at(17, '15:40')], ['antiquites', 'compte', '40 000 €', at(12, '12:00')], ['compte', 'altiver', '25 000 €', at(13, '12:00')], ['compte', 'iris', '12 000 €', at(15, '12:00'), undefined, 'dashed'], ['musee', 'zlyon', 'dans'], ['chalet', 'zalpes', 'dans'],
];
const TABS: [string, string[]][] = [['Le vol', ['heron', 'iris', 'musee', 'temoin', 'fourgon', 'octave', 'zlyon', 'quai', 'basile']], ['La fuite', ['fourgon', 'octave', 'tel', 'entrepot', 'chalet', 'galerie', 'port', 'zalpes', 'heron']], ['L\'argent', ['basile', 'antiquites', 'compte', 'altiver', 'iris']]];

export const exampleJson = () => ({
  version: '1.2.0', timeZone: 'Europe/Paris', dossier: { name: 'Exemple fictif : Le Héron bleu' },
  elements: E.map(([id, label, kind, x, y, o = {}]) => ({
    id, label, tags: [kind], position: { x, y }, notes: o.notes ?? '', properties: Object.entries(o.info ?? {}).map(([key, value]) => ({ key, value, type: 'text' })), geo: o.zone ?? (o.geo ? dot(o.geo) : null), assetIds: o.image ? [o.image] : [],
    visual: { color: KINDS[kind][0], shape: KINDS[kind][1], size: o.size ?? 'medium', image: o.image ?? null }, events: (o.seen ?? []).map(([date, name, place, dateEnd], i) => ({ id: `${id}-${i}`, date, dateEnd, label: name, precision: 'minute', geo: place ? dot(place) : null })),
  })),
  links: L.map(([fromId, toId, label, start, end, style = 'solid'], i) => ({ id: `lien-${i}`, fromId, toId, label, direction: 'forward', date: start && !end ? start : null, dateRange: start && end ? { start, end } : null, visual: { color: '#9ca3af', style } })),
  assets: Object.keys(IMAGES).map((id) => ({ id, filename: `${id}.webp`, mimeType: 'image/webp', archivePath: `assets/${id}.webp` })),
  tabs: TABS.map(([name, memberElementIds], order) => ({ id: `onglet-${order}`, name, order, memberElementIds, excludedElementIds: [] })), tagSets: [],
});
export function exampleZip(): Blob {
  const raw = (url: string) => Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  return new Blob([zipSync({ 'dossier.json': strToU8(JSON.stringify(exampleJson())), ...Object.fromEntries(Object.entries(IMAGES).map(([id, url]) => [`assets/${id}.webp`, [raw(url), { level: 0 }] as [Uint8Array, { level: 0 }]])) }) as Uint8Array<ArrayBuffer>], { type: 'application/zip' });
}
