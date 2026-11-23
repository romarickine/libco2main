// SPDX-License-Identifier: EUPL-1.2
// Copyright (c) 2026 Lib&CO2 SASU — La carte du sans-voiture, licence EUPL 1.2 (voir iso/LICENCE.md).
// ==========================================================================
// Contenu du panneau « temps jusqu'à ce point » (clic sur la carte) : temps
// porte-à-porte de chaque mode et de la voiture, puis détails techniques
// repliés. Fonction pure : reçoit les données d'inspection (inspection.js)
// et le dernier calcul, renvoie le HTML ; ui.js l'affiche.
// ==========================================================================
import { haversineMeters } from "./geo.js";
import { echapperHtml } from "../../shared/js/echappement.js";

const MODE_LABELS = { Walk: "Marche", Bike: "Vélo", Ebike: "Vélo électrique" };

/**
 * HTML du panneau d'inspection d'un point.
 * @param {object} info  Réponse de inspecter(lon, lat) (inspection.js).
 * @param {{lon: number, lat: number, direction: string, delayCarApplied: number}} calcul  Dernier calcul affiché.
 * @returns {string}
 */
export function htmlInspection(info, calcul) {
  const { nodeLon, nodeLat, snapDistance, carDirect, carEffective, carNetworkDistance } = info;
  const straightLineFromOrigin = haversineMeters(calcul.lon, calcul.lat, nodeLon, nodeLat);
  // Aller-retour : deux trajets, donc deux accès (vélo ou stationnement) et
  // deux comblements à pied jusqu'au réseau voiture (facteurTrajets, isochrones.js).
  const allerRetour = calcul.direction === "aller-retour";
  const facteurTrajets = info.facteurTrajets;
  const carIsFallback = carDirect === undefined && carEffective !== Infinity;
  const carIsUnreachable = carEffective === Infinity;

  // --- Affichage principal : temps total porte-à-porte (délai d'accès
  // inclus) pour chaque mode, directement comparable à la voiture, sans
  // avoir à déplier les détails techniques pour comprendre le calcul.
  // Le délai propre à chaque mode se déduit de carPenalty (déjà calculé
  // dans isochrones.js comme la différence de délai d'accès entre la
  // voiture et ce mode) et du délai voiture appliqué à ce calcul :
  // délai_mode = délai_voiture - carPenalty. Pour la marche, carPenalty =
  // délai_voiture (pas de délai propre) ; pour vélo/VAE, carPenalty =
  // délai_voiture - délai_vélo.
  const delayCarSeconds = calcul.delayCarApplied * 60 * facteurTrajets;
  const titres = {
    depart: "Temps de l’adresse jusqu’à ce point",
    arrivee: "Temps de ce point jusqu’à l’adresse",
    "aller-retour": "Temps aller + retour (adresse → ce point → adresse)",
  };
  let html =
    "<strong>" +
    (titres[calcul.direction] || titres.depart) +
    "</strong> (" +
    snapDistance.toFixed(0) +
    " m du point cliqué)<br>";
  const enTete = allerRetour
    ? ["Trajets aller + retour", "+ Accès (×2)", "Total aller-retour"]
    : ["Trajet", "+ Accès", "Total porte-à-porte"];
  html +=
    '<table data-style="width:100%; margin-top:4px;"><tr><th data-style="text-align:left;">Mode</th>' +
    enTete.map((t) => '<th data-style="text-align:left;">' + t + "</th>").join("") +
    "</tr>";
  const carTotalSeconds = carIsUnreachable ? null : carEffective + delayCarSeconds;
  for (const mode of info.modes) {
    const mt = mode.temps;
    const ownDelaySeconds = delayCarSeconds - mode.carPenalty * facteurTrajets;
    if (mt === undefined) {
      html += "<tr><td>" + (MODE_LABELS[mode.key] || mode.key) + '</td><td colspan="3">hors budget-temps</td></tr>';
      continue;
    }
    const totalSeconds = mt + ownDelaySeconds;
    const beatsCarr = carTotalSeconds !== null && totalSeconds < carTotalSeconds;
    const verdict = carTotalSeconds === null ? "" : beatsCarr ? " ✅" : " ❌";
    html +=
      "<tr><td>" +
      (MODE_LABELS[mode.key] || mode.key) +
      "</td><td>" +
      (mt / 60).toFixed(1) +
      " min</td><td>+" +
      (ownDelaySeconds / 60).toFixed(1) +
      " min</td><td><strong>" +
      (totalSeconds / 60).toFixed(1) +
      " min</strong>" +
      verdict +
      "</td></tr>";
  }
  if (carIsUnreachable) {
    html += '<tr><td>Voiture</td><td colspan="3">inaccessible</td></tr>';
  } else {
    html +=
      "<tr><td>Voiture</td><td>" +
      (carEffective / 60).toFixed(1) +
      " min" +
      (carIsFallback ? " (estimé)" : "") +
      "</td><td>+" +
      (delayCarSeconds / 60).toFixed(1) +
      " min</td><td><strong>" +
      (carTotalSeconds / 60).toFixed(1) +
      " min</strong></td></tr>";
  }
  html += "</table>";
  html +=
    '<p class="hint" data-style="margin-top:4px;">« Accès » = temps pour détacher/rattacher son vélo, ou trouver une place et se garer (plus long en ville)' +
    (allerRetour ? ", compté une fois à l’aller et une fois au retour" : "") +
    ". ✅ = ce mode " +
    (allerRetour ? "fait l’aller-retour plus vite" : "arrive plus vite") +
    " que la voiture porte-à-porte à ce point précis.</p>";

  // --- Détails techniques : repliés par défaut (usage interne, comparaison
  // à une source externe type Google Maps, diagnostic d'un détour ou d'une
  // vitesse suspecte) — pas destinés à l'usager final. ---
  let advancedHtml = "";
  advancedHtml +=
    "Degré du nœud (arêtes qui s’y rejoignent) : " +
    info.degre +
    (info.degre >= 3
      ? " — compté comme carrefour (pénalité voiture appliquée)"
      : " — pas un carrefour") +
    "<br>";
  advancedHtml +=
    "Distance à vol d’oiseau depuis le départ : " + (straightLineFromOrigin / 1000).toFixed(2) + " km<br><br>";
  advancedHtml += "<strong>Voiture</strong> : ";
  if (carIsUnreachable) {
    advancedHtml += "inaccessible (aucun accès voiture à moins de 5 km)";
  } else if (carIsFallback) {
    advancedHtml +=
      (carEffective / 60).toFixed(1) +
      " min <em>(estimé — nœud non relié au réseau voiture, repli via le point voiture le plus proche + marche)</em>";
  } else {
    advancedHtml += (carDirect / 60).toFixed(1) + " min (calculé directement)";
    if (carNetworkDistance !== undefined) {
      const detourRatio = carNetworkDistance / straightLineFromOrigin;
      const impliedSpeed = carNetworkDistance / 1000 / (carDirect / 3600);
      const junctionDelaySum = info.carJunctionDelay;
      const junctionCount = Math.round(junctionDelaySum / 6); // 6 s par carrefour pour la voiture
      const junctionShare = junctionDelaySum / carDirect;
      advancedHtml +=
        "<br>Distance réseau réellement parcourue : " +
        (carNetworkDistance / 1000).toFixed(2) +
        " km" +
        " (×" +
        detourRatio.toFixed(2) +
        " par rapport au vol d’oiseau)" +
        "<br>Vitesse moyenne implicite : " +
        impliedSpeed.toFixed(1) +
        " km/h" +
        "<br>Cumul des pénalités de carrefour sur ce trajet : " +
        (junctionDelaySum / 60).toFixed(1) +
        " min (" +
        junctionCount +
        " carrefours traversés, soit " +
        (junctionShare * 100).toFixed(0) +
        "% du temps total)" +
        (junctionShare > 0.3
          ? ' — <strong data-style="color:var(--danger);">part anormalement élevée, probablement des faux carrefours (ex. fusion erronée des deux sens d’une route à chaussées séparées)</strong>'
          : "") +
        (detourRatio > 1.6
          ? '<br><strong data-style="color:var(--danger);">Détour important, probablement topologique</strong>'
          : impliedSpeed < 30 && junctionShare <= 0.3
            ? '<br><strong data-style="color:var(--danger);">Vitesse anormalement basse, probablement une donnée de vitesse manquante/sous-estimée sur ce trajet</strong>'
            : "");
    }
  }

  // Attributs bruts des tronçons touchant ce nœud — pour vérifier directement
  // ce que le parseur a réellement lu (nature, vitesse_moyenne_vl, importance)
  // plutôt que de deviner depuis l'extérieur si un champ est mal nommé ou
  // absent. Le "rang" est celui utilisé pour décider si une pénalité de
  // carrefour s'applique — utile pour comprendre pourquoi un croisement
  // compte ou non.
  const incidentEdges = info.troncons;
  if (incidentEdges.length > 0) {
    advancedHtml += "<br><strong>Tronçons connectés à ce nœud (données brutes)</strong>";
    advancedHtml +=
      '<table data-style="width:100%; margin-top:4px;"><tr><th data-style="text-align:left;">Nature</th><th data-style="text-align:left;">Vitesse déclarée</th><th data-style="text-align:left;">Longueur</th></tr>';
    for (const e of incidentEdges) {
      advancedHtml +=
        "<tr><td>" +
        (e.nature ? echapperHtml(e.nature) : "<em>(vide)</em>") +
        "</td><td>" +
        (e.vitesse != null ? e.vitesse + " km/h" : "<em>absente</em>") +
        "</td><td>" +
        e.length.toFixed(0) +
        " m</td></tr>";
    }
    advancedHtml += "</table>";
  }

  advancedHtml +=
    '<br><br><table data-style="width:100%;"><tr><th data-style="text-align:left;">Mode</th><th data-style="text-align:left;">Temps</th><th data-style="text-align:left;">Seuil à battre</th><th data-style="text-align:left;">Résultat</th></tr>';
  for (const mode of info.modes) {
    const mt = mode.temps;
    const seuil = carEffective === Infinity ? Infinity : carEffective + mode.carPenalty * facteurTrajets;
    const label = mt === undefined ? "hors budget-temps" : (mt / 60).toFixed(1) + " min";
    const seuilLabel = seuil === Infinity ? "—" : (seuil / 60).toFixed(1) + " min";
    const verdict = mt === undefined ? "—" : mt < seuil ? "✅ gagne" : "❌ perd";
    advancedHtml +=
      "<tr><td>" + mode.key + "</td><td>" + label + "</td><td>" + seuilLabel + "</td><td>" + verdict + "</td></tr>";
  }
  advancedHtml += "</table>";

  html +=
    '<details data-style="margin-top:8px;"><summary data-style="cursor:pointer; color:var(--muted); font-size:11.5px;">Détails techniques (pour vérification)</summary>' +
    '<div data-style="margin-top:6px;">' +
    advancedHtml +
    "</div></details>";
  return html;
}
