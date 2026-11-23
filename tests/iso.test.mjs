// La carte du sans-voiture : empreintes de calculs complets sur réseaux
// synthétiques (faux services IGN), vitesses selon la pente, rayons des
// grandes villes. Référence : tests/references/iso-*.json.
// Jeu rapide par défaut (environ 30 s) ; ISO_COMPLET=1 ajoute les grands
// rayons et le calcul complet avec relance (plusieurs minutes).
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { verifierReference, aleatoire } from "./outils/references.mjs";
import { toblerWalkingSpeed, parkinRotheramCyclingSpeed } from "../iso/js/speed-models.js";
import { RAYONS_COMMUNES, rayonCommune } from "../iso/js/rayons-communes.js";

const SCRIPT = fileURLToPath(new URL("./iso/empreinte.mjs", import.meta.url));
const empreinte = (...args) => execFileSync(process.execPath, [SCRIPT, ...args.map(String)], { encoding: "utf8", maxBuffer: 1 << 24 }).trim();

const RAPIDES = [
  [1, "depart", 1, 3000, "pointe"],
  [1, "depart", 1, 3000, "journee"],
  [2, "aller-retour", 1, 3000, "pointe"],
  [3, "arrivee", 0, 2500, "journee"],
  [4, "aller-retour", 0, 3000, "pointe"],
  [5, "depart", 1, 2000, "journee"],
  [6, "arrivee", 1, 3000, "pointe"],
  // Plusieurs calculs de suite au même point : le réseau gardé en mémoire
  // doit donner les mêmes résultats qu'un calcul neuf (comparer au cas seul).
  [5, "depart,aller-retour,arrivee,depart", 1, 2000, "journee"],
];
const COMPLETS = [
  [7, "aller-retour", 1, 12000, "pointe"],
  [7, "aller-retour", 1, "carte", "pointe"],
  [8, "depart", 1, "carte", "journee"],
];

test("Carte : empreintes sur réseaux synthétiques (jeu rapide)", () => {
  const sortie = {};
  for (const cas of RAPIDES) sortie[cas.join(" ")] = empreinte(...cas);
  verifierReference("iso-empreintes", sortie);
});

test("Carte : empreintes sur réseaux synthétiques (jeu complet)", { skip: process.env.ISO_COMPLET !== "1" && "ISO_COMPLET=1 pour le lancer" }, () => {
  const sortie = {};
  for (const cas of COMPLETS) sortie[cas.join(" ")] = empreinte(...cas);
  verifierReference("iso-empreintes-complet", sortie);
});

test("Carte : panneau « temps jusqu'à ce point »", () => {
  const script = fileURLToPath(new URL("./iso/inspection.mjs", import.meta.url));
  verifierReference("iso-inspection", JSON.parse(execFileSync(process.execPath, [script], { encoding: "utf8" })));
});

test("Carte : vitesses selon la pente", () => {
  const rnd = aleatoire(7);
  const pentes = [-0.5, -0.2, -0.1, -0.05, -0.0001, 0, 0.0001, 0.05, 0.1, 0.2, 0.5];
  for (let i = 0; i < 2000; i++) pentes.push((rnd() - 0.5) * 0.6);
  verifierReference("iso-vitesses", pentes.map((g) => [g, toblerWalkingSpeed(g), parkinRotheramCyclingSpeed(g, false), parkinRotheramCyclingSpeed(g, true)]));
});

test("Carte : rayons fixés d'avance des grandes villes", () => {
  const sortie = {};
  for (const code of Object.keys(RAYONS_COMMUNES))
    for (const sens of ["aller-retour", "depart", "arrivee"])
      for (const moment of ["pointe", "journee"]) sortie[`${code} ${sens} ${moment}`] = rayonCommune(code, sens, moment);
  sortie["inconnue"] = rayonCommune("99999", "depart");
  verifierReference("iso-rayons", sortie);
});
