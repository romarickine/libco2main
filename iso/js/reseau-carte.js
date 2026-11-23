// SPDX-License-Identifier: EUPL-1.2
// Copyright (c) 2026 Lib&CO2 SASU — La carte du sans-voiture, licence EUPL 1.2 (voir iso/LICENCE.md).
// ==========================================================================
// Réseau d'une carte : sonde de densité, téléchargement du réseau IGN,
// graphe, altitudes et préparation du moteur (tout ce qui ne dépend que du
// point et du rayon) ; pause rendue au navigateur entre deux étapes.
// ==========================================================================
import { isEdgeUsable, parseIGNRoadsToGraph, findNearestNode, noeudDepartPraticable, computeNodeDegrees, classifyUrbanContext, computeNodeIncidentEdges } from "./graph.js";
import { preparerReseau, connexiteBruteCSR } from "./moteur-csr.js";
import { completerAltitudesCSR, lisserAltitudesCSR } from "./altitudes-csr.js";
import { fetchIGNRoads, etendreIGNRoads, fetchElevations } from "./ign-api.js";

export const MESSAGE_DEPART_REFUSE =
  "Ce point est sur une voie interdite à pied et à vélo (bretelle, voie rapide…). Choisissez une adresse ou un point sur une rue ordinaire.";

// Point de départ refusé s'il n'y a aucun nœud praticable à pied ou à vélo
// (zones marche, vélo et VAE vides sinon). Le
// départ est rattaché au nœud praticable le plus proche (noeudDepartPraticable),
// et non au nœud le plus proche toutes voies confondues : une adresse IGN au-
// dessus d'un tunnel autoroutier (Toulon) était sinon refusée.
export function verifierDepart(tronconsDepart, modesActifs) {
  const ok = (tronconsDepart || []).some((e) => modesActifs.some((m) => isEdgeUsable(e, m)));
  if (!ok) {
    const err = new Error(MESSAGE_DEPART_REFUSE);
    err.departRefuse = true;
    throw err;
  }
}

// Rend la main au navigateur le temps d'une image, pour qu'il ait l'occasion
// de repeindre l'écran (barre de progression, pourcentage) avant de reprendre
// un bloc de calcul synchrone. Sans ça, plusieurs mises à jour de style
// enchaînées sans la moindre pause ne sont JAMAIS affichées à l'écran : le
// navigateur ne peint qu'entre deux tâches JS, pas au milieu d'un script en
// cours d'exécution — seule la dernière valeur posée juste avant une vraie
// pause asynchrone est visible.
//
// Onglet masqué : les navigateurs suspendent requestAnimationFrame et
// ralentissent fortement les minuteries (setTimeout) des onglets en arrière-
// plan. Le calcul restait alors figé tant que l'utilisateur ne revenait pas
// sur l'onglet (constaté le 28/09/2026). Dans ce cas, on rend la main par un
// MessageChannel, qui n'est pas ralenti : rien à repeindre de toute façon.

export function yieldToBrowser() {
  // Dans un Web Worker (calcul-worker.js), rien à repeindre : on rend
  // seulement la main pour laisser passer les messages.
  if (typeof document === "undefined" || document.hidden) {
    return new Promise((resolve) => {
      const canal = new MessageChannel();
      canal.port1.onmessage = () => {
        canal.port1.close(); // libère le canal (sinon il reste ouvert indéfiniment)
        resolve();
      };
      canal.port2.postMessage(null);
    });
  }
  return new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
}

// Sonde légère : télécharge un tout petit réseau (probeRadiusMeters, voir
// NETWORK_RADIUS_PROBE_M dans config.js) autour du point de départ et en
// mesure la densité de carrefours, pour choisir un rayon de réseau principal
// adapté au contexte (voir config.js) avant de lancer le téléchargement
// coûteux. Le calcul du délai voiture urbain/rural, lui, reste fait à part
// sur le réseau principal une fois téléchargé (classification tout aussi
// fiable — la sonde ne mesure que dans les 600 m, largement à l'intérieur
// de n'importe quel rayon principal — mais sans réutiliser ce résultat pour
// éviter de dépendre de l'ordre d'exécution entre les deux fonctions).
export async function probeJunctionDensity(lon, lat, probeRadiusMeters, nodeSnapToleranceMeters, wfsPageSize) {
  const roadsGeoJson = await fetchIGNRoads(lon, lat, probeRadiusMeters, wfsPageSize, () => {});
  const graph = parseIGNRoadsToGraph(roadsGeoJson, nodeSnapToleranceMeters);
  const nodeDegrees = computeNodeDegrees(graph);
  const { junctionCount } = classifyUrbanContext(graph, nodeDegrees, lon, lat);
  // Refus anticipé (voir verifierDepart) sur ce petit réseau, avant de
  // télécharger le réseau complet ; le calcul complet vérifie de nouveau.
  if (graph.nodeCoords.size > 0) {
    const incidents = computeNodeIncidentEdges(graph);
    const origine = noeudDepartPraticable(graph, incidents, lon, lat);
    verifierDepart(origine == null ? [] : incidents.get(origine), ["walk", "bike", "ebike"]);
  }
  return junctionCount;
}

/**
 * Téléchargement, graphe, altitudes et préparation du moteur : tout ce qui
 * ne dépend que du point, du rayon et des données IGN (pas du mode, du sens
 * ni des îlots).
 */
export async function preparerReseauComplet({ lon, lat, networkRadiusMeters, nodeSnapToleranceMeters, wfsPageSize, reseauPrecedent, onProgress }) {
  // Réseau précédent fourni (relance à un rayon plus grand, voir
  // calcul-carte.js) : seul l'anneau manquant est téléchargé.
  const libelleReseau = reseauPrecedent
    ? "Téléchargement de l\u2019anneau manquant du réseau routier (BD TOPO® IGN)…"
    : "Téléchargement du réseau routier (BD TOPO® IGN)…";
  onProgress(libelleReseau, 0.05);
  const suiviReseau = (fraction) => onProgress(libelleReseau, 0.05 + fraction * 0.15);
  const roadsGeoJson = reseauPrecedent
    ? await etendreIGNRoads(reseauPrecedent, lon, lat, networkRadiusMeters, wfsPageSize, suiviReseau)
    : await fetchIGNRoads(lon, lat, networkRadiusMeters, wfsPageSize, suiviReseau);
  const graph = parseIGNRoadsToGraph(roadsGeoJson, nodeSnapToleranceMeters);
  const nodeDegrees = computeNodeDegrees(graph);
  const nodeIncidentEdges = computeNodeIncidentEdges(graph);

  // Le délai d'accès voiture dépend du contexte (ville/campagne) : chercher
  // une place et marcher jusqu'à destination prend nettement plus longtemps
  // en centre dense qu'en zone rurale où l'on se gare devant sa destination.
  // Le délai vélo, lui, ne varie pas avec le contexte.
  const urbanContext = classifyUrbanContext(graph, nodeDegrees, lon, lat);

  // Altitudes : lues dans la géométrie 3D des tronçons BD TOPO® (déjà
  // téléchargée), au lieu d'interroger l'API d'altimétrie sur une grille de
  // 70 m (jusqu'à 205 650 points et 52 requêtes à 15 km, source de refus 429
  // en série : essai réel du 06/10/2026). Relevé du même jour sur 400 sommets
  // à Vourles : écart avec le RGE ALTI® médian 0,65 m, 90 % sous 1,5 m, 99 %
  // sous 2,7 m [mesure ponctuelle, un seul secteur]. Avantage en plus : sur un
  // pont ou un viaduc, le Z est celui de la chaussée, pas celui du fond de
  // vallée. Sommets sans Z : complétés par leurs voisins, puis, s'il en reste,
  // par l'API d'altimétrie (quelques points seulement). Enfin, lissage le long
  // du réseau (1 passe, voir lisserAltitudesCSR dans moteur-csr.js).
  onProgress("Altitudes des rues (BD TOPO®)…", 0.22);
  const elevations = new Map(graph.nodeElev || []);
  const restants = completerAltitudesCSR(graph, elevations);
  if (restants > 0) {
    const points = [];
    for (const [id, [nlon, nlat]] of graph.nodeCoords) if (!elevations.has(id)) points.push({ id, lon: nlon, lat: nlat });
    const altitudes = await fetchElevations(points, (fraction) => {
      onProgress("Altitudes manquantes (" + points.length + " points, API IGN)…", 0.22 + fraction * 0.3);
    });
    for (const [id, z] of altitudes) elevations.set(id, z);
  }
  lisserAltitudesCSR(graph, elevations);
  await yieldToBrowser();

  const originNode = noeudDepartPraticable(graph, nodeIncidentEdges, lon, lat) ?? findNearestNode(graph, lon, lat);
  if (originNode == null) {
    throw new Error(
      "Aucune rue trouvée près de ce point dans le rayon interrogé — vérifiez l\u2019adresse ou le point choisi.",
    );
  }
  // Moteur sur tableaux typés (moteur-csr.js) : mêmes résultats que le
  // moteur de référence sur Map (tests/iso/moteur-reference.mjs), en bien
  // moins de temps sur un grand réseau.
  const prep = preparerReseau(graph, elevations, nodeDegrees, nodeIncidentEdges);
  const rawConnectivity = connexiteBruteCSR(prep.idx, prep.idx.index.get(originNode));
  return {
    graph,
    nodeDegrees,
    nodeIncidentEdges,
    urbanContext,
    originNode,
    prep,
    rawConnectivity,
    brut: roadsGeoJson,
    roadsTruncated: roadsGeoJson.truncated,
    rawFeatureCount: roadsGeoJson.rawFeatureCount,
    etendu: roadsGeoJson.etendu === true,
  };
}
