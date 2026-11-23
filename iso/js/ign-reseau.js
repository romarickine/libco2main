// SPDX-License-Identifier: EUPL-1.2
// Copyright (c) 2026 Lib&CO2 SASU — La carte du sans-voiture, licence EUPL 1.2 (voir iso/LICENCE.md).
// ==========================================================================
// Réseau routier BD TOPO® (service WFS de l'IGN) : emprise découpée en tuiles
// fixes, pages demandées sous la limite de débit, cache de session et cache
// du navigateur, extension par anneau, tronçons dédoublonnés et triés.
// ==========================================================================
import { lireCache, ecrireCache } from "./cache-tuiles.js";
import { attendrePause, signalerRefus, attenteGigue, enParallele, WFS_EN_COURS_MAX, wfsRateLimiter, fetchWithTimeout } from "./ign-requetes.js";

// Récupère les tronçons de route BD TOPO® par lots (pagination WFS) sur
// l'emprise autour du point de départ. Domaine data.geopf.fr — le même que
// l'altimétrie et le géocodage, déjà accessibles depuis ce réseau (contrairement
// aux services communautaires OSM/Overpass, souvent filtrés par les pare-feux
// d'établissement).
// Seuls les attributs lus par graph.js (parseIGNRoadsToGraph), plus la
// géométrie (3D : elle porte l'altitude de chaque sommet, voir isochrones.js).
// Relevé du 06/10/2026 sur 50 tronçons : 22,5 Ko au lieu de 147,6 Ko (-85 %).
// cleabs : identifiant unique du tronçon BD TOPO®, pour reconnaître un même
// tronçon renvoyé par deux emprises voisines (voir etendreIGNRoads).
// amenagement_cyclable_* : cyclabilité rue par rue (voir couts-aretes.js).
// Changer cette liste change l'adresse des pages : le cache des tuiles se
// refait une fois.
const WFS_ATTRIBUTS =
  "cleabs,nature,sens_de_circulation,vitesse_moyenne_vl,acces_vehicule_leger,importance,prive,amenagement_cyclable_gauche,amenagement_cyclable_droit,geometrie";

// Cache de session des pages WFS (même URL = même réponse) : une nouvelle
// tentative ou un second calcul à la même adresse ne retélécharge rien.
// Borné pour ne pas garder des centaines de Mo en mémoire.
const cachePagesWfs = new Map();
const CACHE_PAGES_MAX = 80;

async function fetchIGNRoadsPage(bbox, pageSize, startIndex, maxAttempts = 6) {
  const url =
    "https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature" +
    "&TYPENAMES=BDTOPO_V3:troncon_de_route&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326" +
    "&PROPERTYNAME=" +
    WFS_ATTRIBUTS +
    "&BBOX=" +
    bbox +
    "&count=" +
    pageSize +
    "&startIndex=" +
    startIndex;

  if (cachePagesWfs.has(url)) return cachePagesWfs.get(url);
  const garde = await lireCache(url);
  if (garde) {
    if (cachePagesWfs.size >= CACHE_PAGES_MAX) cachePagesWfs.delete(cachePagesWfs.keys().next().value);
    cachePagesWfs.set(url, garde);
    return garde;
  }
  let lastError;
  // Options de la requête : après une réponse non JSON, on contourne le cache
  // HTTP du navigateur (voir plus bas).
  let optionsRequete = {};
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    await attendrePause("wfs");
    await wfsRateLimiter.wait();
    let res;
    try {
      res = await fetchWithTimeout(url, optionsRequete, 25000);
    } catch (e) {
      lastError = new Error(
        "Échec réseau vers le WFS IGN (" + (e.name === "AbortError" ? "délai dépassé" : e.message) + "). URL : " + url,
      );
      await new Promise((r) => setTimeout(r, attenteGigue(400, attempt)));
      continue;
    }
    const rawText = await res.text();
    if (res.status === 429 || res.status === 503) {
      // Backoff exponentiel : un simple pic passager se règle vite, mais si
      // le serveur applique un ralentissement anti-abus soutenu (usage
      // intensif prolongé depuis la même IP), il faut attendre nettement
      // plus longtemps avant de retenter, pas juste quelques centaines de ms.
      lastError = new Error("Le WFS IGN a répondu HTTP " + res.status + " (limite de débit). URL : " + url);
      signalerRefus("wfs");
      await new Promise((r) => setTimeout(r, attenteGigue(800, attempt)));
      continue;
    }
    // Saturation passagère du serveur IGN : erreur 5xx, ou erreur 400 dont le
    // texte trahit un manque de connexions côté serveur (« Unable to obtain
    // connection … pool error Timeout », constaté le 28/09/2026). Ce n'est
    // pas une requête invalide : on réessaie avec une attente croissante.
    const saturationServeur =
      res.status >= 500 || /Unable to obtain connection|pool error|Timeout waiting/i.test(rawText);
    if (!res.ok && saturationServeur) {
      lastError = new Error(
        "Le WFS IGN est saturé (HTTP " + res.status + "). URL : " + url + " — réponse : " + rawText.slice(0, 300),
      );
      await new Promise((r) => setTimeout(r, attenteGigue(800, attempt)));
      continue;
    }
    if (!res.ok) {
      throw new Error(
        "Le WFS IGN a répondu HTTP " + res.status + ". URL : " + url + " — réponse : " + rawText.slice(0, 500),
      );
    }

    let json;
    try {
      json = JSON.parse(rawText);
    } catch (e) {
      // Réponse HTTP 200 qui n'est pas du JSON : incident du service. Le
      // 14/11/2026, environ une ville sur trois a reçu les métriques internes
      // du serveur (« # HELP jmx_exporter… ») à la place des tronçons, et le
      // navigateur les avait gardées dans son cache HTTP : la même adresse
      // renvoyait ensuite toujours ces métriques, alors que le serveur
      // répondait de nouveau correctement. On réessaie donc en forçant une
      // nouvelle demande au serveur (cache « reload », qui remplace aussi
      // l'entrée fautive du cache), avec une attente croissante.
      optionsRequete = { cache: "reload" };
      lastError = new Error(
        "Réponse WFS IGN non JSON (incident passager du service). URL : " +
          url +
          " — début de la réponse : " +
          rawText.slice(0, 300),
      );
      await new Promise((r) => setTimeout(r, attenteGigue(800, attempt)));
      continue;
    }
    if (json.exceptionText || json.exceptionReport || json.code) {
      throw new Error("Le WFS IGN a renvoyé une exception : " + JSON.stringify(json).slice(0, 500) + ". URL : " + url);
    }
    // numberMatched : nombre total de tronçons de l'emprise, annoncé par le
    // serveur (WFS 2.0) ; permet de ne demander que les pages nécessaires.
    const page = { features: json.features || [], numberMatched: json.numberMatched, url, extrait: rawText.slice(0, 300) };
    if (cachePagesWfs.size >= CACHE_PAGES_MAX) cachePagesWfs.delete(cachePagesWfs.keys().next().value);
    cachePagesWfs.set(url, page);
    ecrireCache(url, page);
    return page;
  }
  throw new Error(
    lastError ? lastError.message + " (après " + maxAttempts + " tentatives)" : "Échec inconnu du WFS IGN.",
  );
}

// Récupère le réseau pour une emprise BBOX donnée, par pages de wfsPageSize
// tronçons (WFS_PAGE_SIZE dans config.js : 4 800, sous le maximum de 5 000
// par requête annoncé par le serveur, contrainte CountDefault de son
// GetCapabilities, relevée le 28/09/2026).
// 1) Une première page donne le nombre total de tronçons (numberMatched) :
//    on ne demande ensuite QUE les pages restantes, par vagues parallèles de
//    20 au plus (sous la limite documentée de 30 requêtes/s par IP, le débit
//    étant de plus plafonné par wfsRateLimiter).
// 2) Si le serveur n'annonce pas ce total, on revient à l'ancienne méthode :
//    des vagues de 20 pages jusqu'à la première page incomplète.
async function fetchAllIGNRoadPages(bbox, wfsPageSize, onWaveDone) {
  const waveSize = 20;
  const maxPages = 2000; // garde-fou : 2 000 pages de wfsPageSize tronçons
  const first = await fetchIGNRoadsPage(bbox, wfsPageSize, 0);
  const allFeatures = [...first.features];
  let last = first;

  const total = Number(first.numberMatched);
  if (Number.isFinite(total) && total >= 0) {
    const pagesNeeded = Math.min(Math.ceil(total / wfsPageSize), maxPages);
    const truncated = Math.ceil(total / wfsPageSize) > maxPages;
    for (let start = 1; start < pagesNeeded; start += waveSize) {
      const indexes = [];
      for (let p = start; p < Math.min(start + waveSize, pagesNeeded); p++) indexes.push(p * wfsPageSize);
      const pages = await enParallele(
        indexes.map((i) => () => fetchIGNRoadsPage(bbox, wfsPageSize, i)),
        WFS_EN_COURS_MAX,
      );
      for (const page of pages) {
        last = page;
        for (const f of page.features) allFeatures.push(f);
      }
      if (onWaveDone) onWaveDone(Math.min(1, (start + indexes.length) / pagesNeeded));
    }
    if (onWaveDone) onWaveDone(1);
    return { features: allFeatures, last, truncated };
  }

  // Repli : total inconnu.
  if (first.features.length < wfsPageSize) return { features: allFeatures, last, truncated: false };
  let truncated = false;
  for (let wave = 0; ; wave++) {
    const indexes = [];
    for (let i = 0; i < waveSize; i++) indexes.push((1 + wave * waveSize + i) * wfsPageSize);
    const pages = await enParallele(
      indexes.map((i) => () => fetchIGNRoadsPage(bbox, wfsPageSize, i)),
      WFS_EN_COURS_MAX,
    );
    let incomplete = false;
    for (const page of pages) {
      last = page;
      for (const f of page.features) allFeatures.push(f);
      if (page.features.length < wfsPageSize) incomplete = true;
    }
    // Progression asymptotique : le total n'est pas connu.
    if (onWaveDone) onWaveDone(1 - 1 / (1 + (wave + 1) * 0.6));
    if (incomplete) break;
    if ((wave + 2) * waveSize >= maxPages) {
      truncated = true;
      break;
    }
  }
  return { features: allFeatures, last, truncated };
}

// ---------------------------------------------------------------------------
// Téléchargement par tuiles fixes. Une grande emprise demandée
// d'un bloc oblige le serveur à paginer loin (startIndex 182 400 à Paris :
// 3 s avant la première réponse, contre 0,6 s pour la première page) et ne
// se réutilise pas d'une adresse à l'autre. L'emprise est donc découpée selon
// une grille fixe de TUILE_LON × TUILE_LAT degrés (environ 3 km × 2,8 km),
// chaque tuile étant rognée au bord de l'emprise : les tuiles intérieures
// sont les mêmes pour toutes les adresses voisines (cache, voir
// cache-tuiles.js), et une tuile ne demande qu'une ou deux pages.
// Même réseau qu'une demande d'un bloc : le WFS renvoie un tronçon dès qu'il
// touche l'emprise, donc la réunion des morceaux d'une partition donne les
// mêmes tronçons que l'emprise entière (vérifié le 04/11/2026 sur le vrai
// service, 6 villes, partition irrégulière 3 × 3 : 0 tronçon en plus ou en
// moins sur 1 273 à 2 642), doublons retirés par fusionnerTroncons.
// Mesure du même jour à Paris : tuile de 0,03° × 0,02° (1 500 à 2 600
// tronçons) servie en 0,15 à 0,35 s.
// ---------------------------------------------------------------------------
const TUILE_LON = 0.04;
const TUILE_LAT = 0.025;
const TUILES_EN_COURS_MAX = 8; // le débit reste borné par wfsRateLimiter

/** Morceaux (grille fixe rognée à l'emprise) dont la réunion est exactement l'emprise. */
export function decouperEmprise(e) {
  const morceaux = [];
  const i0 = Math.floor(e.minLon / TUILE_LON),
    i1 = Math.floor(e.maxLon / TUILE_LON);
  const j0 = Math.floor(e.minLat / TUILE_LAT),
    j1 = Math.floor(e.maxLat / TUILE_LAT);
  for (let j = j0; j <= j1; j++) {
    const minLat = Math.max(e.minLat, j * TUILE_LAT),
      maxLat = Math.min(e.maxLat, (j + 1) * TUILE_LAT);
    if (!(maxLat > minLat)) continue;
    for (let i = i0; i <= i1; i++) {
      const minLon = Math.max(e.minLon, i * TUILE_LON),
        maxLon = Math.min(e.maxLon, (i + 1) * TUILE_LON);
      if (!(maxLon > minLon)) continue;
      morceaux.push({ minLon, minLat, maxLon, maxLat });
    }
  }
  return morceaux;
}

/** Tous les tronçons d'une emprise, morceau par morceau (voir decouperEmprise). */
async function fetchEmpriseParTuiles(emprise, ordreAxes, wfsPageSize, onProgress) {
  const morceaux = decouperEmprise(emprise);
  let faits = 0;
  const resultats = await enParallele(
    morceaux.map((m) => async () => {
      const r = await fetchAllIGNRoadPages(texteBbox(m, ordreAxes), wfsPageSize);
      faits++;
      if (onProgress) onProgress(faits / morceaux.length);
      return r;
    }),
    TUILES_EN_COURS_MAX,
  );
  const features = [];
  let truncated = false;
  for (const r of resultats) {
    for (const f of r.features) features.push(f);
    truncated = truncated || r.truncated;
  }
  return { features, truncated, last: resultats.length ? resultats[resultats.length - 1].last : { url: "", extrait: "" } };
}

/** Emprise carrée (degrés) d'un rayon autour d'un point. */
export function empriseCarree(lon, lat, radiusMeters) {
  const dLat = radiusMeters / 111320;
  const dLon = radiusMeters / (111320 * Math.cos((lat * Math.PI) / 180));
  return { minLon: lon - dLon, minLat: lat - dLat, maxLon: lon + dLon, maxLat: lat + dLat };
}

function texteBbox(e, ordreAxes) {
  return ordreAxes === "latlon"
    ? e.minLat + "," + e.minLon + "," + e.maxLat + "," + e.maxLon
    : e.minLon + "," + e.minLat + "," + e.maxLon + "," + e.maxLat;
}

/** Identifiant d'un tronçon : cleabs BD TOPO®, à défaut l'identifiant WFS. */
function identifiantTroncon(f) {
  return (f.properties && f.properties.cleabs) || f.id || null;
}

/**
 * Supprime les doublons (même tronçon renvoyé par deux emprises) et range les
 * tronçons par identifiant. Le rangement rend le graphe indépendant de l'ordre
 * de téléchargement (la fusion des carrefours garde le premier point vu) :
 * réseau complet ou réseau étendu par anneau donnent exactement le même graphe.
 * Tronçons sans identifiant : gardés tels quels, en fin de liste.
 */
export function fusionnerTroncons(...listes) {
  const parId = new Map();
  const sansId = [];
  for (const liste of listes) {
    for (const f of liste) {
      const id = identifiantTroncon(f);
      if (id == null) sansId.push(f);
      else if (!parId.has(id)) parId.set(id, f);
    }
  }
  const ids = [...parId.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return [...ids.map((id) => parId.get(id)), ...sansId];
}

/**
 * Télécharge les tronçons BD TOPO® dans un carré autour d'un point (WFS IGN,
 * par pages), en essayant les deux ordres d'axes possibles du service.
 * @param {number} lon @param {number} lat @param {number} radiusMeters
 * @param {number} wfsPageSize  Tronçons par requête.
 * @param {(fraction: number) => void} [onWaveDone]  Progression, de 0 à 1.
 * @returns {Promise<{type: string, features: object[], truncated: boolean, rawFeatureCount: number,
 *   emprise: object, ordreAxes: string}>}  emprise et ordreAxes servent à étendre ce réseau (etendreIGNRoads).
 * @throws {Error} Si le service ne renvoie aucun tronçon.
 */
export async function fetchIGNRoads(lon, lat, radiusMeters, wfsPageSize, onWaveDone) {
  const emprise = empriseCarree(lon, lat, radiusMeters);

  // L'ordre des axes attendu par BBOX avec SRSNAME=EPSG:4326 varie selon les
  // implémentations WFS (lon,lat "GIS classique" vs lat,lon "ISO strict") —
  // on essaie les deux avant d'abandonner, plutôt que de deviner à l'aveugle.
  // lat,lon d'abord : c'est l'ordre du WFS de l'IGN (relevé du 04/11/2026 :
  // lon,lat renvoie 0 tronçon, une requête perdue à chaque calcul). Un carré
  // lat,lon lu comme lon,lat tombe en mer (latitude ≈ 2°) : 0 tronçon, et
  // l'autre ordre est alors essayé.
  const essais = [];
  for (const ordreAxes of ["latlon", "lonlat"]) {
    const essai = await fetchEmpriseParTuiles(emprise, ordreAxes, wfsPageSize, onWaveDone);
    essais.push(essai);
    if (essai.features.length > 0) {
      const features = fusionnerTroncons(essai.features);
      return {
        type: "FeatureCollection",
        features,
        truncated: essai.truncated,
        rawFeatureCount: features.length,
        emprise,
        ordreAxes,
      };
    }
  }

  throw new Error(
    "Le WFS IGN a répondu sans erreur mais sans aucun tronçon, avec les deux ordres d\u2019axes testés. " +
      "Essai 1 (lat,lon) : " +
      essais[0].last.url +
      " → " +
      essais[0].last.extrait +
      " | Essai 2 (lon,lat) : " +
      essais[1].last.url +
      " → " +
      essais[1].last.extrait,
  );
}

/**
 * Étend un réseau déjà téléchargé à un rayon plus grand, en ne demandant que
 * l'anneau manquant : 4 rectangles (bandes nord et sud sur toute la largeur,
 * bandes ouest et est sur la hauteur de l'ancien carré). Le WFS renvoie tout
 * tronçon qui touche l'emprise demandée ; l'ancien carré et les 4 bandes
 * couvrent exactement le nouveau carré, donc on obtient les mêmes tronçons
 * qu'un téléchargement complet, les tronçons à cheval sur une limite
 * revenant deux fois (doublons supprimés par fusionnerTroncons).
 * Gain [Estimé, densité de rues uniforme] : de 11,5 à 15 km, l'anneau fait
 * 41 % du nouveau carré, soit environ 59 % de pages en moins sur la relance.
 * Repli sur un téléchargement complet si le réseau précédent est tronqué,
 * sans emprise connue, ou si le nouveau carré ne le contient pas.
 * @param {object|null} precedent  Résultat de fetchIGNRoads / etendreIGNRoads.
 * @param {number} lon @param {number} lat @param {number} radiusMeters
 * @param {number} wfsPageSize @param {(fraction: number) => void} [onWaveDone]
 * @returns {Promise<object>} même forme que fetchIGNRoads, plus `etendu` (true si l'anneau seul a été demandé).
 */
export async function etendreIGNRoads(precedent, lon, lat, radiusMeters, wfsPageSize, onWaveDone) {
  const a = empriseCarree(lon, lat, radiusMeters);
  const p = precedent && precedent.emprise;
  const contenu = p && a.minLon <= p.minLon && a.minLat <= p.minLat && a.maxLon >= p.maxLon && a.maxLat >= p.maxLat;
  if (!precedent || precedent.truncated || !precedent.ordreAxes || !contenu) {
    return { ...(await fetchIGNRoads(lon, lat, radiusMeters, wfsPageSize, onWaveDone)), etendu: false };
  }
  const bandes = [
    { minLon: a.minLon, minLat: p.maxLat, maxLon: a.maxLon, maxLat: a.maxLat }, // nord
    { minLon: a.minLon, minLat: a.minLat, maxLon: a.maxLon, maxLat: p.minLat }, // sud
    { minLon: a.minLon, minLat: p.minLat, maxLon: p.minLon, maxLat: p.maxLat }, // ouest
    { minLon: p.maxLon, minLat: p.minLat, maxLon: a.maxLon, maxLat: p.maxLat }, // est
  ].filter((b) => b.maxLon > b.minLon && b.maxLat > b.minLat);
  const listes = [precedent.features];
  let truncated = false;
  for (let i = 0; i < bandes.length; i++) {
    const r = await fetchEmpriseParTuiles(bandes[i], precedent.ordreAxes, wfsPageSize, (f) => {
      if (onWaveDone) onWaveDone((i + f) / bandes.length);
    });
    listes.push(r.features);
    truncated = truncated || r.truncated;
  }
  const features = fusionnerTroncons(...listes);
  return {
    type: "FeatureCollection",
    features,
    truncated,
    rawFeatureCount: features.length,
    emprise: a,
    ordreAxes: precedent.ordreAxes,
    etendu: true,
  };
}
