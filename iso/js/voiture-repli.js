// SPDX-License-Identifier: EUPL-1.2
// Copyright (c) 2026 Lib&CO2 SASU — La carte du sans-voiture, licence EUPL 1.2 (voir iso/LICENCE.md).
// ==========================================================================
// Temps voiture de repli : pour un nœud que la voiture n'atteint pas (sentier,
// rue piétonne…), temps jusqu'au nœud carrossable le plus proche, plus la
// marche entre les deux. Index spatial des nœuds atteints en voiture.
// ==========================================================================
import { toblerWalkingSpeed } from "./speed-models.js";
import { haversineMeters } from "./geo.js";

/**
 * Index spatial (grille de compartiments) sur les nœuds accessibles en
 * voiture, pour retrouver rapidement le plus proche depuis un nœud qui ne
 * l'est pas — sert de base à l'estimation d'un temps voiture "de repli"
 * (voir estimateCarTime) plutôt que de traiter tout nœud hors du graphe
 * voiture comme infiniment loin.
 */
export function buildCarReachabilityIndex(carTimes, nodeCoords, cellSizeMeters) {
  const mPerDegLat = 111320;
  const cellOf = (lon, lat) => {
    const mPerDegLon = 111320 * Math.cos((lat * Math.PI) / 180);
    return [Math.floor(lon / (cellSizeMeters / mPerDegLon)), Math.floor(lat / (cellSizeMeters / mPerDegLat))];
  };
  const buckets = new Map();
  // Emprise des compartiments occupés : la recherche du plus proche s'y borne
  // (voir findNearestCarTime).
  const emprise = { minCx: Infinity, maxCx: -Infinity, minCy: Infinity, maxCy: -Infinity };
  for (const [id, time] of carTimes) {
    const [lon, lat] = nodeCoords.get(id);
    const [cx, cy] = cellOf(lon, lat);
    const key = cx + "_" + cy;
    if (!buckets.has(key)) {
      buckets.set(key, []);
    }
    buckets.get(key).push({ lon, lat, time });
    if (cx < emprise.minCx) emprise.minCx = cx;
    if (cx > emprise.maxCx) emprise.maxCx = cx;
    if (cy < emprise.minCy) emprise.minCy = cy;
    if (cy > emprise.maxCy) emprise.maxCy = cy;
  }
  return { buckets, cellOf, emprise };
}

function findNearestCarTime(index, lon, lat, maxRing) {
  const [cx, cy] = index.cellOf(lon, lat);
  // Recherche bornée à l'emprise des compartiments occupés : les anneaux (ou
  // portions d'anneau) qui en sortent ne contiennent rien. Même résultat que
  // le balayage complet, mais sans parcourir des milliers de compartiments
  // vides quand l'index est petit (adresse en zone piétonne, par exemple).
  const e = index.emprise;
  if (!e || index.buckets.size === 0) return null;
  const premierAnneau = Math.max(e.minCx - cx, cx - e.maxCx, e.minCy - cy, cy - e.maxCy, 0);
  if (premierAnneau > maxRing) return null;
  let best = null,
    bestDist = Infinity;
  const examiner = (dx, dy) => {
    const bucket = index.buckets.get(cx + dx + "_" + (cy + dy));
    if (!bucket) return;
    for (const cand of bucket) {
      const d = haversineMeters(lon, lat, cand.lon, cand.lat);
      if (d < bestDist) {
        bestDist = d;
        best = cand;
      }
    }
  };
  // Au-delà de ce rayon, le bord de l'anneau est entièrement hors de l'emprise.
  const dernierAnneau = Math.min(
    maxRing,
    Math.max(Math.abs(e.minCx - cx), Math.abs(e.maxCx - cx), Math.abs(e.minCy - cy), Math.abs(e.maxCy - cy)),
  );
  for (let ring = premierAnneau; ring <= dernierAnneau; ring++) {
    const dxMin = Math.max(-ring, e.minCx - cx),
      dxMax = Math.min(ring, e.maxCx - cx);
    const dyMin = Math.max(-ring, e.minCy - cy),
      dyMax = Math.min(ring, e.maxCy - cy);
    // Seulement le bord de l'anneau (l'intérieur a déjà été vu), dans le même
    // ordre que le balayage complet : à égalité de distance, même candidat.
    for (let dx = dxMin; dx <= dxMax; dx++) {
      if (Math.abs(dx) === ring) {
        for (let dy = dyMin; dy <= dyMax; dy++) examiner(dx, dy);
      } else {
        if (-ring >= dyMin) examiner(dx, -ring);
        if (ring <= dyMax) examiner(dx, ring);
      }
    }
    // Un anneau de sécurité supplémentaire une fois un candidat trouvé : le
    // point réellement le plus proche peut être dans une cellule adjacente à
    // celle où le premier candidat est tombé.
    if (best && ring > 0) {
      break;
    }
  }
  return best ? { time: best.time, distanceMeters: bestDist } : null;
}

// Vitesse de marche pour combler l'écart, à vol d'oiseau, jusqu'au réseau
// voiture le plus proche (et depuis un parking en lisière) : vitesse de Tobler
// (1993) à plat, 5,04 km/h, la même que celle de la marche dans tout le
// calcul.
export const CAR_GAP_FALLBACK_SPEED_MS = (toblerWalkingSpeed(0) * 1000) / 3600;
export const CAR_GAP_MAX_SEARCH_RING = 25; // ~5 km avec des cellules de 200 m

/**
 * Temps voiture "effectif" pour un nœud donné : le vrai temps Dijkstra s'il
 * existe, sinon celui du nœud accessible en voiture le plus proche + le temps
 * de marche pour combler la distance qui les sépare (plutôt que l'infini).
 * Modélise une voiture qui se gare au bout de la route utilisable la plus
 * proche et termine à pied — le cas typique d'un chemin/sentier qui longe une
 * route bien plus rapide sans que les deux graphes soient topologiquement
 * reliés (nœuds distincts, jamais fusionnés car pas au même endroit exact).
 * Sans ce repli, un mode actif "gagnait" à tort sur ces chemins simplement
 * parce que la voiture ne peut pas y rouler à la lettre près — alors qu'en
 * pratique elle les a déjà largement dépassés via la route adjacente.
 * Au-delà de ~5 km de tout accès voiture connu (zone vraiment isolée), on
 * revient à l'infini : au-delà de cette distance, l'hypothèse "garé tout
 * près" cesse d'être raisonnable.
 */
export function estimateCarTime(carTimes, carIndex, nodeId, nodeCoords, gapFactor = 1) {
  const direct = carTimes.get(nodeId);
  if (direct !== undefined) {
    return direct;
  }
  const [lon, lat] = nodeCoords.get(nodeId);
  const nearest = findNearestCarTime(carIndex, lon, lat, CAR_GAP_MAX_SEARCH_RING);
  if (!nearest) {
    return Infinity;
  }
  return nearest.time + (gapFactor * nearest.distanceMeters) / CAR_GAP_FALLBACK_SPEED_MS;
}
