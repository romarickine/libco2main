# Historique des commentaires du code

Les commentaires du code décrivent l'existant. Les passages qui racontaient l'histoire d'un choix (date, décision du porteur du projet, ancienne valeur) en ont été retirés le 22/11/2026 et sont conservés ici, tels qu'ils étaient, fichier par fichier. L'historique détaillé des modifications est dans les messages de commit (`git log`).

## `.htaccess`

> Leaflet (page iso) est hébergé sur le site depuis le 03/11/2026

## `assets/css/accueil.css`

> Accueil (index.html) — agencement « proposition B » retenu le 03/11/2026 :

## `cab/css/methodologie.css`

> repérer les postes dans les longs tableaux (05/11/2026).

## `cab/css/style.css`

> === Écran d'introduction (refonte du 03/11/2026 : aligné à gauche, grand titre) === Deux champs par ligne quand c'est possible (03/11/2026) ; une colonne sur Cases de saisie réduites de moitié pour aérer le formulaire (03/11/2026) : Message de correction d'une saisie hors bornes (ui/commun.js, 05/11/2026). Points clés de l'accueil de Cab en cases vert clair (05/11/2026).

## `cab/css/variables.css`

> --couleur-info: var(--lc-bleu-info); /* était #4E8FA3 (3.6:1) → 4.72:1

## `cab/js/calcul.js`

> Depuis le 12/11/2026, la fabrication des voitures est présentée en Construction du bâtiment (12/11/2026) : carbone de construction amorti sur Seuil d'affichage (décision du porteur, 12/11/2026) : seules les ce qui reste (shared/js/plan-actions.js, décision du porteur, 12/11/2026).

## `cab/js/etat-initial.js`

> Bâtiment (12/11/2026) : 0 = non renseigné, aucune émission comptée.

## `cab/js/main.js`

> Bouton « Signaler un bug / suggestion » (e-mail pré-rempli, 14/11/2026).

## `cab/js/ui/commun.js`

> (Découpé de ui.js en septembre 2026 : un fichier par responsabilité.) Pictogrammes des familles et postes. Plus affichés depuis la refonte du 03/11/2026 (les émojis alourdissaient l'interface) ; conservés pour un usage éventuel. Bornes (05/11/2026, shared/js/bornes-saisie.js) : pendant la frappe, le

## `cab/js/ui/ecran-resultats.js`

> (Découpé de ui.js en septembre 2026 : un fichier par responsabilité.)

## `iso/css/style.css`

> Bloc « Méthode » replié sous le bouton Calculer (06/10/2026 : le bouton était

## `iso/css/variables.css`

> Cadres et lignes en vert sombre (demande du porteur, 09/11/2026), champs compris.

## `iso/js/cache-tuiles.js`

> const VERSION_BASE = 2; // 2 : magasin des altitudes (09/11/2026)

## `iso/js/config.js`

> gardées, marquées estimées (choix du porteur, 09/11/2026). Congestion voiture en ville (choix du porteur, 14/11/2026 ; revue dans règle que DELAY_CAR_MIN_URBAN, appliquée au milieu de chaque tronçon ; choix du porteur, 14/11/2026), le temps de chaque tronçon voiture, pénalité de 12 km depuis le 14/11/2026 (11,5 km avant ; choix du porteur) : en heure de pointe, les villes moyennes mesurées vont jusqu'à 9,6 à 10,8 km Très dense (≥ 300 carrefours) : 15 km d'emblée. Ramené à 11,5 km le 14/11/2026 (zones de 8,5 km au plus à Paris et Lyon sans congestion), puis remis à 15 km le même jour avec la congestion voiture en ville (COEF_TEMPS_VOITURE_URBAIN), qui agrandit fortement les zones : mesures du même jour, centres de Paris 14 à 16 km en heure de pointe, 11 à 14 km en moyenne de la journée (rayons-communes.js). Rayon maximal : 22 km (choix du porteur, 15/11/2026), atteint seulement par cartes.gouv.fr] ; 29 auparavant, sans marge, alors que des refus 429 ont déjà été observés en rafale (voir ign-api.js). [Estimé : marge prudente, 06/10/2026] Mode « toutes zones gagnantes » (choix du porteur du projet, 09/10/2026) :

## `iso/js/couts-aretes.js`

> Avant le 09/11/2026, 0 était lu comme « absent » et remplacé par la vitesse par défaut de la nature (70 km/h pour une route à 1 chaussée) : à Paris, 55 025 tronçons sur 278 026 dans un rayon de 15 km. carrefours à feux). Gardées par choix du porteur, 09/11/2026. Pénalité de vitesse selon la nature de la surface (09/11/2026, sourcée). pas à une voie de la BD TOPO®). Valeurs précédentes (0,35 à 0,95) sans source. Cyclabilité rue par rue (choix du porteur, 12/11/2026) : sur une voie vélo est supposé pouvoir prendre les sens uniques du centre-ville (choix du porteur du projet, 01/10/2026 ; le contexte urbain est celui détecté autour de l'adresse, appliqué à toute la carte). Cette tolérance est une HYPOTHÈSE de cadrage (choix du porteur du projet, 01/10/2026) : contresens, même en ville et même lentes (demande du porteur du projet, 09/10/2026) — la tolérance urbaine ne vaut que pour les rues ordinaires. véhicules légers. Il s'applique à la voiture et, depuis le 01/10/2026, au vélo et au VAE (voir sensUniqueApplique) ; la marche reste

## `iso/js/fond-carte.js`

> morceaux de carte non chargés (04/11/2026). Ici, chaque tuile a un délai

## `iso/js/graph.js`

> Carrefours du graphe en deux temps (correctif du 12/11/2026) : Auparavant, chaque extrémité était fusionnée avec le PREMIER nœud trouvé à moins de 12 m : deux carrefours réels distincts étaient fusionnés (479 sur 3 km autour du centre de Saint-Étienne, 1 234 à Paris 1er ; relevés du 12/11/2026), ce qui cassait notamment les petits ronds-points (entrées à 8-10 m les unes des autres) et bloquait la voiture, tenue au sens unique. Contexte urbain tronçon par tronçon (choix du porteur, 14/11/2026) : même

## `iso/js/ign-reseau.js`

> amenagement_cyclable_* (ajoutés le 12/11/2026, cyclabilité rue par rue, voir graph.js) : l'adresse des pages change, le cache des tuiles se refait une fois. Téléchargement par tuiles fixes (04/11/2026). Une grande emprise demandée

## `iso/js/ilots.js`

> projet (09/10/2026) ; valeurs des seuils calibrées sur nos propres sites

## `iso/js/isochrones.js`

> @param {object} opts  { lon, lat, networkRadiusMeters, (elevationGridSpacingMeters : ignoré depuis le 06/10/2026), bat la voiture). Hypothèse posée par le porteur du projet (29/09/2026), non Plafond de recherche atteint (choix du porteur, 14/11/2026 : le signaler

## `iso/js/main.js`

> Bouton « Signaler un bug / suggestion » (e-mail pré-rempli, 14/11/2026),

## `iso/js/reseau-carte.js`

> (zones marche, vélo et VAE vides sinon). Choix du porteur, 09/11/2026. Le

## `iso/js/speed-models.js`

> deux dans les mêmes conditions). Choix du porteur, 09/11/2026 (auparavant 25 km/h, la vitesse de coupure légale de l'assistance). Puissance déduite Vitesses moyennes de roulage (choix du porteur, 12/11/2026) : Schleinitz

## `iso/js/ui-resume.js`

> Message à l'usager : « Calcul terminé. » seulement (choix du porteur, 14/11/2026 : les diagnostics ne lui apprennent rien). Le détail

## `iso/js/ui.js`

> (GetCapabilities du WMTS, 04/11/2026). Légende : seule la limite de durée est montrée à l'usager (choix du porteur, 14/11/2026) ; taille de zone et bord atteint vont dans la console. choisi d'abord, l'autre ensuite en arrière-plan, sur le même réseau (choix du porteur, 14/11/2026). La liste « Moment du trajet » bascule alors d'une carte à l'autre sans nouveau calcul.

## `iso/js/voiture-repli.js`

> calcul (09/11/2026 ; auparavant 4,5 km/h, sans source).

## `msp/css/style-msp.css`

> Cases de saisie réduites de moitié pour aérer le formulaire (03/11/2026) : Même bleu que les autres boutons de MSP (couleur de l'outil, 03/11/2026).

## `msp/js/calcul-msp.js`

> usages, comme pour les cabinets de santé dans Cab. Remplace le 03/11/2026 la catégorie « Commerce et service de détail » (choix du porteur du projet). Immobilisations (12/11/2026) : la construction du bâtiment et la

## `msp/js/data/facteurs-emission-msp.js`

> Facteurs véhicules (usage / fabrication) et bâtiment : déplacés dans le socle le 12/11/2026 (shared/js/data/facteurs-emission.js), communs avec Lib&CO2 Cab. Réexportés ici pour les modules MSP.

## `msp/js/export/affiche.js`

> (Découpé de ui-msp.js en septembre 2026 : un fichier par responsabilité.)

## `msp/js/export/archive.js`

> (Découpé de ui-msp.js en septembre 2026 : un fichier par responsabilité.) Depuis le 12/11/2026 : local = énergie ; déplacements = usage ;

## `msp/js/export/excel.js`

> (Découpé de ui-msp.js en septembre 2026 : un fichier par responsabilité.)

## `msp/js/export/plan-actions-rtf.js`

> (Découpé de ui-msp.js en septembre 2026 : un fichier par responsabilité.)

## `msp/js/main-msp.js`

> Bouton « Signaler un bug / suggestion » (e-mail pré-rempli, 14/11/2026).

## `msp/js/ui/commun.js`

> (Découpé de ui-msp.js en septembre 2026 : un fichier par responsabilité.)

## `msp/js/ui/ecran-actions.js`

> (Découpé de ui-msp.js en septembre 2026 : un fichier par responsabilité.) kilomètres par mode, chauffage du local. null pour un résultat calculé avant le 12/11/2026 (sans ce détail) : les actions gardent alors l'ancien calcul. concerne (décision du porteur, 12/11/2026) : trajets par mode pour les déploiement (décision du porteur, 12/11/2026) ; oui sans bilan calculé ou

## `msp/js/ui/ecran-resultats.js`

> (Découpé de ui-msp.js en septembre 2026 : un fichier par responsabilité.)

## `msp/js/ui/ecrans-saisie.js`

> (Découpé de ui-msp.js en septembre 2026 : un fichier par responsabilité.) Bornes des champs (shared/js/bornes-saisie.js, 05/11/2026) : attribut max

## `msp/js/ui/evenements.js`

> (Découpé de ui-msp.js en septembre 2026 : un fichier par responsabilité.)

## `msp/js/ui/graphiques-svg.js`

> (Découpé de ui-msp.js en septembre 2026 : un fichier par responsabilité.)

## `msp/js/ui/infobulles.js`

> (Découpé de ui-msp.js en septembre 2026 : un fichier par responsabilité.)

## `shared/css/signalement.css`

> téléphone (≤ 600 px) : rond de 36 px « ?! » (décision du porteur, 14/11/2026).

## `shared/css/tokens.css`

> Deuxième audit (26/09/2026, tests/navigateur/accessibilite.cjs) : texte Vert clair opaque (05/11/2026, demande du porteur : pages trop sobres) : --lc-fond: #ffffff; /* fond des pages (blanc depuis la refonte du 03/11/2026 ; était #f7f5f0) Bandeau commun à toutes les pages sauf l'accueil (refonte du 03/11/2026) :

## `shared/js/bornes-saisie.js`

> Bornes des champs numériques de Cab et MSP (05/11/2026)

## `shared/js/data/facteurs-emission.js`

> Communs à Lib&CO2 Cab et MSP depuis le 12/11/2026 (auparavant dans msp/js/data/facteurs-emission-msp.js). dans les déplacements, la fabrication passe en immobilisations (décision du porteur, 12/11/2026 : « reclasser la part au km », totaux inchangés). Les

## `shared/js/data/zonage-insee.js`

> DÉCISION (27/09/2026, arbitrage du porteur de projet) : le zonage INSEE

## `shared/js/plan-actions.js`

> Lib&CO2 Cab et MSP (décisions du porteur, 12/11/2026).

## `shared/js/signalement.js`

> message prêt (décision du porteur, 14/11/2026 : e-mail pré-rempli, rien ne
