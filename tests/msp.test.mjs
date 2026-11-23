// Lib&CO2 MSP : bilan de la structure, fiches par praticien, gains des
// actions et total du plan, sur 80 structures tirées au hasard (graine fixe).
// Référence : tests/references/msp.json.
import "./outils/navigateur-minimal.mjs";
import { test } from "node:test";
import { etatInitial, nouveauPraticien, migrerEtat, chargerDonneesCalcul, calculerBilanDepuisEtat } from "../msp/js/etat-msp.js";
import { MODES_DEPLACEMENT, PROFESSIONS_APL } from "../msp/js/ui/commun.js";
import { FACTEURS_MOBILIER_UNITE } from "../msp/js/data/facteurs-emission-msp.js";
import { FE_ENERGIE } from "../shared/js/data/facteurs-emission.js";
import { COMMUNES } from "../shared/js/data/communes-insee.js";
import { TOUTES_ACTIONS, reductionEstimee, actionProposee, totalReductionPlanMSP } from "../msp/js/ui/ecran-actions.js";
import { verifierReference, aleatoire, choisir } from "./outils/references.mjs";

const ANNEE = 2026;
const MODES_QUOTIDIENS = MODES_DEPLACEMENT.filter((m) => !m.startsWith("avion"));

function repartition(rnd) {
  const n = 1 + Math.floor(rnd() * 3);
  const modes = [];
  let reste = 100;
  for (let i = 0; i < n; i++) {
    const part = i === n - 1 ? reste : Math.round(rnd() * reste);
    reste -= part;
    modes.push({ mode: choisir(rnd, MODES_QUOTIDIENS), part });
  }
  return modes;
}

function structureAuHasard(rnd) {
  const e = etatInitial();
  const n = (max, pas = 1) => Math.round((rnd() * max) / pas) * pas;
  const surface = 80 + n(900);
  e.structureMSP = {
    nom: "MSP " + n(1000),
    commune: choisir(rnd, COMMUNES).code,
    surfaceTotale: surface,
    local: {
      energieChauffage: choisir(rnd, Object.keys(FE_ENERGIE)),
      consoReelle: rnd() < 0.3 ? { elec_kWh: n(80000, 10), chauffage_kWh: n(120000, 10) } : null,
      localDeporte: rnd() < 0.15 ? { surface: 10 + n(60) } : null,
      batiment: {
        anneeConstruction: rnd() < 0.4 ? null : 1950 + n(76),
        renovationLourde: rnd() < 0.6 ? null : { annee: 1995 + n(31), coutTravaux: n(surface * 600, 100) },
      },
    },
  };
  const nbPraticiens = 1 + n(9);
  e.praticiens = [];
  for (let i = 0; i < nbPraticiens; i++) {
    const p = nouveauPraticien("p" + i);
    const prof = choisir(rnd, PROFESSIONS_APL);
    Object.assign(p, {
      profession: prof.label,
      professionAPL: prof.valeur,
      nbActesAnnuel: n(9000, 10),
      partLieuFixe: n(100),
      surfaceDediee: n(Math.floor(surface / nbPraticiens)),
      distanceDomicileTravail: n(40, 0.5),
      modesDomicileTravail: repartition(rnd),
      joursTravaillesSemaine: choisir(rnd, [3, 4, 4.5, 5]),
      semainesTravailleesAn: 36 + n(12),
      tourneesDomicile: { kmAnnuel: rnd() < 0.5 ? 0 : n(25000, 10), modes: repartition(rnd) },
      deplacementsProAnnuels: { kmAnnuel: n(5000, 10), modes: [{ mode: choisir(rnd, MODES_DEPLACEMENT), part: 100 }] },
      alimentation: { repasParSemaine: n(5), pctVegetarien: n(100, 10) },
      prescriptions: { montantAnnuelMedicaments: n(400000, 100), actesParamedicauxExternes: rnd() < 0.5 ? [] : [{ profession: "kinesitherapeute", nbActesAnnuel: n(2000) }] },
      pharmacien: { caMedicaments: n(2000000, 100), caParapharmacie: n(300000, 100), coeffAchatPrescriptions: n(100) },
      numerique: { nbOrdisFixes: n(2), nbOrdisPortables: n(2), nbEcransSuppl: n(2), dureeDetentionOrdis: 3 + n(5), autreMaterielInfo: [] },
      materielDedie: rnd() < 0.5 ? [] : [{ valeurAchat: n(30000, 100), dureeDetention: 5 + n(5) }],
      mobilierDedie: rnd() < 0.5 ? [] : [{ type: choisir(rnd, Object.keys(FACTEURS_MOBILIER_UNITE)), nombre: 1 + n(4), dureeDetention: 8 + n(7) }],
    });
    e.praticiens.push(p);
  }
  e.staffAdmin = {
    ...e.staffAdmin,
    etp: n(5, 0.5),
    surfaceDediee: n(40),
    distanceDomicileTravailMoyenne: n(30, 0.5),
    modeDomicileTravailMoyen: choisir(rnd, MODES_QUOTIDIENS),
    numerique: { ...e.staffAdmin.numerique, nbOrdisFixes: n(3), nbEcransSuppl: n(3), usageNumerique: choisir(rnd, ["faible", "moyen", "fort"]) },
    mobilier: rnd() < 0.5 ? [] : [{ type: "armoire", nombre: 1 + n(3), dureeDetention: 15 }],
  };
  e.postesMutualises = {
    materielSecretariat: { montantAnnuelConsommables: n(5000, 10) },
    services: { comptaBanqueAssurance: n(15000, 10), sousTraitance: n(15000, 10) },
    fret: { nbColisAn: n(300) },
    materielPartage: rnd() < 0.5 ? [] : [{ type: "echographe", valeurAchat: n(60000, 100), dureeDetention: 7 }],
    dechets: Object.fromEntries(Object.keys(e.postesMutualises.dechets).map((k) => [k, rnd() < 0.5 ? 0 : n(20, 0.5)])),
  };
  return e;
}

function evaluer(e) {
  const r = calculerBilanDepuisEtat(e, ANNEE);
  const choix = Object.fromEntries(TOUTES_ACTIONS.map((a) => [a.id, { active: true, valeur: a.unit === "degres" ? a.defaultDegres || 1 : (a.defaultPct ?? 50) }]));
  const proposees = TOUTES_ACTIONS.filter((a) => actionProposee(a, r));
  return {
    r,
    gains: proposees.map((a) => [a.id, reductionEstimee(a, choix[a.id], r)]),
    totalPlan: totalReductionPlanMSP(proposees, choix, r),
  };
}

test("MSP : 80 structures tirées au hasard", async () => {
  await chargerDonneesCalcul();
  const rnd = aleatoire(20261122);
  const sortie = [];
  for (let i = 0; i < 80; i++) {
    const e = structureAuHasard(rnd);
    sortie.push({ saisie: e, ...evaluer(e) });
  }
  verifierReference("msp-hasard", sortie);
});

test("MSP : un brouillon ancien est complété sans erreur", async () => {
  await chargerDonneesCalcul();
  const ancien = etatInitial();
  ancien.structureMSP.commune = "42218";
  ancien.structureMSP.surfaceTotale = 300;
  const p = nouveauPraticien("a");
  p.modeDomicileTravail = "velo_meca";
  delete p.modesDomicileTravail;
  delete p.pharmacien;
  ancien.praticiens = [p];
  verifierReference("msp-migration", evaluer(migrerEtat(ancien)));
});

test("MSP : import d'archive, bilans mal formés écartés", async () => {
  const assert = (await import("node:assert/strict")).default;
  const { importerArchive, bilanImportable } = await import("../msp/js/main-msp.js");
  localStorage.clear();
  const bon = { id: "a1", horodatage: "2026-11-01T10:00:00.000Z", structureMSP: { nom: "MSP du Pilat" }, resultat: { empreinteTotale: 42000 } };
  const archive = {
    bilans: [
      bon,
      { ...bon }, // même identifiant : ignoré
      { ...bon, id: "a2", resultat: { empreinteTotale: "<img src=x>" } },
      { ...bon, id: "a3", horodatage: "pas une date" },
      { ...bon, id: "a4", structureMSP: { nom: { html: "<b>" } } },
      { ...bon, id: "a5", resultat: null },
      "texte",
      null,
      { ...bon, id: "a6", structureMSP: null },
    ],
  };
  assert.deepEqual(importerArchive(archive), { importes: 2, ignores: 1, invalides: 6 });
  assert.equal(bilanImportable({ ...bon, resultat: { empreinteTotale: -1 } }), false);
  assert.throws(() => importerArchive({ bilans: "non" }));
  assert.deepEqual(importerArchive(archive), { importes: 0, ignores: 3, invalides: 6 });
  localStorage.clear();
});
