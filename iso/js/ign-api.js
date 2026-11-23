// SPDX-License-Identifier: EUPL-1.2
// Copyright (c) 2026 Lib&CO2 SASU — La carte du sans-voiture, licence EUPL 1.2 (voir iso/LICENCE.md).
import { lireAltitudes, ecrireAltitudes } from "./cache-tuiles.js";
import { enParallele, ALTI_EN_COURS_MAX, fetchWithRetry } from "./ign-requetes.js";
export { decouperEmprise, empriseCarree, fusionnerTroncons, fetchIGNRoads, etendreIGNRoads } from "./ign-reseau.js";
export { setWfsMaxRequestsPerSecond } from "./ign-requetes.js";
// ==========================================================================
// Services de l'IGN : altimétrie (par lot) et géocodage. Le réseau routier
// (WFS) est dans ign-reseau.js, réexporté ici ; débits et nouvelles
// tentatives dans ign-requetes.js.
// ==========================================================================
// ==========================================================================
// Grille altimétrique grossière + interpolation bilinéaire
// ==========================================================================
// L'altitude varie progressivement à l'échelle d'une ville — inutile
// d'interroger un point par nœud du réseau routier (souvent un nœud tous les
// 20-50 m aux carrefours denses). On échantillonne plutôt une grille régulière
// à une résolution plus grossière (150 m par défaut), et on interpole
// l'altitude de chaque nœud à partir des 4 points de grille qui l'encadrent.
export function buildElevationGrid(nodeCoords, spacingMeters) {
  let minLon = Infinity,
    maxLon = -Infinity,
    minLat = Infinity,
    maxLat = -Infinity;
  for (const [, [lon, lat]] of nodeCoords) {
    if (lon < minLon) {
      minLon = lon;
    }
    if (lon > maxLon) {
      maxLon = lon;
    }
    if (lat < minLat) {
      minLat = lat;
    }
    if (lat > maxLat) {
      maxLat = lat;
    }
  }
  const midLat = (minLat + maxLat) / 2;
  const mPerDegLat = 111320;
  const mPerDegLon = 111320 * Math.cos((midLat * Math.PI) / 180);
  const dLat = spacingMeters / mPerDegLat;
  const dLon = spacingMeters / mPerDegLon;
  const cols = Math.max(1, Math.ceil((maxLon - minLon) / dLon)) + 1;
  const rows = Math.max(1, Math.ceil((maxLat - minLat) / dLat)) + 1;
  const points = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      points.push({ id: r + "_" + c, lon: minLon + c * dLon, lat: minLat + r * dLat });
    }
  }
  return { minLon, minLat, dLon, dLat, cols, rows, points };
}

/**
 * Altitude d'un point par interpolation bilinéaire dans la grille
 * d'altitudes échantillonnée (voir buildElevationGrid).
 * @param {object} grid @param {Map} gridElevations @param {number} lon @param {number} lat
 * @returns {number} Mètres.
 */
export function bilinearElevation(grid, gridElevations, lon, lat) {
  const cf = (lon - grid.minLon) / grid.dLon;
  const rf = (lat - grid.minLat) / grid.dLat;
  const c0 = Math.max(0, Math.min(grid.cols - 2, Math.floor(cf)));
  const r0 = Math.max(0, Math.min(grid.rows - 2, Math.floor(rf)));
  const tx = Math.max(0, Math.min(1, cf - c0));
  const ty = Math.max(0, Math.min(1, rf - r0));
  const z00 = gridElevations.get(r0 + "_" + c0) ?? 0;
  const z10 = gridElevations.get(r0 + "_" + (c0 + 1)) ?? z00;
  const z01 = gridElevations.get(r0 + 1 + "_" + c0) ?? z00;
  const z11 = gridElevations.get(r0 + 1 + "_" + (c0 + 1)) ?? z00;
  const zTop = z00 + (z10 - z00) * tx;
  const zBot = z01 + (z11 - z01) * tx;
  return zTop + (zBot - zTop) * ty;
}

/**
 * Interroge l'API d'altimétrie de l'IGN pour une liste de points, par lots
 * proches de la limite documentée (5 000 points par requête), en parallèle.
 * @param {Array<{id: number, lon: number, lat: number}>} points
 * @param {(fraction: number) => void} [onChunkDone]
 * @returns {Promise<Map<number, number>>} Altitude (m) par identifiant de point ; 0 si la valeur renvoyée est aberrante.
 */
// Cache de session des altitudes, par point arrondi comme dans la requête
// (5 décimales) : une relance au rayon maximal ne redemande pas les points
// déjà obtenus. Borné pour la mémoire.
const cacheAltitudes = new Map();
const CACHE_ALTITUDES_MAX = 500000;
const clePoint = (p) => p.lon.toFixed(5) + "," + p.lat.toFixed(5);
// Case de rangement du cache persistant : 0,02° de côté (≈ 1,5 × 2,2 km).
const caseAltitude = (p) => Math.floor(Number(p.lon.toFixed(5)) / 0.02) + "_" + Math.floor(Number(p.lat.toFixed(5)) / 0.02);
function memoriserAltitude(p, z) {
  if (cacheAltitudes.size >= CACHE_ALTITUDES_MAX) cacheAltitudes.delete(cacheAltitudes.keys().next().value);
  cacheAltitudes.set(clePoint(p), z);
}

export async function fetchElevations(pointsDemandes, onChunkDone) {
  const elevations = new Map();
  const absents = [];
  for (const p of pointsDemandes) {
    const z = cacheAltitudes.get(clePoint(p));
    if (z === undefined) absents.push(p);
    else elevations.set(p.id, z);
  }
  // Puis le cache persistant (IndexedDB, cache-tuiles.js) : altitudes déjà
  // renvoyées par l'API lors d'un calcul précédent sur cet appareil.
  const cases = new Set(absents.map(caseAltitude));
  const enCache = await lireAltitudes(cases);
  const points = [];
  for (const p of absents) {
    const z = enCache.get(caseAltitude(p))?.[clePoint(p)];
    if (z === undefined) points.push(p);
    else {
      elevations.set(p.id, z);
      memoriserAltitude(p, z);
    }
  }
  const nouvelles = new Map(); // case → { point : z }, à ranger à la fin
  // Lots proches de la limite documentée de l'API IGN (5000 points/requête,
  // https://geoservices.ign.fr/node/1439) plutôt que les petits lots de 150
  // utilisés jusqu'ici : la contrainte réelle du service est le DÉBIT (5
  // req/s, vérifié dans la documentation officielle — ni négociable ni
  // relevable côté client), pas le volume de points par requête. Empaqueter
  // largement divise donc le nombre de requêtes nécessaires par ~27 (270 -> 10
  // sur un réseau de taille courante), sans rien perdre en fiabilité.
  // POST (pris en charge par ce service, avec le même format de paramètres
  // qu'en GET, envoyés en JSON) plutôt que GET : une requête de 4000 points
  // en paramètres d'URL dépasserait largement les limites de longueur d'URL
  // (souvent 2 à 8 Ko selon les navigateurs/serveurs/proxies) — le corps
  // d'une requête POST n'a pas cette contrainte.
  // Lots répartis à parts égales et, s'il y a assez de points (1 000 par lot
  // au moins), au moins autant de lots que de requêtes simultanées permises :
  // 6 000 points partent en 4 lots de 1 500 traités ensemble plutôt qu'en un
  // lot de 4 000 suivi d'un de 2 000. Chaque point reçoit la même altitude,
  // quel que soit son lot.
  const nLots = Math.max(Math.ceil(points.length / 4000), Math.min(ALTI_EN_COURS_MAX, Math.ceil(points.length / 1000)));
  const chunkSize = Math.max(1, Math.ceil(points.length / Math.max(1, nLots)));
  const chunks = [];
  for (let i = 0; i < points.length; i += chunkSize) {
    chunks.push(points.slice(i, i + chunkSize));
  }
  let completedChunks = 0;

  const fetchChunk = async (chunk, chunkIndex) => {
    const lons = chunk.map((p) => p.lon.toFixed(5)).join("|");
    const lats = chunk.map((p) => p.lat.toFixed(5)).join("|");
    const url = "https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json";
    const body = JSON.stringify({
      lon: lons,
      lat: lats,
      resource: "ign_rge_alti_wld",
      delimiter: "|",
      indent: "false",
      measures: "false",
      zonly: "false",
    });
    try {
      const json = await fetchWithRetry(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", accept: "application/json" },
        body,
      });
      const elevs = json.elevations || [];
      elevs.forEach((e, idx) => {
        if (!chunk[idx]) {
          return;
        }
        const z = e.z;
        // Plage plausible pour la France métropolitaine, généreuse (mer à
        // Mont Blanc) : écarte les valeurs sentinelles "pas de données"
        // (souvent -99999 ou similaire) plutôt que de les prendre au pied de
        // la lettre et de fausser toutes les pentes voisines.
        const plausible = typeof z === "number" && Number.isFinite(z) && z > -500 && z < 5000;
        const valeur = plausible ? z : 0;
        elevations.set(chunk[idx].id, valeur);
        memoriserAltitude(chunk[idx], valeur);
        const c = caseAltitude(chunk[idx]);
        if (!nouvelles.has(c)) nouvelles.set(c, {});
        nouvelles.get(c)[clePoint(chunk[idx])] = valeur;
      });
    } catch (e) {
      throw new Error(
        "Échec de récupération de l\u2019altimétrie (lot " +
          (chunkIndex + 1) +
          "/" +
          chunks.length +
          ", " +
          chunk.length +
          " points) : " +
          e.message,
      );
    }
    completedChunks++;
    if (onChunkDone) {
      onChunkDone(completedChunks / chunks.length);
    }
  };

  await enParallele(
    chunks.map((chunk, i) => () => fetchChunk(chunk, i)),
    ALTI_EN_COURS_MAX,
  );
  ecrireAltitudes(nouvelles);
  return elevations;
}

/**
 * Géocode une adresse avec le service de la Géoplateforme IGN.
 * @param {string} query
 * @returns {Promise<{lon: number, lat: number, label: string}>}
 * @throws {Error} « Adresse introuvable » si aucun résultat.
 */
export async function geocodeAddress(query) {
  const url = "https://data.geopf.fr/geocodage/search?q=" + encodeURIComponent(query) + "&limit=1";
  const json = await fetchWithRetry(url);
  if (!json.features || json.features.length === 0) {
    throw new Error("Adresse introuvable");
  }
  const [lon, lat] = json.features[0].geometry.coordinates;
  return { lon, lat, label: json.features[0].properties.label };
}

// Autocomplétion en direct sur la Base Adresse Nationale (via l'IGN) — limitée
// à 10 req/s par IP d'après la documentation officielle ; un anti-rebond de
// 300ms sur la saisie reste très largement sous cette limite.
export async function fetchAddressSuggestions(text) {
  const url =
    "https://data.geopf.fr/geocodage/completion/?text=" +
    encodeURIComponent(text) +
    "&type=StreetAddress,PositionOfInterest&maximumResponses=8";
  const json = await fetchWithRetry(url);
  return json.results || [];
}

/**
 * Code INSEE de la commune (ou de l'arrondissement à Paris, Lyon, Marseille)
 * où se trouve le point, d'après le géocodage inverse de l'IGN (rue la plus
 * proche). Sert au choix du rayon du réseau (rayons-communes.js). Rend null
 * si le service ne répond pas en 5 s : le rayon est alors choisi par la sonde.
 * @returns {Promise<string|null>}
 */
export async function communeDuPoint(lon, lat) {
  const url =
    "https://data.geopf.fr/geocodage/reverse?lon=" + lon.toFixed(6) + "&lat=" + lat.toFixed(6) + "&type=street&limit=1";
  const arret = typeof AbortController !== "undefined" ? new AbortController() : null;
  const minuterie = arret ? setTimeout(() => arret.abort(), 5000) : null;
  try {
    const r = await fetch(url, arret ? { signal: arret.signal } : undefined);
    if (!r.ok) return null;
    const j = await r.json();
    const code = j && j.features && j.features[0] && j.features[0].properties && j.features[0].properties.citycode;
    return typeof code === "string" ? code : null;
  } catch {
    return null;
  } finally {
    if (minuterie) clearTimeout(minuterie);
  }
}
