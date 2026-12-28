# Guide de ZeroNeurone 3D

Visionneuse 3D en lecture seule pour les archives ZIP de ZeroNeurone (format 1.2.0, et `.znzip` avec mot de passe). L'archive reste dans le navigateur.

## Lancer

- **En ligne** : ouvrir [3d.zeroneurone.com](https://3d.zeroneurone.com) sur le PC ou dans Chrome Android, puis choisir l'archive. Pour le téléphone, y copier l'archive au préalable.
- **PC, sans serveur** : ouvrir `dist/zn3d.html` dans Chrome ou Edge.
- **Son propre serveur** : héberger le contenu de `dist/web/` en HTTPS. Sans HTTPS, Android bloque la VR et le gyroscope. Pour Cloudflare, voir le [README](../README.md#déployer-sur-cloudflare).
- **Téléphone sans serveur, pour un essai** : sur le PC, `python -m http.server 8080` dans `dist/web/`. Brancher le téléphone en USB avec le débogage activé, puis régler dans `chrome://inspect` la redirection du port 8080. Ouvrir `http://localhost:8080` sur le téléphone.

« Voir un exemple », sur la page d'accueil, ouvre un dossier inventé : le vol d'un tableau, de Lyon à Gênes par les Alpes. Personnes, sociétés et faits sont fictifs. Il est inclus dans la page et s'ouvre sans réseau.

Sur Android, le menu de Chrome puis « Ajouter à l'écran d'accueil » installe ZN3D avec son icône et l'ouvre en plein écran. Le réseau reste nécessaire au lancement.

## Commandes sur PC

Les boutons sont des icônes. Leur nom s'affiche au survol, avec la touche du clavier s'il y en a une.

| Souris | Mains devant la webcam | Effet |
|---|---|---|
| Clic | Pincer | Choisir un objet ou un bouton |
| Clic droit et glisser (graphe), glisser (cartes) | Poing fermé et déplacer | Déplacer |
| Molette | Deux mains en L, écarter ou rapprocher | Zoomer. Sur les cartes, l'étendue change et les objets gardent leur taille |
| Glisser (graphe), clic droit et glisser (cartes) | Deux mains en L : pivoter le cadre comme un volant, ou le déplacer | Tourner et incliner |
| Maj et molette | | Sur les cartes, rapprocher la maquette elle-même |
| Touches 1 à 5 | Balayer, une seule main ouverte | Changer de vue |

Molette enfoncée ou Maj et glisser font la même chose que clic droit et glisser.

Une posture de la main vaut une action, la même dans toutes les vues. Une main ouverte ne fait que viser : le nom de la cible s'affiche à côté. Le L ne compte que si les deux mains en font un. Pour passer d'un geste à l'autre, rouvrir la main. Avec le cadre, le mouvement dominant décide : zoomer ou tourner. On passe de l'un à l'autre sans s'arrêter. L'action comprise s'affiche à côté de la main.

Le graphe s'ouvre en volume : la position des éléments vient de leurs liens, pas du canevas. Le réglage « Disposition » propose les mêmes arrangements que le bouton « Arranger » de ZeroNeurone, sans jamais modifier l'archive :

| Disposition | En 3D | En 2D |
|---|---|---|
| Force | les liens rapprochent, le reste s'écarte | idem, à plat |
| Clusters (îlots) | un îlot par communauté (méthode de Louvain, comme ZN), cerclé d'un trait | idem, à plat |
| Hiérarchique | un escalier vu de face : une marche par niveau, les flèches descendent | rangées calculées par dagre, comme ZN ; au-delà de 500 éléments, un arbre replié, plus rapide |
| Circulaire | les plus liés avancent vers toi ; au-delà de 120 éléments, plusieurs cercles à la suite | un cercle, puis des cercles emboîtés au-delà de 160 éléments |
| Canevas ZN | positions du dossier, à plat ou avec un relief par tag, nombre de liens ou date | positions du dossier |

La 2D et la 3D gardent chacune leur disposition. En VR, le bouton « Forme » du menu passe à la suivante. La hiérarchie suit le sens des liens ; un lien sans sens part de son élément d'origine. Un lien à double sens met ses deux bouts au même niveau, côte à côte : un couple dans une généalogie, par exemple. Si l'un commande déjà l'autre par d'autres flèches, ce sont elles qui comptent. Dans une boucle, une flèche au moins remonte.

Sur les cartes, le zoom vise l'objet ou le lieu sous le pointeur. Les objets qui se chevauchent s'écartent, un trait les relie à leur point réel. Le fond hors ligne n'a que les côtes et les frontières : pour voir une ville, choisir un fond en ligne.

- OpenFreeMap : le plan de ZeroNeurone, clair ou sombre selon le thème, avec les noms en français quand ils existent. Il marche aussi dans la page ouverte par double-clic. ZN3D le dessine lui-même à partir des données : l'aspect est proche de ZeroNeurone, sans être identique.
- OpenStreetMap : le plan détaillé, en secours. Il refuse les pages ouvertes par double-clic.
- Satellite : les photos aériennes d'Esri.

Le réglage « Glisser » donne au bouton gauche le rôle de tourner ou de déplacer. Le choix est retenu à part pour les cartes.

Les deux cartes n'ont pas de bord : on attrape le sol, qui reste sous la souris et finit sur son élan. Double clic pour zoomer, flèches pour se déplacer, « Nord en haut » (touche N) pour redresser la vue. Dans « Carte + temps », la graduation des dates reste au fond de la vue.

Les onglets du dossier sont sous la barre du haut. Un onglet ouvert montre ses éléments et, en retrait, leurs voisins directs ; le reste est caché dans tous les modes. Ctrl et clic réunit plusieurs onglets. En VR, le menu passe d'un onglet au suivant.

**Mode 1 main.** Le bouton « 1 main », sous l'image de la webcam, permet de tout faire d'une seule main. Pincer, fermer le poing et balayer ne changent pas. Un L franc, tenu un court instant, zoome quand la main monte ou descend et tourne quand elle va sur le côté. Le zoom va vers l'objet choisi s'il est à l'écran. Pour reprendre la main plus loin, l'ouvrir, la replacer, puis refaire le L. L'inclinaison demande toujours les deux mains ou la souris. Le choix est retenu d'une session à l'autre.

Tes mains sont dessinées dans la scène. Le cercle marque l'endroit visé. Le cadre pointillé sur l'image de la webcam montre la zone utile. Le bouton « Guide » masque l'aide aux gestes.

Les noms se placent autour des objets sans les recouvrir. Un nom qui n'a pas la place s'efface en fondu, il revient au survol ou en zoomant.

« Temporel » (touche T) parcourt les dates du dossier sur le graphe, la carte et « Carte + temps ». Un élément s'allume en ambre pendant ses événements, un lien pendant sa période, et ils s'atténuent en dehors. Un lien sans date suit ses deux bouts : allumé si les deux le sont, à moitié si un seul l'est. Un événement sans fin dure le temps de sa précision (une minute, un jour, un mois). « Lire » (barre d'espace) avance d'une date à l'autre et marque les moments où rien n'a lieu. Trois lectures : ce qui a cours à la date, le reste en retrait ; tout ce qui est arrivé jusqu'à la date ; ou entre deux dates. Sur la carte, chaque élément se place à sa dernière position connue. « Sans date » masque ou montre le reste. En VR, les commandes sont sur la troisième ligne.

Sur PC, la carte occupe tout l'écran. Les éléments proches se réunissent sous une pastille : le nombre au centre, les couleurs des membres autour. Un clic zoome dessus, ou les étale sur place s'ils partagent le même lieu. « Regrouper » active ou coupe ces pastilles, aussi depuis le menu en VR. Dans « Carte + temps », seuls les éléments proches à la fois par le lieu et par la date se réunissent. Les éléments sans lieu ne sont pas dessinés sur la carte du PC, la barre d'état en donne le nombre.

« Bâtiments 3D » élève les immeubles sur la carte, avec les hauteurs d'OpenStreetMap, quel que soit le fond. Ils paraissent à l'échelle du quartier (environ 2 km de haut, 1 km en VR). En satellite, la photo aérienne habille les toits. Un élément situé sur un immeuble passe au-dessus du toit, relié au sol par un trait. Une hauteur absente d'OpenStreetMap est estimée par la source : ne pas s'en servir comme d'une mesure.

« Relief » (icône de montagne) donne au sol les vraies altitudes, sur la carte et en Carte + temps, quel que soit le fond. Les éléments, zones, bâtiments et trajets se posent sur le terrain ; un lien qui passe derrière une montagne reste visible en transparence. En Carte + temps, le terrain passe sous l'axe des dates. Un relief grossier apparaît d'abord, puis il s'affine.

- Vu de loin, un relief fidèle serait invisible : il est exagéré selon l'étendue, et la barre d'état indique de combien. Il est à l'échelle quand la carte montre moins de 20 km environ.
- Les mesures sont espacées d'environ 30 m selon les pays. Le fond des mers et les terres sous le niveau de la mer sont ramenés à zéro.
- Le relief est absent de la vue 2D.

« 2D » (touche D) donne la vue standard : carte vue de dessus, graphe selon le canevas ZN au départ et timeline à plat. Glisser déplace, la molette zoome. « Carte + temps » et la VR repassent en 3D.

Les zones dessinées dans ZeroNeurone (périmètre, quartier) apparaissent sur la carte.

« Libellés : à la sélection » (touche L) allège la vue : seuls restent les noms de l'objet visé, de la sélection et de ses voisins.

« Discret » (touche M) permet de montrer l'écran sans montrer le dossier. Les noms disparaissent de la scène et deviennent des numéros dans les fiches, la matrice et la VR ; tags, notes, propriétés et sources sont masqués. Les images sont floues en noir et blanc, absentes ou visibles, au choix. Le réglage reste actif à la réouverture de la page et passe du PC au téléphone lié. Les dates des faits, les couleurs, les formes et le lieu sur la carte restent visibles : ils peuvent suffire à reconnaître une affaire.

« Brouillard » estompe ce qui se trouve derrière la sélection, ou derrière le centre s'il n'y en a pas. Quatre intensités, dans le graphe en relief et dans « Carte + temps ».

« Rotation auto » (touche R) fait tourner la scène autour de la sélection, ou de son centre. Elle s'arrête le temps de viser un objet ou de manipuler la vue. En Cardboard, la commande « Rotation » fait la même chose.

« Réinitialiser la vue » (touche 0) remet le zoom, l'angle et l'étendue de la carte à leur départ. Échap : fermer la fiche.

## Commandes en Cardboard

Regarder une cible pendant 1,5 seconde. L'anneau se remplit puis valide. Détourner le regard annule.

Le menu tient dans une pastille « Menu », à gauche et à hauteur des yeux. La regarder ouvre les commandes à cet endroit, sur le côté de la scène. Il se referme après le choix d'un mode, avec « Fermer », ou au bout de 6 secondes sans le regarder. « Approcher », « Reculer » et les dates se répètent tant qu'on les fixe. Pour fermer une fiche : regarder le bouton coloré en bas, fixer le vide à côté, ou appuyer sur B.

## Manette

Une manette Bluetooth reconnue par Android ou par le PC, ou les manettes d'un casque. En VR, le regard reste utilisable en même temps.

| Commande | Effet |
|---|---|
| Stick gauche | Avancer vers où l'on regarde, reculer, aller de côté |
| Stick droit, gauche et droite | Tourner, avec un départ et un arrêt progressifs |
| Stick droit, haut et bas | Monter et descendre |
| Gâchettes | Zoomer et dézoomer |
| Croix gauche et droite | Date précédente ou suivante quand « Temporel » est actif |
| A | Choisir ce que l'on vise, sans attendre |
| B | Fermer la fiche |
| Start | Ouvrir ou fermer le menu en VR |
| X, Y | Rotation automatique, réinitialiser la vue |
| LB, RB | Mode précédent, mode suivant |

Avec la liaison, une manette branchée sur le PC conduit la personne en VR tant que « Suivre le téléphone » est actif. C'est aussi la solution si la manette ne répond pas pendant la VR du téléphone.

## Commandes sur téléphone, sans VR

Les vues sont en bas de l'écran, ou en haut quand le téléphone est couché. « Réglages » ouvre le reste : VR, 2D, mode discret, thème, fond de carte, navigation dans le temps. La loupe ouvre la recherche et le filtre par tag.

| Geste | Graphe et timeline | Cartes |
|---|---|---|
| Un doigt | tourner | déplacer |
| Deux doigts écartés ou rapprochés | zoomer | zoomer |
| Deux doigts qui glissent ensemble | déplacer | incliner, de haut en bas |
| Deux doigts qui pivotent | sans effet | tourner |
| Toucher | choisir | choisir |
| Toucher deux fois, garder le doigt posé et glisser vers le bas ou le haut | zoomer, dézoomer | zoomer, dézoomer |

Les fenêtres se ferment en les tirant vers le bas, en touchant le fond assombri ou avec le bouton retour d'Android.

La fiche est un tiroir : la tirer vers le haut pour la lire en entier, vers le bas pour la réduire à son titre, encore vers le bas pour la fermer.

## Lier le téléphone et le PC

Le PC affiche ce que voit la personne en VR, avec son point de regard. Il faut une webcam sur le PC et les deux appareils sur le même Wi-Fi.

1. PC : « Lier », puis « Je suis sur le PC ». Un code s'affiche.
2. Téléphone : ouvrir ZN3D en HTTPS et toucher « Lier ». La caméra s'ouvre aussitôt : viser le code du PC.
3. Présenter à la webcam le code que le téléphone affiche en réponse.
4. Le dossier ouvert sur le PC est copié sur le téléphone. Sans VR, c'est prêt : le PC affiche ce que le téléphone fait. Pour le Cardboard, ouvrir « Réglages » puis « VR ».

**Sans VR**, le téléphone sert de télécommande tactile. Tourner, zoomer, choisir un élément, changer de vue ou de date se voit aussitôt sur le PC, dans un cadrage adapté à son écran large. La souris du PC peut aussi agir : la dernière vue touchée s'affiche des deux côtés. Garder la page ouverte sur le téléphone, son écran reste allumé pendant la liaison.

**En VR**, le téléphone mène seul le point de vue. Le mode, la sélection, le filtre et les réglages se commandent des deux côtés : un formateur peut choisir un élément sur le PC pour la personne en VR.

« Suivre le téléphone » détache la vue du PC sans couper la liaison. Pour couper, toucher « Relié » puis « Couper la liaison ».

La liaison est directe et chiffrée (WebRTC), sans serveur intermédiaire. Un Wi-Fi public ou d'entreprise qui isole les appareils l'empêche : un partage de connexion depuis le téléphone la rétablit.

## Gros dossiers et Datalakes

- À partir de 3 000 éléments, l'affichage passe en mode allégé : pas de flèches ni d'ombres, et seuls les noms des éléments les plus liés à l'écran s'affichent. L'élément choisi et ses voisins passent devant la foule.
- Un Datalake exporté seul s'ouvre directement. S'il accompagne un dossier, le dossier s'ouvre d'abord et l'icône en forme de base de données ajoute ou retire le Datalake.
- Limites d'affichage du Datalake : 100 000 éléments et 200 000 liens sur PC, 20 000 et 30 000 sur téléphone ou quand les deux sont liés. Au-delà, ZN3D garde les éléments les plus liés et la barre d'état l'indique.
- Les liens de même sens entre deux éléments sont réunis en un seul trait, avec leur nombre et leurs dates. La fiche du lien en donne le détail.
- Au-delà de 250 éléments datés, la timeline range les éléments par premier tag, chacun à sa première date. Les liens datés n'y apparaissent qu'à la sélection quand il y en a plus de 1 500.
- Le ZIP n'est pas chargé en mémoire. Les photos et le détail des lignes du Datalake se lisent dans le fichier au moment où tu les affiches : ne déplace pas le fichier pendant la consultation. Une archive chiffrée fait exception, elle est déchiffrée entière en mémoire.

## Confidentialité

Une règle de sécurité dans la page interdit toute connexion hors de son origine, sauf les tuiles de carte. MediaPipe tente d'envoyer des statistiques d'usage à Google : cette règle les bloque. Le fond de carte en ligne est désactivé au départ. Une fois activé, son fournisseur (OpenFreeMap, OpenStreetMap ou Esri) voit la zone affichée. Les bâtiments aussi sont coupés au départ : activés, OpenFreeMap voit la zone affichée. Même règle pour le relief, servi par Amazon Web Services.

## Sources du relief

Tuiles d'altitude « Terrain Tiles » (Mapzen, hébergées par AWS), la source qu'utilise ZeroNeurone. [Mentions demandées par les producteurs](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) :

- ArcticDEM terrain data DEM(s) were created from DigitalGlobe, Inc., imagery and funded under National Science Foundation awards 1043681, 1559691, and 1542736.
- Australia terrain data © Commonwealth of Australia (Geoscience Australia) 2017.
- Austria terrain data © offene Daten Österreichs, Digitales Geländemodell (DGM) Österreich.
- Canada terrain data contains information licensed under the Open Government Licence, Canada.
- Europe terrain data produced using Copernicus data and information funded by the European Union, EU-DEM layers.
- Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration.
- Mexico terrain data source: INEGI, Continental relief, 2016.
- New Zealand terrain data Copyright 2011 Crown copyright (c) Land Information New Zealand and the New Zealand Government (All rights reserved).
- Norway terrain data © Kartverket.
- United Kingdom terrain data © Environment Agency copyright and/or database right 2015. All rights reserved.
- United States 3DEP (formerly NED) and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey.
