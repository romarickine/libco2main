// SPDX-License-Identifier: EUPL-1.2
// Copyright (c) 2026 Lib&CO2 SASU — La carte du sans-voiture, licence EUPL 1.2 (voir iso/LICENCE.md).
// ==========================================================================
// Libellés des deux réglages de la carte (sens du trajet, trafic voiture),
// communs à la page (infobulles, bandeau « carte affichée ») et à l'image
// exportée. Sans accès à la page : utilisable aussi par l'outil en lots.
// ==========================================================================
import { COEF_TEMPS_VOITURE_URBAIN } from "./config.js";

const fois = (m) => String(COEF_TEMPS_VOITURE_URBAIN[m]).replace(".", ",");

/**
 * Sens du trajet.
 * nom : nom court de l'option ; infobulle : texte de l'icône ;
 * court : bandeau sur la carte ; detail : phrase « carte affichée ».
 */
export const LIBELLES_SENS = {
  "aller-retour": {
    nom: "Aller-retour",
    infobulle: "Aller-retour : chaque mode est comparé à la voiture sur l’aller et le retour cumulés.",
    court: "Aller-retour",
    detail: "sur l’aller et le retour cumulés",
  },
  depart: {
    nom: "J’en pars",
    infobulle: "J’en pars : trajets qui partent de l’adresse.",
    court: "Départ de l’adresse",
    detail: "sur les trajets qui partent de l’adresse",
  },
  arrivee: {
    nom: "J’y vais",
    infobulle: "J’y vais : trajets qui arrivent à l’adresse.",
    court: "Arrivée à l’adresse",
    detail: "sur les trajets qui arrivent à l’adresse",
  },
};

/** Trafic voiture (moment du trajet). Mêmes champs que LIBELLES_SENS. */
export const LIBELLES_MOMENT = {
  pointe: {
    nom: "Trafic dense",
    infobulle:
      "Trafic dense (heures de pointe) : en ville, la voiture met " + fois("pointe") + " fois plus de temps que sur route vide. Hors ville, rien ne change.",
    court: "trafic dense",
    detail: "avec une voiture en trafic dense, aux heures de pointe (en ville, " + fois("pointe") + " fois plus de temps que sur route vide)",
  },
  journee: {
    nom: "Trafic fluide",
    infobulle:
      "Trafic fluide (moyenne de la journée) : en ville, la voiture met " + fois("journee") + " fois plus de temps que sur route vide. Hors ville, rien ne change.",
    court: "trafic fluide",
    detail: "avec une voiture en trafic fluide, moyenne de la journée (en ville, " + fois("journee") + " fois plus de temps que sur route vide)",
  },
};

/** Bandeau court posé sur la carte : « Aller-retour · trafic dense ». */
export function texteCourtReglages(direction, moment) {
  const s = LIBELLES_SENS[direction] || LIBELLES_SENS.depart;
  const m = LIBELLES_MOMENT[moment];
  return s.court + (m ? " · " + m.court : "");
}

/** Phrase complète : ce que montre la carte affichée. */
export function texteDetailReglages(direction, moment) {
  const s = LIBELLES_SENS[direction] || LIBELLES_SENS.depart;
  const m = LIBELLES_MOMENT[moment];
  return "Zones où la marche, le vélo ou le vélo électrique battent la voiture " + s.detail + (m ? ", " + m.detail : "") + ".";
}
