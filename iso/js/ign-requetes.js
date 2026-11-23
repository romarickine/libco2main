// SPDX-License-Identifier: EUPL-1.2
// Copyright (c) 2026 Lib&CO2 SASU — La carte du sans-voiture, licence EUPL 1.2 (voir iso/LICENCE.md).
// ==========================================================================
// Requêtes vers les services de l'IGN : débits plafonnés, pauses après un
// refus, nouvelles tentatives, délai maximal. Partagé par ign-reseau.js et
// ign-api.js.
// ==========================================================================

// ---------------------------------------------------------------------------
// Ménagement des services de l'IGN (diagnostic du 06/10/2026, essai réel à
// Vourles dans Chrome) : avec 5 requêtes/s d'altimétrie tirées toutes en même
// temps, 32 requêtes sur 69 ont reçu un refus 429, et le calcul a duré plus de
// 3 minutes. D'où, pour tous les appels :
//   - un débit sous la limite documentée et un nombre de requêtes EN COURS
//     plafonné (une réponse d'altimétrie prend 3 à 10 s : le serveur voit
//     s'empiler les requêtes même à débit modéré) ;
//   - après un 429, une pause commune de 5 s (blocage annoncé par l'IGN) avant
//     toute nouvelle requête vers ce service, au lieu de réessayer en rafale ;
//   - une attente croissante avec une part aléatoire (gigue), pour que les
//     requêtes en échec ne repartent pas toutes au même instant.
// Limites par IP : cartes.gouv.fr, « Limites d'usage des API » [Sourcé, lu le
// 03/10/2026] : WFS 30/s, altimétrie 5/s, géocodage 50/s ; 429 + 5 s de blocage.
// ---------------------------------------------------------------------------
const PAUSE_APRES_429_MS = 5000; // [Sourcé] durée du blocage annoncée par l'IGN
const pausesService = { wfs: 0, alti: 0 }; // heure (ms) jusqu'à laquelle attendre
export async function attendrePause(service) {
  const reste = pausesService[service] - Date.now();
  if (reste > 0) await new Promise((r) => setTimeout(r, reste));
}
export function signalerRefus(service) {
  // Gigue : chaque client repart à un instant légèrement différent.
  pausesService[service] = Math.max(pausesService[service], Date.now() + PAUSE_APRES_429_MS + Math.random() * 1000);
}
/** Attente croissante avec gigue : base × 2^essai, ± 50 %. */
export function attenteGigue(baseMs, essai) {
  return baseMs * Math.pow(2, essai) * (0.5 + Math.random());
}
/** Exécute les tâches avec au plus `max` en cours à la fois ; résultats dans l'ordre. */
export async function enParallele(taches, max) {
  const resultats = new Array(taches.length);
  let suivante = 0;
  const ouvrier = async () => {
    while (suivante < taches.length) {
      const i = suivante++;
      resultats[i] = await taches[i]();
    }
  };
  await Promise.all(Array.from({ length: Math.min(max, taches.length) }, ouvrier));
  return resultats;
}
// Requêtes simultanées au plus [Estimé : assez pour ne pas ralentir, assez peu
// pour ne pas saturer ; à ajuster après mesure en conditions réelles].
export const WFS_EN_COURS_MAX = 4;
// Altimétrie : 4 en cours au plus (une réponse prend 2,6 à 5,4 s pour 4 000
// points, relevé du 04/11/2026 à Paris) : le débit reste sous
// ALTI_REQUETES_PAR_SECONDE, donc sous la limite de 5/s.
export const ALTI_EN_COURS_MAX = 4;
const ALTI_REQUETES_PAR_SECONDE = 4; // 80 % de la limite de 5/s (marge du cahier carto)

const rateLimiter = (() => {
  let timestamps = [];
  return {
    async wait(maxPerSec = ALTI_REQUETES_PAR_SECONDE) {
      for (;;) {
        const now = Date.now();
        timestamps = timestamps.filter((t) => now - t < 1000);
        if (timestamps.length < maxPerSec) {
          timestamps.push(now);
          return;
        }
        await new Promise((r) => setTimeout(r, 1000 - (now - timestamps[0]) + 5));
      }
    },
  };
})();

// Limiteur dédié au WFS, distinct de celui de l'altimétrie/géocodage : la
// documentation IGN annonce 30 req/s sur le WFS, mais un 429 réel a été
// observé avec des vagues de 20 tirées d'un coup (la fenêtre glissante d'une
// seconde peut être dépassée si plusieurs vagues se chevauchent). On reste
// nettement en dessous de la limite documentée, avec de la marge.
// Réglable (voir setWfsMaxRequestsPerSecond) : la documentation IGN annonce
// 30 req/s, mais un usage soutenu (comme une longue session de test) peut
// déclencher un ralentissement anti-abus côté serveur indépendant du débit
// instantané — dans ce cas, seul un débit nettement plus prudent (et un peu
// de patience) y remédie, aucun code côté client ne peut le contourner.
let wfsMaxRequestsPerSecond = 10;
/** Permet d'ajuster le débit WFS max depuis l'appelant (un import ES6 ne peut
 * pas réassigner directement une variable exportée par un autre module). */
export function setWfsMaxRequestsPerSecond(value) {
  wfsMaxRequestsPerSecond = value;
}

export const wfsRateLimiter = (() => {
  let timestamps = [];
  return {
    async wait() {
      const maxPerSec = wfsMaxRequestsPerSecond;
      for (;;) {
        const now = Date.now();
        timestamps = timestamps.filter((t) => now - t < 1000);
        if (timestamps.length < maxPerSec) {
          timestamps.push(now);
          return;
        }
        await new Promise((r) => setTimeout(r, 1000 - (now - timestamps[0]) + 5));
      }
    },
  };
})();

// Nouvel essai en cas d'échec réseau (« Failed to fetch »), de limite de
// débit (429) ou d'erreur serveur (5xx) : les services de la Géoplateforme
// connaissent des saturations passagères (constatées le 28/09/2026), qui se
// résorbent en quelques secondes. Attente croissante : 0,5 s, 1 s, 2 s, 4 s.
export async function fetchWithRetry(url, options, maxAttempts = 5, service = "alti") {
  let lastError;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    await attendrePause(service);
    await rateLimiter.wait();
    try {
      const res = await fetch(url, options);
      if (res.status === 429) {
        lastError = new Error("HTTP 429 (limite de débit de l'IGN)");
        signalerRefus(service);
        continue;
      }
      if (res.status === 403) {
        // Accès refusé : réessayer ne ferait qu'insister auprès d'un serveur
        // qui bloque déjà cette adresse IP.
        throw Object.assign(new Error("HTTP 403 : accès refusé par le service de l'IGN"), { definitif: true });
      }
      if (!res.ok) {
        throw new Error("HTTP " + res.status);
      }
      try {
        return await res.json();
      } catch (e) {
        // Réponse 200 non JSON (incident du service, voir fetchIGNRoadsPage) :
        // l'essai suivant contourne le cache HTTP du navigateur.
        options = { ...options, cache: "reload" };
        throw e;
      }
    } catch (e) {
      if (e.definitif) throw e;
      lastError = e;
      await new Promise((r) => setTimeout(r, attenteGigue(500, attempt)));
    }
  }
  throw lastError;
}

export async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
