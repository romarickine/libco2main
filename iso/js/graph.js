// SPDX-License-Identifier: EUPL-1.2
// Copyright (c) 2026 Lib&CO2 SASU — La carte du sans-voiture, licence EUPL 1.2 (voir iso/LICENCE.md).
// ==========================================================================
// Graphe : tronçons BD TOPO® (GeoJSON WFS) lus en nœuds et arêtes, carrefours,
// contexte urbain, nœuds de départ (coûts par mode : couts-aretes.js)
// ==========================================================================
import { isEdgeUsable } from "./couts-aretes.js";
import { EARTH_RADIUS, haversineMeters } from "./geo.js";
export { haversineMeters } from "./geo.js";
export { buildCarReachabilityIndex, CAR_GAP_FALLBACK_SPEED_MS, CAR_GAP_MAX_SEARCH_RING, estimateCarTime } from "./voiture-repli.js";
export { isEdgeUsable, FACTEUR_CIRCULATION_MELEE, sensUniqueApplique, delaiCarrefour, penteArete, coutsArete, croisementComparable } from "./couts-aretes.js";

// Passes de lissage des altitudes BD TOPO® (voir lisserAltitudesCSR, moteur-csr.js) : 1, retenue après
// comparaison sur 4 sites le 06/10/2026 (site/validation-lissage-altitudes.md du projet Lib&CO2). [Estimé]
export const PASSES_LISSAGE_ALTITUDE = 1;
// La BD TOPO® ne fournit pas d'identifiant de nœud de carrefour (contrairement
// à OSM) : les carrefours sont reconstitués à partir des coordonnées des
// extrémités de tronçons (creerCarrefours, plus bas).

/**
 * Carrefours du graphe en deux temps :
 * 1. Les extrémités de tronçons aux coordonnées IDENTIQUES forment un même
 *    carrefour : la BD TOPO® donne des coordonnées exactement communes aux
 *    tronçons qui se rejoignent (vérifié sur un rond-point de Saint-Étienne).
 * 2. Seules les extrémités restées isolées (qui ne touchent aucun autre
 *    tronçon) sont raccrochées au carrefour le plus proche à moins de
 *    `toleranceMeters` : c'est la réparation des petits trous du réseau qui
 *    justifiait la tolérance de 12 m.
 * Fusionner chaque extrémité avec le premier nœud trouvé à moins de 12 m
 * réunirait à tort des carrefours distincts (479 sur 3 km autour du centre de
 * Saint-Étienne, 1 234 à Paris 1er ; relevés du 12/11/2026) et casserait les
 * petits ronds-points (entrées à 8-10 m les unes des autres).
 * @param {object[]} features  Tronçons GeoJSON.
 * @param {number} toleranceMeters
 * @returns {{idDe: (lon: number, lat: number) => number, nodeCoords: Map<number, [number, number]>}}
 */
function creerCarrefours(features, toleranceMeters) {
  const cle = (lon, lat) => lon + "," + lat;
  const compte = new Map(); // clé exacte → nombre d'extrémités
  const premier = new Map(); // clé exacte → [lon, lat]
  for (const feature of features) {
    const geom = feature.geometry;
    if (!geom) continue;
    const lignes =
      geom.type === "LineString" ? [geom.coordinates] : geom.type === "MultiLineString" ? geom.coordinates : [];
    for (const c of lignes) {
      if (c.length < 2) continue;
      for (const p of [c[0], c[c.length - 1]]) {
        const k = cle(p[0], p[1]);
        compte.set(k, (compte.get(k) || 0) + 1);
        if (!premier.has(k)) premier.set(k, [p[0], p[1]]);
      }
    }
  }
  const mPerDegLat = 111320;
  const cellule = (lon, lat) => {
    const mPerDegLon = 111320 * Math.cos((lat * Math.PI) / 180);
    return [Math.floor(lon / (toleranceMeters / mPerDegLon)), Math.floor(lat / (toleranceMeters / mPerDegLat))];
  };
  const grille = new Map();
  const nodeCoords = new Map();
  const idParCle = new Map();
  let nextId = 0;
  const creer = (k, [lon, lat]) => {
    const id = nextId++;
    nodeCoords.set(id, [lon, lat]);
    idParCle.set(k, id);
    const [cx, cy] = cellule(lon, lat);
    const g = cx + "_" + cy;
    if (!grille.has(g)) grille.set(g, []);
    grille.get(g).push({ id, lon, lat });
  };
  // 1. Carrefours exacts (au moins deux extrémités au même point).
  for (const [k, n] of compte) if (n >= 2) creer(k, premier.get(k));
  // 2. Extrémités isolées : carrefour le plus proche à moins de la tolérance,
  // sinon nouveau nœud (lui-même candidat pour les suivantes).
  for (const [k, n] of compte) {
    if (n >= 2) continue;
    const [lon, lat] = premier.get(k);
    const [cx, cy] = cellule(lon, lat);
    let meilleur = null,
      dMin = Infinity;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (const cand of grille.get(cx + dx + "_" + (cy + dy)) || []) {
          const d = haversineMeters(lon, lat, cand.lon, cand.lat);
          if (d <= toleranceMeters && d < dMin) {
            dMin = d;
            meilleur = cand.id;
          }
        }
    if (meilleur != null) idParCle.set(k, meilleur);
    else creer(k, [lon, lat]);
  }
  return { idDe: (lon, lat) => idParCle.get(cle(lon, lat)), nodeCoords };
}

/**
 * Transforme les tronçons BD TOPO® (GeoJSON) en graphe : les extrémités
 * proches de moins de nodeSnapTolerance mètres sont fusionnées en un même
 * carrefour (la BD TOPO® ne fournit pas d'identifiant de nœud).
 * @param {object} featureCollection  Réponse du WFS IGN.
 * @param {number} nodeSnapTolerance  Mètres.
 * @returns {{nodeCoords: Map<number, [number, number]>, edges: object[], nodeElev: Map<number, number>}}
 *   nodeElev : altitude (m) des nœuds dont le sommet porte un Z valide (géométrie 3D BD TOPO®).
 */
export function parseIGNRoadsToGraph(featureCollection, nodeSnapTolerance) {
  const snapper = creerCarrefours(featureCollection.features || [], nodeSnapTolerance);
  const edges = [];
  // Altitude par nœud, lue dans la 3e coordonnée des sommets (la BD TOPO®
  // livre des géométries 3D). Valeurs hors de la plage plausible (la BD TOPO®
  // code un Z inconnu par une valeur négative conventionnelle ; 3,3 % des
  // sommets relevés à Vourles le 06/10/2026) : ignorées, complétées ensuite
  // (voir completerAltitudesCSR, moteur-csr.js, et isochrones.js).
  const nodeElev = new Map();
  const noterZ = (id, c) => {
    const z = c[2];
    if (!nodeElev.has(id) && typeof z === "number" && z > -500 && z < 5000) nodeElev.set(id, z);
  };
  // Identifiants négatifs, jamais générés par le snapper (qui compte à partir
  // de 0) : réservés aux points de forme intermédiaires, pour qu'ils ne
  // puissent jamais se fusionner avec un point d'un autre tronçon.
  let privateNodeCounter = -1;
  for (const feature of featureCollection.features || []) {
    const props = feature.properties || {};
    const geom = feature.geometry;
    if (!geom) {
      continue;
    }
    const lineStrings =
      geom.type === "LineString" ? [geom.coordinates] : geom.type === "MultiLineString" ? geom.coordinates : [];
    const nature = props.nature || "";
    const sens = props.sens_de_circulation || props.sens || "Double sens";
    // 0 est une vraie valeur (voie non ouverte à la circulation ordinaire,
    // voir isEdgeUsable) : ne pas la confondre avec un attribut absent.
    const vitesseLue = props.vitesse_moyenne_vl ?? props.vit_moy_vl ?? null;
    const vitesse = vitesseLue == null || vitesseLue === "" ? null : Number(vitesseLue);
    const accesVL = props.acces_vehicule_leger || props.acces_vl || null;
    // Hiérarchie routière officielle BD TOPO® (1 = le plus important). Sert à
    // ne compter une pénalité de carrefour que lorsque deux routes de
    // hiérarchie comparable se croisent — voir edgeRank plus bas.
    const importance = props.importance != null ? parseFloat(props.importance) : null;
    // Couverture incomplète : cet attribut n'est renseigné par l'IGN que
    // lorsqu'un partenaire a fourni l'information — son absence ne garantit
    // donc PAS qu'une voie est publique, seule sa présence à vrai est fiable.
    // Aménagement cyclable d'un côté au moins (bande, piste, double sens…) :
    // toute valeur renseignée par l'IGN compte. Une piste séparée de la
    // chaussée est en général un tronçon à part (nature « Piste cyclable »).
    const amenagementCyclable = !!(props.amenagement_cyclable_gauche || props.amenagement_cyclable_droit);
    const prive = props.prive === true || props.prive === "Vrai" || props.privee === true || props.privee === "Vrai";
    for (const coords of lineStrings) {
      const n = coords.length;
      if (n < 2) {
        continue;
      }
      // Seules les DEUX EXTRÉMITÉS d'un tronçon correspondent à de vraies
      // intersections dans la topologie BD TOPO® (deux tronçons qui se
      // croisent partagent un point de départ/arrivée commun, confirmé dans
      // la documentation IGN). Les points de forme intermédiaires (lissage
      // de la géométrie d'une courbe) n'en sont pas — les fusionner avec un
      // point proche d'un AUTRE tronçon crée de faux carrefours, en
      // particulier sur une route à chaussées séparées où les deux sens de
      // circulation ont des points de forme à quelques mètres l'un de
      // l'autre tout du long (confirmé : IGN saisit un tracé par chaussée
      // pour ces routes) : sans cette distinction, une route rapide sans
      // aucune intersection réelle peut accumuler des dizaines de pénalités
      // de carrefour totalement artificielles.
      const nodeIds = new Array(n);
      nodeIds[0] = snapper.idDe(coords[0][0], coords[0][1]);
      nodeIds[n - 1] = snapper.idDe(coords[n - 1][0], coords[n - 1][1]);
      for (let i = 1; i < n - 1; i++) {
        const id = privateNodeCounter--;
        snapper.nodeCoords.set(id, [coords[i][0], coords[i][1]]);
        nodeIds[i] = id;
      }
      for (let i = 0; i < n; i++) noterZ(nodeIds[i], coords[i]);
      for (let i = 0; i < n - 1; i++) {
        const [lon1, lat1] = coords[i];
        const [lon2, lat2] = coords[i + 1];
        const idA = nodeIds[i],
          idB = nodeIds[i + 1];
        const length = haversineMeters(lon1, lat1, lon2, lat2);
        if (length <= 0 || idA === idB) {
          continue;
        }
        edges.push({ from: idA, to: idB, length, nature, sens, vitesse, accesVL, prive, importance, amenagementCyclable });
      }
    }
  }
  marquerBretellesAutoroutieres(edges);
  return { nodeCoords: snapper.nodeCoords, edges, nodeElev };
}

/**
 * Marque les bretelles d'autoroute (`edge.bretelleAutoroute = true`) : la BD
 * TOPO® code toutes les bretelles avec la même nature « Bretelle », qu'elles
 * desservent une autoroute ou une simple voie rapide. On retient comme
 * bretelle d'autoroute toute chaîne de tronçons « Bretelle » reliée, par un
 * nœud commun, à un tronçon « Type autoroutier » (parcours de proche en proche
 * le long des bretelles). La marche et le vélo y sont interdits comme sur
 * l'autoroute elle-même (code de la route, art. R. 412-7 et R. 421-2).
 * Modifie les tronçons en place.
 * @param {object[]} edges
 */
export function marquerBretellesAutoroutieres(edges) {
  const bretellesParNoeud = new Map();
  const depart = [];
  const vus = new Set();
  for (const e of edges) {
    if (e.nature === "Bretelle") {
      for (const n of [e.from, e.to]) {
        if (!bretellesParNoeud.has(n)) bretellesParNoeud.set(n, []);
        bretellesParNoeud.get(n).push(e);
      }
    } else if (e.nature === "Type autoroutier") {
      for (const n of [e.from, e.to]) {
        if (!vus.has(n)) {
          vus.add(n);
          depart.push(n);
        }
      }
    }
  }
  const pile = depart;
  while (pile.length) {
    const n = pile.pop();
    for (const e of bretellesParNoeud.get(n) || []) {
      if (e.bretelleAutoroute) continue;
      e.bretelleAutoroute = true;
      for (const m of [e.from, e.to]) {
        if (!vus.has(m)) {
          vus.add(m);
          pile.push(m);
        }
      }
    }
  }
}

/**
 * Pour chaque nœud, la liste des arêtes (objets, pas seulement leur rang) qui
 * s'y rejoignent — sert à déterminer, pour une arête d'arrivée donnée, si
 * une AUTRE arête de hiérarchie comparable existe à ce nœud (vrai carrefour)
 * ou si toutes les autres sont nettement moins importantes (simple croisement
 * sans ralentissement réel).
 */
export function computeNodeIncidentEdges(graph) {
  const incident = new Map();
  const add = (nodeId, edge) => {
    if (!incident.has(nodeId)) {
      incident.set(nodeId, []);
    }
    incident.get(nodeId).push(edge);
  };
  for (const edge of graph.edges) {
    add(edge.from, edge);
    add(edge.to, edge);
  }
  return incident;
}

/**
 * Nombre de tronçons reliés à chaque nœud (3 ou plus : carrefour).
 * @param {{edges: object[]}} graph
 * @returns {Map<number, number>}
 */
export function computeNodeDegrees(graph) {
  const degrees = new Map();
  for (const edge of graph.edges) {
    degrees.set(edge.from, (degrees.get(edge.from) || 0) + 1);
    degrees.set(edge.to, (degrees.get(edge.to) || 0) + 1);
  }
  return degrees;
}

// Classification ville/campagne par densité de carrefours autour du point de
// départ — sans appel réseau supplémentaire (le graphe est déjà téléchargé à
// ce stade), donc sans coût de temps ni d'incertitude. Seuil recalibré sur
// des mesures réelles (nombre de carrefours à moins de 600 m rapporté par
// l'outil) : Bonneval (Eure-et-Loir, bourg rural, 74) et Vassieux-en-Vercors
// (hameau de montagne, 24) doivent être classés ruraux, alors qu'Andrézieux-
// Bouthéon (périurbain dense, 167), Saint-Étienne (235), Lyon Croix-Rousse
// (287) et Paris République (217) doivent rester urbains — un seuil de 120
// sépare correctement les deux groupes sur cet échantillon. L'ancien seuil
// (20) classait à tort Bonneval et Vassieux comme urbains.
export const URBAN_CLASSIFICATION_RADIUS_M = 600;
const URBAN_CLASSIFICATION_JUNCTION_THRESHOLD = 120;
/**
 * Classe l'origine en milieu urbain ou non, selon le nombre de carrefours
 * dans un rayon de URBAN_CLASSIFICATION_RADIUS_M ; sert à choisir le temps
 * de stationnement ajouté aux trajets en voiture.
 * @param {object} graph @param {Map<number, number>} nodeDegrees
 * @param {number} originLon @param {number} originLat
 * @returns {{isUrban: boolean, junctionCount: number}}
 */
export function classifyUrbanContext(graph, nodeDegrees, originLon, originLat) {
  let junctionCount = 0;
  // Tri rapide sans effet sur le compte : la distance sur la sphère est au
  // moins l'écart de latitude (R·|Δφ|) ; marge de 10⁻⁶ pour les arrondis.
  const ecartLatMax = (URBAN_CLASSIFICATION_RADIUS_M * 1.000001) / ((EARTH_RADIUS * Math.PI) / 180);
  for (const [id, [lon, lat]] of graph.nodeCoords) {
    if (Math.abs(lat - originLat) > ecartLatMax) {
      continue;
    }
    if ((nodeDegrees.get(id) || 0) < 3) {
      continue;
    } // pas un carrefour, juste un sommet de forme
    if (haversineMeters(originLon, originLat, lon, lat) <= URBAN_CLASSIFICATION_RADIUS_M) {
      junctionCount++;
    }
  }
  return { isUrban: junctionCount >= URBAN_CLASSIFICATION_JUNCTION_THRESHOLD, junctionCount };
}

/**
 * Contexte urbain tronçon par tronçon : même
 * règle que classifyUrbanContext (au moins 120 carrefours à moins de 600 m),
 * appliquée au milieu de chaque tronçon. Sert à n'appliquer la congestion
 * voiture (COEF_TEMPS_VOITURE_URBAIN) qu'en ville : une carte partie d'une
 * adresse urbaine qui déborde sur la campagne y garde les vitesses BD TOPO®,
 * et inversement une carte partie de la campagne compte la congestion dans
 * la ville voisine.
 * Calcul approché sur une grille de 100 m : carrefours comptés par case, puis
 * sommés sur le disque de cases dont le centre est à 600 m au plus de la case
 * du tronçon (écart d'environ une demi-case au bord du disque). En bordure du
 * réseau téléchargé, les carrefours hors du carré ne sont pas comptés : les
 * tronçons du bord peuvent être classés ruraux à tort, à 15 km ou plus du
 * point dans les grandes villes.
 * @param {object} graph @param {Map<number, number>} nodeDegrees
 * @returns {Uint8Array} 1 si le tronçon (index dans graph.edges) est urbain.
 */
export function tronconsUrbains(graph, nodeDegrees) {
  const CASE_M = 100;
  const n = graph.edges.length;
  const urbain = new Uint8Array(n);
  if (!n) return urbain;
  // Projection locale équirectangulaire autour de la latitude moyenne.
  let latMoy = 0,
    k = 0;
  for (const [, [, lat]] of graph.nodeCoords) {
    latMoy += lat;
    k++;
  }
  latMoy /= k || 1;
  const mParDegLat = (EARTH_RADIUS * Math.PI) / 180;
  const mParDegLon = mParDegLat * Math.cos((latMoy * Math.PI) / 180);
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const [, [lon, lat]] of graph.nodeCoords) {
    const x = lon * mParDegLon,
      y = lat * mParDegLat;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const nx = Math.floor((maxX - minX) / CASE_M) + 1;
  const ny = Math.floor((maxY - minY) / CASE_M) + 1;
  const caseDe = (lon, lat) => [
    Math.min(nx - 1, Math.max(0, Math.floor((lon * mParDegLon - minX) / CASE_M))),
    Math.min(ny - 1, Math.max(0, Math.floor((lat * mParDegLat - minY) / CASE_M))),
  ];
  // Sommes cumulées par ligne : cumul[j * (nx + 1) + i] = carrefours des
  // cases 0..i-1 de la ligne j.
  const compte = new Uint32Array(nx * ny);
  for (const [id, [lon, lat]] of graph.nodeCoords) {
    if ((nodeDegrees.get(id) || 0) < 3) continue;
    const [i, j] = caseDe(lon, lat);
    compte[j * nx + i]++;
  }
  const cumul = new Uint32Array((nx + 1) * ny);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) cumul[j * (nx + 1) + i + 1] = cumul[j * (nx + 1) + i] + compte[j * nx + i];
  }
  const r = URBAN_CLASSIFICATION_RADIUS_M / CASE_M;
  const demiLargeur = [];
  for (let dj = -r; dj <= r; dj++) demiLargeur.push([dj, Math.floor(Math.sqrt(r * r - dj * dj))]);
  for (let e = 0; e < n; e++) {
    const edge = graph.edges[e];
    const a = graph.nodeCoords.get(edge.from),
      b = graph.nodeCoords.get(edge.to);
    if (!a || !b) continue;
    const [ci, cj] = caseDe((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    let total = 0;
    for (const [dj, w] of demiLargeur) {
      const j = cj + dj;
      if (j < 0 || j >= ny) continue;
      const i0 = Math.max(0, ci - w),
        i1 = Math.min(nx - 1, ci + w);
      total += cumul[j * (nx + 1) + i1 + 1] - cumul[j * (nx + 1) + i0];
    }
    if (total >= URBAN_CLASSIFICATION_JUNCTION_THRESHOLD) urbain[e] = 1;
  }
  return urbain;
}

/**
 * Nœuds carrossables les plus proches d'un point (au plus `nombre`, du plus
 * proche au plus lointain, à moins de `maxDistM`), hors des nœuds `exclus` :
 * extrémités de tronçons ouverts à la voiture (isEdgeUsable « car »). Sert au
 * « parking en lisière » quand l'adresse est hors du réseau voiture (zone
 * piétonne, sentier, escalier…).
 * @returns {Array<{node: number, distanceMeters: number}>}
 */
export function noeudsCarrossablesProches(graph, lon, lat, exclus, maxDistM, nombre) {
  const vus = new Set();
  const liste = [];
  for (const edge of graph.edges) {
    if (!isEdgeUsable(edge, "car")) continue;
    for (const n of [edge.from, edge.to]) {
      if (vus.has(n) || (exclus && exclus.has(n))) continue;
      vus.add(n);
      const [nlon, nlat] = graph.nodeCoords.get(n);
      const d = haversineMeters(lon, lat, nlon, nlat);
      if (d < maxDistM) liste.push({ node: n, distanceMeters: d, ordre: liste.length });
    }
  }
  // Égalité de distance : ordre de rencontre.
  liste.sort((a, b) => a.distanceMeters - b.distanceMeters || a.ordre - b.ordre);
  return liste.slice(0, nombre).map(({ node, distanceMeters }) => ({ node, distanceMeters }));
}

/**
 * Nœud de départ : le plus proche du point parmi ceux qu'on peut quitter à
 * pied ou à vélo. Même nœud que findNearestNode dans le cas courant ; diffère
 * seulement quand le nœud le plus proche est sur une voie interdite à pied et
 * à vélo (relevé du 10/11/2026 : place de la Liberté à Toulon, au-dessus du
 * tunnel autoroutier de la traversée de Toulon). Rend null s'il n'y en a pas.
 */
export function noeudDepartPraticable(graph, incidents, lon, lat) {
  let best = null,
    bestDist = Infinity;
  for (const [id, [nlon, nlat]] of graph.nodeCoords) {
    const d = haversineMeters(lon, lat, nlon, nlat);
    if (d >= bestDist) continue;
    const es = incidents.get(id) || [];
    if (!es.some((e) => isEdgeUsable(e, "walk") || isEdgeUsable(e, "bike"))) continue;
    bestDist = d;
    best = id;
  }
  return best;
}

/**
 * Nœud du graphe le plus proche d'un point (recherche exhaustive).
 * @param {object} graph @param {number} lon @param {number} lat
 * @returns {number|null} Identifiant du nœud.
 */
export function findNearestNode(graph, lon, lat) {
  let best = null,
    bestDist = Infinity;
  for (const [id, [nlon, nlat]] of graph.nodeCoords) {
    const d = haversineMeters(lon, lat, nlon, nlat);
    if (d < bestDist) {
      bestDist = d;
      best = id;
    }
  }
  return best;
}

