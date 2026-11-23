// © 2026 Lib&CO2 SASU — tous droits réservés. Reproduction, modification ou redistribution du code interdites sans accord écrit préalable.
/**
 * calcul-msp-deplacements.js — déplacements des praticiens et du staff (calcul pur)
 * ---------------------------------------------------------------------------
 * Domicile-travail, tournées à domicile et déplacements professionnels, avec
 * la part usage et la part fabrication des véhicules, mode par mode. Les
 * déplacements de la patientèle restent dans calcul-msp.js. Utilisé par
 * calcul-msp.js.
 */
import { FE_TRANSPORT } from "../../shared/js/data/facteurs-emission.js";
import { FACTEURS_VEHICULES_USAGE_FABRICATION } from "./data/facteurs-emission-msp.js";



/**
 * Fonction générique : répartit un kilométrage annuel entre plusieurs modes
 * (ex. 70% voiture / 30% vélo), chaque mode appliquant son propre facteur
 * usage/fabrication. Réutilisée pour les trois blocs de la section
 * "Déplacements" d'un praticien (domicile-travail, tournées, déplacements
 * professionnels annuels), qui ne diffèrent que par la façon dont le
 * kilométrage annuel total est obtenu en amont.
 */
function calculModeMixteAnnuel(kmAnnuelsTotal, modes) {
  let emissionsUsage = 0;
  let emissionsFabricationVehicule = 0;
  for (const { mode, part } of modes) {
    const kmAnnuelsMode = kmAnnuelsTotal * (part / 100);
    const fVehicule = FACTEURS_VEHICULES_USAGE_FABRICATION[mode];
    if (fVehicule) {
      emissionsUsage += kmAnnuelsMode * fVehicule.usage;
      emissionsFabricationVehicule += kmAnnuelsMode * fVehicule.fabrication;
    } else {
      emissionsUsage += kmAnnuelsMode * FE_TRANSPORT[mode].value; // dont marche = 0
    }
  }
  return { kmAnnuels: kmAnnuelsTotal, emissionsUsage, emissionsFabricationVehicule };
}

function calculDomicileTravailUnePersonne(km_aller, mode, joursSemaine, semainesAn) {
  const kmAnnuels = km_aller * 2 * joursSemaine * semainesAn;
  const fVehicule = FACTEURS_VEHICULES_USAGE_FABRICATION[mode];
  if (fVehicule) {
    return {
      kmAnnuels,
      emissionsUsage: kmAnnuels * fVehicule.usage,
      emissionsFabricationVehicule: kmAnnuels * fVehicule.fabrication,
    };
  }
  return { kmAnnuels, emissionsUsage: kmAnnuels * FE_TRANSPORT[mode].value, emissionsFabricationVehicule: 0 };
}

/**
 * Déplacements des praticiens et du staff : domicile-travail, tournées à
 * domicile et déplacements professionnels annuels, chacun séparé entre usage
 * (carburant, électricité) et fabrication du véhicule, avec des modes
 * de transport mixtes (parts en %).
 * @param {object[]} praticiens
 * @param {object} staffAdmin
 * @returns {object} kgCO2e/an par catégorie, totaux usage et fabrication, détail par praticien.
 */
export function calculDeplacementsDomicileTravail(praticiens, staffAdmin) {
  // Chaque catégorie de trajet reste isolée (pas de fusion), pour permettre
  // une restitution détaillée poste par poste plutôt qu'un seul agrégat.
  let usageDomicileTravail = 0,
    fabricationDomicileTravail = 0;
  let usageTournees = 0,
    fabricationTournees = 0;
  let usageDeplacementsProAnnuels = 0,
    fabricationDeplacementsProAnnuels = 0;
  const detailParPraticien = [];
  // Kilomètres par mode (plan d'action : gain sur la part concernée).
  const parts = { quotidien: [], congres: [] };
  const ajouterParts = (liste, kmTotal, modes) => {
    for (const { mode, part } of modes || []) if (kmTotal > 0 && part > 0) liste.push({ km: kmTotal * (part / 100), mode });
  };

  for (const p of praticiens) {
    const kmAnnuelsDomicileTravail = p.distanceDomicileTravail * 2 * p.joursTravaillesSemaine * p.semainesTravailleesAn;
    const rTrajet = calculModeMixteAnnuel(kmAnnuelsDomicileTravail, p.modesDomicileTravail);
    const rTournees = calculModeMixteAnnuel(p.tourneesDomicile.kmAnnuel, p.tourneesDomicile.modes);
    const rCongres = calculModeMixteAnnuel(p.deplacementsProAnnuels.kmAnnuel, p.deplacementsProAnnuels.modes);
    ajouterParts(parts.quotidien, kmAnnuelsDomicileTravail, p.modesDomicileTravail);
    ajouterParts(parts.quotidien, p.tourneesDomicile.kmAnnuel, p.tourneesDomicile.modes);
    ajouterParts(parts.congres, p.deplacementsProAnnuels.kmAnnuel, p.deplacementsProAnnuels.modes);

    usageDomicileTravail += rTrajet.emissionsUsage;
    fabricationDomicileTravail += rTrajet.emissionsFabricationVehicule;
    usageTournees += rTournees.emissionsUsage;
    fabricationTournees += rTournees.emissionsFabricationVehicule;
    usageDeplacementsProAnnuels += rCongres.emissionsUsage;
    fabricationDeplacementsProAnnuels += rCongres.emissionsFabricationVehicule;

    detailParPraticien.push({
      id: p.id,
      domicileTravail: rTrajet,
      tournees: rTournees,
      deplacementsProAnnuels: rCongres,
      kmAnnuels: rTrajet.kmAnnuels + rTournees.kmAnnuels + rCongres.kmAnnuels,
      emissionsUsage: rTrajet.emissionsUsage + rTournees.emissionsUsage + rCongres.emissionsUsage,
      emissionsFabricationVehicule:
        rTrajet.emissionsFabricationVehicule +
        rTournees.emissionsFabricationVehicule +
        rCongres.emissionsFabricationVehicule,
    });
  }

  // Le staff admin n'a qu'un trajet domicile-travail (pas de tournées ni de congrès à ce jour).
  // Conservé isolément (en plus d'être ajouté aux agrégats) pour pouvoir calculer
  // l'empreinte propre du staff admin, distincte de celle des praticiens.
  const rAdmin = calculDomicileTravailUnePersonne(
    staffAdmin.distanceDomicileTravailMoyenne,
    staffAdmin.modeDomicileTravailMoyen,
    staffAdmin.joursTravaillesSemaine,
    staffAdmin.semainesTravailleesAn,
  );
  const usageAdmin = rAdmin.emissionsUsage * staffAdmin.etp;
  const fabricationAdmin = rAdmin.emissionsFabricationVehicule * staffAdmin.etp;
  if (rAdmin.kmAnnuels > 0 && staffAdmin.etp > 0) {
    parts.quotidien.push({ km: rAdmin.kmAnnuels * staffAdmin.etp, mode: staffAdmin.modeDomicileTravailMoyen });
  }
  usageDomicileTravail += usageAdmin;
  fabricationDomicileTravail += fabricationAdmin;

  return {
    domicileTravail: {
      usage: usageDomicileTravail,
      fabricationVehicule: fabricationDomicileTravail,
      total: usageDomicileTravail + fabricationDomicileTravail,
    },
    tournees: {
      usage: usageTournees,
      fabricationVehicule: fabricationTournees,
      total: usageTournees + fabricationTournees,
    },
    deplacementsProAnnuels: {
      usage: usageDeplacementsProAnnuels,
      fabricationVehicule: fabricationDeplacementsProAnnuels,
      total: usageDeplacementsProAnnuels + fabricationDeplacementsProAnnuels,
    },
    staffAdmin: { usage: usageAdmin, fabricationVehicule: fabricationAdmin, total: usageAdmin + fabricationAdmin },
    // Agrégats conservés pour le calcul de l'empreinte totale
    usageTotal: usageDomicileTravail + usageTournees + usageDeplacementsProAnnuels,
    fabricationVehiculeTotal: fabricationDomicileTravail + fabricationTournees + fabricationDeplacementsProAnnuels,
    detailParPraticien,
    parts,
  };
}
