// SPDX-License-Identifier: EUPL-1.2
// Copyright (c) 2026 Lib&CO2 SASU — La carte du sans-voiture, licence EUPL 1.2 (voir iso/LICENCE.md).
// ==========================================================================
// Textes d'un calcul terminé : résumé du réseau (« Détails du calcul ») et
// diagnostics envoyés à la console (réseau tronqué, zone au bord du rayon,
// durée maximale atteinte, rayon agrandi). Sans accès à la page ; appelées
// par ui.js.
// ==========================================================================
import { URBAN_CLASSIFICATION_RADIUS_M } from "./graph.js";

/**
 * Résumé du réseau et des hypothèses voiture d'un calcul.
 * @param {object} computation  Résultat de computeIsochronesNetwork.
 * @param {{probeJunctionCount: number, usedRadiusMeters: number, moment: string}} contexte
 * @returns {string}
 */
export function texteReseau(computation, { probeJunctionCount, usedRadiusMeters, moment }) {
  const { nodeCount, edgeCount, urbanContext, delayCarApplied, facteurCongestion, partReseauUrbain, parkingLisiere } = computation;
  return (
    nodeCount +
    " nœuds, " +
    edgeCount +
    " rues (rayon interrogé : " +
    usedRadiusMeters / 1000 +
    " km, sonde : " +
    probeJunctionCount +
    " carrefours/1km) — contexte détecté : " +
    (urbanContext.isUrban ? "urbain" : "rural") +
    " (" +
    urbanContext.junctionCount +
    " carrefours à moins de " +
    URBAN_CLASSIFICATION_RADIUS_M +
    " m, délai voiture appliqué : " +
    delayCarApplied +
    " min ; temps voiture × " +
    String(facteurCongestion ?? 1).replace(".", ",") +
    (moment === "pointe" ? " en trafic dense (heures de pointe)" : " en trafic fluide (moyenne de la journée)") +
    " sur les tronçons en ville, soit " +
    Math.round((partReseauUrbain ?? 0) * 100) +
    " % du réseau)" +
    (parkingLisiere
      ? " — adresse hors réseau voiture : voiture garée à " +
        parkingLisiere.distanceMeters +
        " m, marche ajoutée au temps voiture"
      : "")
  );
}

/**
 * Diagnostics d'un calcul pour la console (le message à l'usager reste
 * « Calcul terminé. »).
 * @param {object} computation  Résultat de computeIsochronesNetwork.
 * @param {{probeChosenRadiusMeters: number, usedRadiusMeters: number, radiusRetried: boolean}} contexte
 * @returns {string[]} Lignes, sans le préfixe « Carte : ».
 */
export function lignesDiagnostic(computation, { probeChosenRadiusMeters, usedRadiusMeters, radiusRetried }) {
  const { results, rawConnectivity, roadsTruncated, rawFeatureCount } = computation;
  const modeLabelsFr = { Walk: "Marche", Bike: "Vélo", Ebike: "Vélo électrique" };
  const truncatedModes = ["Walk", "Bike", "Ebike"]
    .filter((key) => results[key].possiblyTruncated)
    .map((key) => modeLabelsFr[key]);
  const bikeEbikeIdentical =
    !results.Bike.possiblyTruncated &&
    !results.Ebike.possiblyTruncated &&
    results.Bike.hexagonCount > 0 &&
    results.Bike.hexagonCount === results.Ebike.hexagonCount;

  const formatDiagnosis = (d) => {
    const total = d.excludedByFilter + d.beyondTimeBudget + d.carWins + d.other;
    if (total === 0) {
      return 'aucune arête de frontière (zone entourée de "gagnant")';
    }
    const pct = (n) => Math.round((n / total) * 100);
    return (
      d.carWins +
      " arêtes (" +
      pct(d.carWins) +
      "%) où la voiture gagne réellement, " +
      d.excludedByFilter +
      " (" +
      pct(d.excludedByFilter) +
      "%) exclues par le filtre de vitesse, " +
      d.beyondTimeBudget +
      " (" +
      pct(d.beyondTimeBudget) +
      "%) hors du budget-temps du mode" +
      (d.other > 0 ? ", " + d.other + " (" + pct(d.other) + "%) autre" : "")
    );
  };

  const rawPct = Math.round((rawConnectivity.reachable / rawConnectivity.total) * 100);
  // Diagnostic technique (connexité brute) gardé pour la console, pas pour
  // l'utilisateur ; seul l'agrandissement du rayon lui est signalé.
  console.info(
    "Connexité brute du réseau : " + rawConnectivity.reachable + "/" + rawConnectivity.total + " nœuds (" + rawPct + " %).",
  );
  // Plafond de recherche atteint : la zone s'arrête à la durée maximale du
  // mode, pas là où la voiture reprend l'avantage (signalé à l'usager).
  const modesPlafond = ["Walk", "Bike", "Ebike"].filter((key) => results[key].plafondAtteint);
  const notePlafond = modesPlafond.length
    ? " " +
      modesPlafond
        .map(
          (key) =>
            "La zone " +
            modeLabelsFr[key].toLowerCase() +
            " s'arrête en partie à la durée maximale de trajet calculée (" +
            results[key].plafondAtteint.minutes +
            " min, sur " +
            Math.round(results[key].plafondAtteint.partFrontiere * 100) +
            " % de sa limite) : au-delà, ce mode pourrait encore arriver avant la voiture.",
        )
        .join(" ")
    : "";
  const connectivityNote = radiusRetried
    ? "Zone de calcul agrandie de " +
      probeChosenRadiusMeters / 1000 +
      " à " +
      usedRadiusMeters / 1000 +
      " km pour ne pas couper les zones."
    : "";

  // Message à l'usager : « Calcul terminé. » seulement (les diagnostics ne
  // lui apprennent rien). Le détail
  // (réseau tronqué, zone au bord, plafond, vélo = VAE) reste dans la
  // console pour le diagnostic.
  const diagnosticsConsole = [];
  if (roadsTruncated) diagnosticsConsole.push("téléchargement du réseau tronqué (" + rawFeatureCount + " tronçons, limite de pagination atteinte)");
  if (truncatedModes.length > 0) diagnosticsConsole.push("zone " + truncatedModes.join(" et ") + " au bord du rayon interrogé (" + usedRadiusMeters + " m)");
  if (notePlafond) diagnosticsConsole.push(notePlafond.trim());
  if (bikeEbikeIdentical)
    diagnosticsConsole.push(
      "vélo et VAE identiques ; frontière vélo : " + formatDiagnosis(results.Bike.frontierDiagnosis) + " ; VAE : " + formatDiagnosis(results.Ebike.frontierDiagnosis),
    );
  if (connectivityNote) diagnosticsConsole.push(connectivityNote);
  for (const key of ["Walk", "Bike", "Ebike"])
    diagnosticsConsole.push(modeLabelsFr[key] + " " + results[key].hexagonCount + " hexagones" + (results[key].possiblyTruncated ? ", tronquée" : ""));
  return diagnosticsConsole;
}
