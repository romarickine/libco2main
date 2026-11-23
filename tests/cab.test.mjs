// Lib&CO2 Cab : bilan, actions et total du plan sur 120 saisies tirées au
// hasard (graine fixe) et sur la saisie par défaut de chaque famille.
// Les résultats doivent rester identiques à tests/references/cab.json, sauf
// changement voulu (npm run references, puis relire le diff).
import { test } from "node:test";
import { FAMILLES, FE_TRANSPORT, FE_ENERGIE, ACTIONS } from "../shared/js/data/facteurs-emission.js";
import { ZONES } from "../shared/js/data/zonage-insee.js";
import { etatInitial, fusionnerAvecDefauts } from "../cab/js/etat-initial.js";
import { calculerBilan, calculerActions, totalReductionPlan } from "../cab/js/calcul.js";
import { verifierReference, aleatoire, choisir } from "./outils/references.mjs";

const MODES_TERRESTRES = Object.keys(FE_TRANSPORT).filter((m) => !m.startsWith("avion"));
const MODES_CONGRES = ["voiture_thermique", "voiture_electrique", "train_tgv", "avion_court", "avion_moyen", "avion_long"]; // options de l'écran

function saisieAuHasard(rnd) {
  const d = etatInitial();
  const famille = choisir(rnd, FAMILLES);
  const n = (max, pas = 1) => Math.round((rnd() * max) / pas) * pas;
  d.profil = {
    ...d.profil,
    familleId: famille.id,
    metierId: choisir(rnd, famille.metiers),
    mode: choisir(rnd, ["seul", "associes", "employeur"]),
    nbPraticiens: 1 + n(5),
    nbSalaries: n(4, 0.5),
    zoneId: choisir(rnd, ZONES).id,
    nbActesAn: n(8000, 10),
    partCabinet: n(100),
    recoitPublic: rnd() < 0.85,
  };
  d.deplacements = {
    modeDomTrav: choisir(rnd, MODES_TERRESTRES),
    kmAllerJour: n(40, 0.5),
    joursSemaine: choisir(rnd, [3, 4, 4.5, 5, 6]),
    semainesAn: 30 + n(22),
    kmVisitesAn: n(20000, 10),
    modeVisites: choisir(rnd, MODES_TERRESTRES),
    nbCongresAn: n(6),
    modeCongres: choisir(rnd, MODES_CONGRES),
    kmCongresAR: n(3000, 10),
  };
  d.local = {
    ...d.local,
    aLocal: rnd() < 0.9,
    surface: 10 + n(300),
    energieChauffage: choisir(rnd, Object.keys(FE_ENERGIE).filter((e) => e !== "electricite").concat("electricite")),
    consoElecConnue: rnd() < 0.3,
    consoElecKwh: n(20000, 10),
    consoChauffageConnue: rnd() < 0.3,
    consoChauffageKwh: n(30000, 10),
    localDeporte: rnd() < 0.15,
    surfaceDeportee: n(40),
    anneeConstruction: rnd() < 0.5 ? 0 : 1960 + n(66),
    anneeRenovation: rnd() < 0.6 ? 0 : 1990 + n(36),
    coutRenovation: n(1200, 10),
  };
  d.numerique = { nbOrdisFixes: n(4), nbOrdisPortables: n(4), nbEcransSuppl: n(5), usage: choisir(rnd, ["faible", "moyen", "fort"]) };
  d.materiel = Object.fromEntries(famille.consommables.map((c) => [c.id, n(5000, 10)]));
  d.investissements = {
    actif: rnd() < 0.5,
    mobilier: n(15000, 10),
    gros: Object.fromEntries((famille.grosMateriel || []).map((g) => [g.id, n(40000, 100)])),
  };
  d.dechets = Object.fromEntries(Object.keys(d.dechets).map((k) => [k, rnd() < 0.5 ? 0 : n(20, 0.5)]));
  d.alimentation = { repasParSemaine: n(6), partVegetarienne: n(100, 10) };
  d.services = { servicesAn: n(20000, 10), sousTraitanceAn: n(10000, 10), nbColisAn: n(300) };
  d.pharmacien = { caMedicaments: n(2000000, 100), caParapharmacie: n(300000, 100) };
  d.prescriptions = { active: rnd() < 0.3, depenseMedicaments: n(500000, 100), depenseActes: n(200000, 100) };
  return d;
}

function evaluer(d) {
  const famille = FAMILLES.find((f) => f.id === d.profil.familleId);
  const zone = ZONES.find((z) => z.id === d.profil.zoneId);
  const res = calculerBilan(d, famille, zone);
  const toutes = Object.fromEntries(ACTIONS.map((a) => [a.id, { checked: true, pct: a.defaultPct, degres: a.defaultDegres }]));
  const aucune = {};
  const actions = calculerActions(res, toutes);
  return {
    res,
    actionsDefaut: calculerActions(res, aucune).map((a) => [a.id, a.potentielKg, a.potentielMaxKg]),
    actionsToutes: actions.map((a) => [a.id, a.potentielKg]),
    totalPlan: totalReductionPlan(actions, res),
  };
}

test("Cab : saisies par défaut, par famille et par mode", () => {
  const sortie = {};
  for (const f of FAMILLES)
    for (const mode of ["seul", "associes", "employeur"]) {
      const d = etatInitial();
      d.profil.familleId = f.id;
      d.profil.metierId = f.metiers[0];
      d.profil.mode = mode;
      sortie[f.id + "|" + mode] = evaluer(d);
    }
  verifierReference("cab-defauts", sortie);
});

test("Cab : 120 saisies tirées au hasard", () => {
  const rnd = aleatoire(20261122);
  const sortie = [];
  for (let i = 0; i < 120; i++) {
    const d = saisieAuHasard(rnd);
    sortie.push({ saisie: d, ...evaluer(d) });
  }
  verifierReference("cab-hasard", sortie);
});

test("Cab : un brouillon ancien est complété par les valeurs par défaut", () => {
  const ancien = { profil: { familleId: "juridique", zoneId: "grand_pole" }, local: { surface: 80 } };
  verifierReference("cab-fusion", evaluer(fusionnerAvecDefauts(ancien)));
});
