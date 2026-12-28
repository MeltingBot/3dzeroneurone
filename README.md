<div align="center">

<img src="assets/logo/zeroneurone-3d.webp" alt="ZeroNeurone 3D : un rhinocéros endormi, casque VR sur les yeux, devant un cerveau" width="420">

# ZeroNeurone 3D

**Entre dans ton dossier d'enquête.**

Visionneuse 3D et VR des archives [ZeroNeurone](https://github.com/MeltingBot/zeroneurone), dans le navigateur et en lecture seule.

![Version 0.5.5](https://img.shields.io/badge/version-0.5.5-e8743b)
![Lecture seule](https://img.shields.io/badge/archive-lecture_seule-2b3a8f)
![WebXR](https://img.shields.io/badge/VR-WebXR-29a3dc)
![three.js](https://img.shields.io/badge/rendu-three.js-1a1816)
[![Licence EUPL 1.2](https://img.shields.io/badge/licence-EUPL_1.2-555)](LICENSE)

[Ouvrir l'application](https://3d.zeroneurone.com) · [Guide complet](docs/guide.md) · [Déployer sur Cloudflare](#déployer-sur-cloudflare)

<img src="docs/captures/graphe.webp" alt="Graphe en volume : un élément choisi, ses liens en couleur et sa fiche à droite" width="900">

</div>

Exporte un dossier de ZeroNeurone en ZIP et dépose-le dans la page : le graphe prend du volume, et les mêmes éléments passent sur la carte ou le long du temps. L'archive reste sur ton appareil et n'est jamais modifiée.

Pas d'archive sous la main ? « Voir un exemple », sur la page d'accueil, ouvre un dossier fictif.

## Les vues

| | |
|---|---|
| <img src="docs/captures/temporel.webp" alt="Graphe à une date donnée, éléments actifs en ambre"><br>**Temporel.** Les éléments et les liens s'allument pendant leurs périodes. | <img src="docs/captures/carte-temps.webp" alt="Carte d'Europe surmontée d'un axe des dates"><br>**Carte + temps.** Les dates montent au-dessus du sol, les trajets se lisent en relief. |
| <img src="docs/captures/hierarchie.webp" alt="Graphe hiérarchique en paliers"><br>**Hiérarchique.** Une des dispositions du graphe, avec force, clusters, circulaire et canevas ZN. | <img src="docs/captures/carte.webp" alt="Carte d'Europe avec éléments regroupés"><br>**Carte.** Fond hors ligne, OpenFreeMap, OpenStreetMap ou satellite, avec bâtiments 3D en option. |
| <img src="docs/captures/timeline.webp" alt="Timeline, une ligne par élément"><br>**Timeline.** Une ligne par élément, à l'échelle des durées réelles. | <img src="docs/captures/graphe-clair.webp" alt="Le même graphe en thème clair"><br>**Clair ou sombre.** Les deux thèmes reprennent ceux de ZeroNeurone. |
| <img src="docs/captures/relief.webp" alt="Massif du Mont-Blanc en relief, avec éléments et zone posés sur le terrain"><br>**Relief.** Les vraies altitudes, sous la carte et sous Carte + temps. | |

Une matrice triable et une vue 2D standard complètent l'ensemble. Les captures montrent un dossier entièrement inventé.

## Les commandes

| Appareil | Comment on pilote |
|---|---|
| **PC** | À la souris et au clavier, à la manette, ou avec les mains devant la webcam : pincer choisit, le poing déplace, deux mains en L zooment et tournent. |
| **Téléphone Android dans un Cardboard** | Au regard. Fixer une cible pendant 1,5 seconde vaut un clic. |
| **Téléphone seul** | Au doigt. |
| **Téléphone et PC liés** | Le PC affiche ce que montre le téléphone. L'appairage se fait par QR code, la liaison est directe et chiffrée, sans serveur intermédiaire. |

Toutes les touches, les gestes et les réglages sont dans le [guide](docs/guide.md).

## Confidentialité

- L'archive est lue dans le navigateur. Elle n'est envoyée à aucun serveur.
- La page n'a le droit de contacter que sa propre adresse et les fournisseurs de cartes. Cette règle bloque aussi les statistiques que MediaPipe tente d'envoyer à Google.
- Les fonds en ligne sont coupés au départ. Une fois activés, le fournisseur voit la zone affichée.
- Le mode discret masque les noms, notes et propriétés pour montrer l'écran sans montrer le dossier.
- Les archives chiffrées `.znzip` s'ouvrent avec leur mot de passe.

## Gros dossiers

À partir de 3 000 éléments, l'affichage s'allège. Les Datalakes s'ouvrent jusqu'à 100 000 éléments et 200 000 liens sur PC. Au-delà, l'application garde les éléments les plus liés et le signale. [Détail des limites](docs/guide.md#gros-dossiers-et-datalakes).

## Construire

Il faut Node.js 22 ou plus récent.

```sh
git clone https://github.com/MeltingBot/3dzeroneurone.git
cd 3dzeroneurone
npm ci
npm run build
npm test
```

La construction télécharge le modèle de suivi des mains (8 Mo) et vérifie son empreinte. Elle produit deux versions :

- `dist/web/`, le site à héberger ;
- `dist/zn3d.html`, une page unique à ouvrir par double-clic sur PC.

`npm run dev` lance le serveur de développement. Le suivi des mains y est absent, il s'essaie sur la version construite. Le téléphone exige une adresse en HTTPS pour la VR et le gyroscope.

## Déployer sur Cloudflare

Le Worker n'exécute aucun code, il sert les fichiers de `dist/web/`. La configuration est dans [`wrangler.jsonc`](wrangler.jsonc).

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/MeltingBot/3dzeroneurone)

Sur ton propre compte, à une adresse en `workers.dev` :

```sh
npx wrangler login
npm run build
npm run deploy
```

Pour le site officiel, sur `3d.zeroneurone.com` (Worker `old-wind-ce11`) :

```sh
npm run build
npm run deploy:prod
```

Cette commande crée l'enregistrement DNS et le certificat s'ils manquent. La zone `zeroneurone.com` doit être active sur le compte Cloudflare, sans CNAME existant pour `3d` ([documentation](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)).

Pour déployer à chaque envoi sur GitHub, relier le dépôt au Worker dans le tableau de bord, avec `npm run build` comme commande de construction et `npm run deploy:prod` comme commande de déploiement.

## État du projet

Version 0.5.5, encore jeune. Les tests passent dans un navigateur et un casque simulés. Les retours d'essais sur de vrais téléphones, Cardboard et manettes sont bienvenus dans les [tickets](https://github.com/MeltingBot/3dzeroneurone/issues).

## Licence et crédits

ZeroNeurone 3D est publié sous licence [EUPL 1.2](LICENSE), comme ZeroNeurone.

Couleurs, règles de thème et logo d'origine viennent de [ZeroNeurone](https://github.com/MeltingBot/zeroneurone).

Composants : three.js, fflate, qrcode-generator, d3-force-3d et dagre (MIT), jsQR et MediaPipe (Apache 2.0), icônes Lucide, topojson-client et world-atlas (ISC), Natural Earth (domaine public). Cartes : OpenStreetMap, OpenFreeMap et Esri. Relief : Terrain Tiles de Mapzen, [mentions des producteurs](docs/guide.md#sources-du-relief).
