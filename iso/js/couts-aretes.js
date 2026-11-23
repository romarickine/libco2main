// SPDX-License-Identifier: EUPL-1.2
// Copyright (c) 2026 Lib&CO2 SASU — La carte du sans-voiture, licence EUPL 1.2 (voir iso/LICENCE.md).
// ==========================================================================
// Coût d'un tronçon pour chaque mode : voies praticables, vitesse selon la
// pente, le revêtement et la cyclabilité, sens uniques, pénalités de
// carrefour. Fonctions partagées par le moteur de calcul (moteur-csr.js) et
// le moteur de référence des tests.
// ==========================================================================
import { toblerWalkingSpeed, parkinRotheramCyclingSpeed, BDTOPO_DEFAULT_SPEED, BDTOPO_DEFAULT_SPEED_FALLBACK, BDTOPO_CAR_EXCLUDED_NATURES, BDTOPO_WALK_BIKE_EXCLUDED_NATURES } from "./speed-models.js";

// Vitesse (km/h) en deçà de laquelle une rue est considérée « calme » : le vélo
// peut y circuler à contresens du sens unique (hypothèse, voir sensUniqueApplique).
const SEUIL_RUE_CALME_KMH = 30;

// En contexte urbain : au-delà de cette vitesse, voie rapide, sens unique maintenu pour le vélo (seuil de cadrage, non sourcé).
const SEUIL_VOIE_RAPIDE_URBAINE_KMH = 50;

/**
 * Indique si un tronçon est praticable pour un mode. Exclus pour tous : voies
 * privées et bacs. Voiture : ni chemins, sentiers, escaliers ou pistes
 * cyclables, ni accès physiquement impossible. Marche et vélo : toute voie
 * jusqu'à 110 km/h (au-delà, voie de type autoroute).
 * @param {object} edge  Tronçon du graphe.
 * @param {string} mode  "walk", "bike", "ebike" ou "car".
 * @returns {boolean}
 */
export function isEdgeUsable(edge, mode) {
  // Exclusion pour tous les modes quand l'IGN a explicitement codé la voie
  // comme privée. Couverture incomplète (voir plus haut) : ça écarte les cas
  // connus, mais ne garantit pas l'absence de chemins privés non signalés.
  if (edge.prive) {
    return false;
  }
  // Bac et liaisons maritimes : exclus pour tous les modes. Ni la marche ni
  // le vélo ne peuvent traverser l'eau, et même en voiture une traversée en
  // bac implique une attente d'horaire non modélisée — la BD TOPO® les code
  // comme un tronçon de route ordinaire (nature = "Bac ou liaison
  // maritime"), ce qui laissait le tracé vélo/VAE longer la côte via ces
  // liaisons comme s'il s'agissait d'une route classique.
  if (edge.nature === "Bac ou liaison maritime") {
    return false;
  }
  if (mode === "car") {
    if (BDTOPO_CAR_EXCLUDED_NATURES.has(edge.nature)) {
      return false;
    }
    if (edge.accesVL === "Physiquement impossible") {
      return false;
    }
    // Vitesse moyenne VL = 0 : d'après la définition de l'IGN, l'attribut vaut
    // 0 pour les tronçons non ouverts à la circulation ordinaire des véhicules
    // légers (état différent de « En service », accès « Restreint aux ayants
    // droit » ou « Physiquement impossible », escalier, sentier, voie privée,
    // plot amovible, voie de tramway, voie verte, aménagement mixte, piste
    // cyclable, entrée avec gardien, passage barré, barrière sur une voie
    // d'importance 5 ou 6). Source : IGN, BD TOPO® Explorer, classe « Tronçon
    // de route », attribut « Vitesse moyenne VL », édition de septembre 2026
    // (https://bdtopoexplorer.ign.fr/troncon_de_route), lu le 09/11/2026.
    // Ne pas le lire comme « absent » (vitesse par défaut de la nature,
    // 70 km/h pour une route à 1 chaussée) : à Paris, 55 025 tronçons sur
    // 278 026 dans un rayon de 15 km portent cette valeur.
    if (edge.vitesse === 0) {
      return false;
    }
    return true;
  }
  // Marche et vélo : voies de type autoroutier exclues par leur NATURE (la
  // circulation des piétons et des cycles y est interdite d'après le code de la
  // route ; BD TOPO® les code à 95-100 km/h, donc la seule vitesse ne suffit
  // pas, voir BDTOPO_WALK_BIKE_EXCLUDED_NATURES). Pour le reste : autorisés
  // partout, seule limite = vitesse de la voie. Au-delà de 110 km/h, voie à
  // caractère autoroutier ; en dessous, on suppose un accès possible (bas-côté,
  // trottoir, ou simple tolérance) plutôt que d'exclure par nature, ce qui
  // coupait parfois le réseau cyclable à tort (ex. voies rapides urbaines à
  // vitesse modérée) et bornait artificiellement les zones vélo/VAE.
  if (BDTOPO_WALK_BIKE_EXCLUDED_NATURES.has(edge.nature)) {
    return false;
  }
  // Bretelles d'autoroute : même interdiction que l'autoroute (voir
  // marquerBretellesAutoroutieres). Les bretelles de voies rapides ordinaires
  // restent soumises à la règle de vitesse ci-dessous.
  if (edge.bretelleAutoroute) {
    return false;
  }
  const speedKmh = edge.vitesse || BDTOPO_DEFAULT_SPEED[edge.nature] || BDTOPO_DEFAULT_SPEED_FALLBACK;
  return speedKmh <= 110;
}

// Pénalité de franchissement de carrefour : quelques secondes ajoutées à
// chaque nœud où au moins 3 rues se croisent (un vrai carrefour, pas un
// simple sommet de forme le long d'une rue qui tourne). Ça matérialise
// l'écart entre vitesse de croisière (celle des formules Tobler/Parkin-
// Rotheram, mesurées en roulement) et vitesse moyenne de trajet réelle,
// plus faible à cause des arrêts/ralentissements aux intersections.
//
// Plutôt que de classer les zones "urbaine/rurale" à la main, cette pénalité
// reproduit l'effet naturellement : une zone dense a mécaniquement plus de
// carrefours au km, donc une vitesse moyenne de trajet mécaniquement plus
// basse, sans avoir besoin de deviner un indice d'urbanité en plus.
//
// La BD TOPO® ne renseigne pas le type de régulation de chaque carrefour
// (feu, stop, cédez-le-passage) — recherché puis confirmé absent des données
// disponibles, y compris via la couche "carrefour" dédiée, qui ne couvre que
// les échangeurs et ronds-points nommés, pas les carrefours ordinaires.
// À la place, on utilise la HIÉRARCHIE des routes qui se croisent : une route
// principale qui croise une voie nettement moins importante n'est pas
// pénalisée (priorité évidente, pas de ralentissement réel) ; seules deux
// routes de hiérarchie comparable comptent comme un vrai carrefour.
// Valeurs estimées (aucune mesure publiée en secondes pour des carrefours
// ordinaires trouvée le 09/11/2026 : Yan, Maat et van Wee, Transportation 52,
// 2025, donnent des baisses de vitesse ; Yuan et al., Sensors 2023, les seuls
// carrefours à feux).
const JUNCTION_DELAY_SECONDS = { car: 6, walk: 2, bike: 4, ebike: 4 };

// Hiérarchie de repli par nature de voie (1 = le plus important), utilisée
// quand l'attribut officiel BD TOPO® "importance" est absent.
const NATURE_RANK_FALLBACK = {
  "Type autoroutier": 1,
  "Route à 2 chaussées": 2,
  Bretelle: 2.5,
  "Rond-point": 3,
  "Route à 1 chaussée": 3,
  "Piste cyclable": 4,
  "Route empierrée": 4,
  Chemin: 5,
  Sentier: 5,
  Escalier: 5,
};
// Écart de rang au-delà duquel deux routes sont considérées de hiérarchie
// trop différente pour qu'un vrai ralentissement ait lieu (priorité évidente).
// Valeur volontairement resserrée (0.5, pas plus) : au-delà, une route
// ordinaire (rang 3) qui croise une voie rapide de rang 2 était encore
// comptée à tort comme un carrefour "comparable" — testé et corrigé.
const JUNCTION_RANK_THRESHOLD = 0.5;
function edgeRank(edge) {
  if (Number.isFinite(edge.importance)) {
    return edge.importance;
  }
  return NATURE_RANK_FALLBACK[edge.nature] ?? 3;
}

// Cap (direction) entre deux points, en radians (0 = nord, sens horaire) —
// sert à distinguer une route qui continue tout droit après un carrefour
// (même route, tronçon suivant) d'une route qui croise réellement la
// direction de circulation. Sans cette distinction, le tronçon suivant de la
// MÊME route est toujours de rang identique à celui qu'on vient de parcourir,
// donc toujours compté à tort comme un "vrai carrefour" quel que soit le
// seuil de hiérarchie choisi.
function bearingRad(lon1, lat1, lon2, lat2) {
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const lat1r = (lat1 * Math.PI) / 180,
    lat2r = (lat2 * Math.PI) / 180;
  const y = Math.sin(dLon) * Math.cos(lat2r);
  const x = Math.cos(lat1r) * Math.sin(lat2r) - Math.sin(lat1r) * Math.cos(lat2r) * Math.cos(dLon);
  return Math.atan2(y, x);
}
function angleDiffRad(a, b) {
  const d = Math.abs(a - b) % (2 * Math.PI);
  return d > Math.PI ? 2 * Math.PI - d : d;
}
// En dessous de 45° d'écart avec la direction d'arrivée, une route est
// considérée comme un prolongement tout droit (même itinéraire), pas un
// croisement à négocier — au-dessus, c'est une route qui coupe réellement la
// trajectoire.
const STRAIGHT_THROUGH_TOLERANCE_RAD = (45 * Math.PI) / 180;

// Pénalité de vitesse selon la nature de la surface (sourcée).
// Vélo et VAE : rapport des vitesses médianes mesurées à Hambourg par type de
// revêtement (Schuhmacher, Wilkes, Kagerbauer, Vortisch, « Cycling Speeds in
// Urban Traffic », Findings, 2025, doi:10.32866/001c.141204, tableau 1,
// 91 083 segments) : enrobé 20,7 km/h, gravier 17,8 (×0,86), non revêtu
// 17,6 (×0,85). Correspondance avec la BD TOPO® : « Route empierrée » →
// gravier ; « Chemin » et « Sentier » → non revêtu (l'étude ne distingue pas
// les sentiers étroits). L'étude ne sépare pas vélo et VAE : mêmes facteurs.
// Marche : aucune pénalité, la fonction de Tobler (1993) étant établie sur des
// sentiers de randonnée (sa réduction « hors sentier », ×0,6, ne s'applique
// pas à une voie de la BD TOPO®).
const SURFACE_SPEED_FACTOR = {
  bike: { "Route empierrée": 17.8 / 20.7, Chemin: 17.6 / 20.7, Sentier: 17.6 / 20.7 },
  ebike: { "Route empierrée": 17.8 / 20.7, Chemin: 17.6 / 20.7, Sentier: 17.6 / 20.7 },
  walk: {},
};
function surfaceFactor(nature, mode) {
  const table = SURFACE_SPEED_FACTOR[mode];
  return (table && table[nature]) || 1.0;
}

// Cyclabilité rue par rue : sur une voie
// ouverte aux voitures sans aménagement cyclable (circulation mêlée), le vélo
// et le VAE roulent moins vite. Jafari et al. (Journal of Cycling and
// Micromobility Research, 2024 ; Melbourne, données Strava de 31 222
// cyclistes, régression sur 7 547 tronçons, tableau 2) : −0,73 km/h en
// circulation mêlée par rapport à une bande cyclable (p < 0,001), pour une
// vitesse de référence de 21,09 km/h, soit −3,5 % ; appliqué en proportion.
// Les autres types (piste séparée +0,80, voie hors route −0,40) ne diffèrent
// pas significativement de la bande : pas d'écart retenu.
export const FACTEUR_CIRCULATION_MELEE = 1 - 0.73 / 21.09;
function facteurCyclabilite(edge, mode) {
  if (mode !== "bike" && mode !== "ebike") return 1;
  return !edge.amenagementCyclable && isEdgeUsable(edge, "car") ? FACTEUR_CIRCULATION_MELEE : 1;
}

/**
 * Le sens unique d'un tronçon s'impose-t-il à ce mode ? Voiture : toujours.
 * Marche : jamais. Vélo et VAE : oui sur les ronds-points ; ailleurs, oui
 * seulement au-delà d'un seuil de vitesse : SEUIL_RUE_CALME_KMH (30) hors
 * contexte urbain, SEUIL_VOIE_RAPIDE_URBAINE_KMH (50) en contexte urbain, où le
 * vélo est supposé pouvoir prendre les sens uniques du centre-ville (le
 * contexte urbain est celui détecté autour de l'adresse, appliqué à toute la
 * carte). Cette
 * tolérance est une HYPOTHÈSE de cadrage :
 * la BD TOPO® n'a pas d'attribut « double sens cyclable » dans les données
 * utilisées, et vitesse_moyenne_vl est une vitesse moyenne, pas une limitation.
 * @param {object} edge @param {string} mode
 * @returns {boolean}
 */
export function sensUniqueApplique(edge, mode, urbain = false) {
  if (edge.sens !== "Sens direct" && edge.sens !== "Sens inverse") {
    return false;
  }
  if (mode === "car") {
    return true;
  }
  if (mode !== "bike" && mode !== "ebike") {
    return false;
  }
  // Ronds-points, bretelles et routes à chaussées séparées : jamais à
  // contresens, même en ville et même lentes : la tolérance urbaine ne vaut
  // que pour les rues ordinaires.
  if (edge.nature === "Rond-point" || edge.nature === "Bretelle" || edge.nature === "Route à 2 chaussées") {
    return true;
  }
  const vitesse = edge.vitesse || BDTOPO_DEFAULT_SPEED[edge.nature] || BDTOPO_DEFAULT_SPEED_FALLBACK;
  // Contexte urbain : le vélo peut prendre les sens uniques, sauf voies rapides.
  const seuil = urbain ? SEUIL_VOIE_RAPIDE_URBAINE_KMH : SEUIL_RUE_CALME_KMH;
  return vitesse > seuil;
}

/** Pénalité de carrefour d'un mode (secondes). */
export function delaiCarrefour(mode) {
  return JUNCTION_DELAY_SECONDS[mode] || 0;
}

/**
 * Pente d'un tronçon (de `from` vers `to`), plafonnée à ±35% : au-delà, c'est
 * presque toujours une anomalie de données (décalage d'altimétrie, valeur
 * aberrante) plutôt qu'une vraie pente de rue — sans ce garde-fou, une seule
 * valeur d'altitude fausse peut réduire la vitesse calculée à quasi zéro sur
 * les arêtes voisines et effondrer tout le calcul (zones réduites à quelques
 * hexagones). Indépendante du mode : calculée une fois par tronçon.
 */
export function penteArete(edge, elevations) {
  const elevA = elevations.get(edge.from) ?? 0;
  const elevB = elevations.get(edge.to) ?? 0;
  const rawGrade = (elevB - elevA) / edge.length;
  return Math.max(-0.35, Math.min(0.35, rawGrade));
}

/**
 * Coûts (secondes) d'un tronçon praticable dans chaque sens pour un mode, et
 * sens interdits. Écrit dans `out` (réutilisé, pour ne pas créer un objet par
 * tronçon) : { costForward, costBackward, forwardOnly, backwardOnly }.
 */
export function coutsArete(edge, grade, mode, urbain, out = {}) {
  if (mode === "car") {
    const speedKmh = edge.vitesse || BDTOPO_DEFAULT_SPEED[edge.nature] || BDTOPO_DEFAULT_SPEED_FALLBACK;
    const cost = edge.length / ((speedKmh * 1000) / 3600);
    out.costForward = cost;
    out.costBackward = cost;
  } else if (mode === "walk") {
    const factor = surfaceFactor(edge.nature, "walk");
    out.costForward = edge.length / ((toblerWalkingSpeed(grade) * factor * 1000) / 3600);
    out.costBackward = edge.length / ((toblerWalkingSpeed(-grade) * factor * 1000) / 3600);
  } else {
    const isElectric = mode === "ebike";
    const factor = surfaceFactor(edge.nature, mode) * facteurCyclabilite(edge, mode);
    out.costForward = edge.length / ((parkinRotheramCyclingSpeed(grade, isElectric) * factor * 1000) / 3600);
    out.costBackward = edge.length / ((parkinRotheramCyclingSpeed(-grade, isElectric) * factor * 1000) / 3600);
  }
  // Le sens de circulation (SENS) de la BD TOPO® est défini pour les
  // véhicules légers. Il s'applique à la voiture, au vélo et au VAE (voir
  // sensUniqueApplique) ; la marche reste
  // bidirectionnelle sur chaque tronçon.
  const oneWay = sensUniqueApplique(edge, mode, urbain);
  out.forwardOnly = oneWay && edge.sens === "Sens direct";
  out.backwardOnly = oneWay && edge.sens === "Sens inverse";
  return out;
}

/**
 * Une pénalité de carrefour n'est comptée, en arrivant au nœud `to` par
 * `edge` depuis `from`, que si une AUTRE route de hiérarchie comparable CROISE
 * réellement la trajectoire à ce nœud (vrai carrefour à négocier) — ni quand
 * toutes les autres sont nettement moins importantes (priorité évidente), ni
 * quand l'unique route de rang comparable est en fait le prolongement tout
 * droit du même itinéraire (le tronçon suivant d'une route continue a
 * toujours le même rang que celui qu'on vient de parcourir, donc toujours
 * "comparable" à tort si on ne regarde pas aussi la direction). Indépendant
 * du mode (seule la durée de la pénalité en dépend) : le moteur sur tableaux
 * (moteur-csr.js) le calcule une fois par tronçon et par sens.
 */
export function croisementComparable(graph, edge, from, to, nodeIncidentEdges) {
  const arrivingRank = edgeRank(edge);
  const [fromLon, fromLat] = graph.nodeCoords.get(from);
  const [toLon, toLat] = graph.nodeCoords.get(to);
  const arrivalBearing = bearingRad(fromLon, fromLat, toLon, toLat);
  const others = nodeIncidentEdges.get(to) || [];
  return others.some((other) => {
    if (other === edge) {
      return false;
    }
    const [otherLon, otherLat] = graph.nodeCoords.get(other.from === to ? other.to : other.from);
    const otherBearing = bearingRad(toLon, toLat, otherLon, otherLat);
    if (angleDiffRad(arrivalBearing, otherBearing) < STRAIGHT_THROUGH_TOLERANCE_RAD) {
      return false;
    } // prolongement tout droit, pas un croisement
    return edgeRank(other) <= arrivingRank + JUNCTION_RANK_THRESHOLD;
  });
}
