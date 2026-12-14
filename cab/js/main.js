// © 2026 Lib&CO2 SASU — tous droits réservés. Reproduction, modification ou redistribution du code interdites sans accord écrit préalable.
/**
 * main.js
 * ----------------------------------------------------------------------
 * Point d'entrée de l'application. Détient l'état global (état courant du
 * formulaire, écran affiché, étape de l'assistant, sélection d'actions...)
 * et orchestre l'affichage en déléguant tout le rendu à ui.js. Aucun calcul
 * ni accès au stockage ne se fait directement ici.
 * ----------------------------------------------------------------------
 */
// En premier : rend possibles les styles calculés sous CSP stricte (voir ce fichier).
import "../../shared/js/styles-dynamiques.js";
import { FAMILLES } from "../../shared/js/data/facteurs-emission.js";
import { ZONES } from "../../shared/js/data/zonage-insee.js";
import { relierLibelles } from "../../shared/js/accessibilite.js";
import { calculerBilan, calculerActions, totalReductionPlan } from "./calcul.js";
import { lireBrouillon, sauvegarderBrouillon, supprimerBrouillon, enregistrerBilan, listerBilans } from "./stockage.js";
import * as ui from "./ui.js";
import { etatInitial, fusionnerAvecDefauts } from "./etat-initial.js";
import { installerSignalement } from "../../shared/js/signalement.js";

const ETAPES = ["profil", "deplacements", "local", "numerique", "materiel", "dechets", "alimentation", "services"];

// --- État global de l'application ---
const etat = {
  ecran: "intro", // intro | wizard | resultats | historique
  etapeIndex: 0,
  data: etatInitial(),
  typeGraphique: "pie",
  // Le "kgCO2e/acte" affiché en résultats exclut les prescriptions par
  // défaut (comparabilité entre praticiens prescripteurs et non-
  // prescripteurs) — l'utilisateur peut choisir de les inclure via une case
  // à cocher sur l'écran résultats.
  inclurePrescriptions: false,
  actionsSelectionnees: {}, // { [id]: { checked, pct, degres } }
  afficherPlusActions: false,
  typeCertificat: "idle",
  nomCabinet: "",
};

function familleActuelle() {
  return FAMILLES.find((f) => f.id === etat.data.profil.familleId) || FAMILLES[0];
}
function zoneActuelle() {
  return ZONES.find((z) => z.id === etat.data.profil.zoneId) || ZONES[0];
}

// Recalcule le bilan courant à partir de l'état de saisie.
function resultatsCourants() {
  return calculerBilan(etat.data, familleActuelle(), zoneActuelle());
}

const racine = document.getElementById("app");

// Bouton « Signaler un bug / suggestion » (e-mail pré-rempli).
const LIBELLES_ECRANS = { intro: "Accueil", resultats: "Résultats et plan d'action", historique: "Historique" };
installerSignalement({
  outil: "Lib&CO2 Cab",
  ecran: () =>
    etat.ecran === "wizard"
      ? `Questionnaire, étape ${etat.etapeIndex + 1} (${ETAPES[etat.etapeIndex]})`
      : LIBELLES_ECRANS[etat.ecran] || etat.ecran,
  saisies: () => etat.data,
  defauts: etatInitial,
  libelleSaisies: "Joindre mes saisies (utile pour reproduire un bug ; le nom du cabinet n'est pas joint)",
});

// --- Boucle de rendu : redessine l'écran courant. Préserve le focus (et la
// position du curseur) du champ actif pour ne pas gêner la saisie lorsqu'un
// badge en direct force un nouveau rendu. ---
function majLive() {
  ui.majBadgesEtTotal(resultatsCourants());
}

// Fabrique la paire de callbacks (rendu complet / mise à jour légère) pour
// une section donnée de l'état (ex. "profil", "deplacements"...). Remplace
// ce qui était ~18 callbacks quasi identiques recopiés à la main : chaque
// nouvelle section n'a plus qu'une ligne à ajouter au lieu de deux.
// getSection/setSection permettent de cibler une sous-clé imbriquée (ex.
// investissements.gros) quand la section n'est pas directement à la racine
// de etat.data.
function creerCallbacksChamp(getSection) {
  const appliquer = (f, v) => {
    getSection()[f] = v;
    sauvegarderBrouillon(etat.data);
  };
  return {
    complet: (f, v) => {
      appliquer(f, v);
      render();
    },
    live: (f, v) => {
      appliquer(f, v);
      majLive();
    },
  };
}

/**
 * Redessine l'écran courant (accueil, questionnaire, résultats ou historique)
 * en fournissant à ui.js les données et les fonctions de rappel, puis
 * restaure le focus et la position du curseur dans le champ en cours de
 * saisie. Les libellés sont reliés à leurs champs (accessibilité).
 */
export function render() {
  const actif = document.activeElement;
  const champActif = actif && actif.dataset ? actif.dataset.field : null;
  const selStart = actif && "selectionStart" in actif ? actif.selectionStart : null;

  if (etat.ecran === "intro") {
    ui.renderIntro(racine, { onStart: demarrer });
  } else if (etat.ecran === "wizard") {
    const profil = creerCallbacksChamp(() => etat.data.profil);
    const deplacements = creerCallbacksChamp(() => etat.data.deplacements);
    const local = creerCallbacksChamp(() => etat.data.local);
    const numerique = creerCallbacksChamp(() => etat.data.numerique);
    const materiel = creerCallbacksChamp(() => etat.data.materiel);
    const investissements = creerCallbacksChamp(() => etat.data.investissements);
    const grosMateriel = creerCallbacksChamp(() => etat.data.investissements.gros);
    const alimentation = creerCallbacksChamp(() => etat.data.alimentation);
    const dechets = creerCallbacksChamp(() => etat.data.dechets);
    const services = creerCallbacksChamp(() => etat.data.services);
    const pharmacien = creerCallbacksChamp(() => etat.data.pharmacien);
    const prescriptions = creerCallbacksChamp(() => etat.data.prescriptions);

    ui.renderWizard(racine, {
      data: etat.data,
      etapes: ETAPES,
      etapeIndex: etat.etapeIndex,
      famille: familleActuelle(),
      zone: zoneActuelle(),
      resultats: resultatsCourants(),
      onChangeProfil: profil.complet,
      onChangeProfilLive: profil.live,
      onChangeFamille: (fid) => {
        const f = FAMILLES.find((x) => x.id === fid);
        etat.data.profil.familleId = fid;
        etat.data.profil.metierId = f.metiers[0];
        etat.data.materiel = {};
        sauvegarderBrouillon(etat.data);
        render();
      },
      onChangeDeplacements: deplacements.complet,
      onChangeDeplacementsLive: deplacements.live,
      onChangeLocal: local.complet,
      onChangeLocalLive: local.live,
      onChangeNumerique: numerique.complet,
      onChangeNumeriqueLive: numerique.live,
      onChangeMateriel: materiel.complet,
      onChangeMaterielLive: materiel.live,
      onChangeInvestissements: investissements.complet,
      onChangeInvestissementsLive: investissements.live,
      onChangeGrosMateriel: grosMateriel.complet,
      onChangeGrosMaterielLive: grosMateriel.live,
      onChangeAlimentation: alimentation.complet,
      onChangeAlimentationLive: alimentation.live,
      onChangeDechets: dechets.complet,
      onChangeDechetsLive: dechets.live,
      onChangeServices: services.complet,
      onChangeServicesLive: services.live,
      onChangePharmacienLive: pharmacien.live,
      onChangePrescriptions: prescriptions.complet,
      onChangePrescriptionsLive: prescriptions.live,
      onPrev: () => {
        if (etat.etapeIndex > 0) {
          etat.etapeIndex--;
          sauvegarderBrouillon(etat.data);
          render();
        }
      },
      onNext: () => {
        if (etat.etapeIndex < ETAPES.length - 1) {
          etat.etapeIndex++;
          sauvegarderBrouillon(etat.data);
          render();
        } else {
          etat.ecran = "resultats";
          render();
        }
      },
    });
  } else if (etat.ecran === "resultats") {
    const resultats = resultatsCourants();
    ui.renderResultats(racine, {
      famille: familleActuelle(),
      data: etat.data,
      resultats,
      typeGraphique: etat.typeGraphique,
      inclurePrescriptions: etat.inclurePrescriptions,
      onToggleInclurePrescriptions: () => {
        etat.inclurePrescriptions = !etat.inclurePrescriptions;
        render();
      },
      actionsCalculees: calculerActions(resultats, etat.actionsSelectionnees),
      afficherPlusActions: etat.afficherPlusActions,
      totalReductionPlan: totalReductionPlan(calculerActions(resultats, etat.actionsSelectionnees), resultats),
      typeCertificat: etat.typeCertificat,
      nomCabinet: etat.nomCabinet,
      onChangeTypeGraphique: (t) => {
        etat.typeGraphique = t;
        render();
      },
      onToggleAction: (id, defaultPct) => {
        const cur = etat.actionsSelectionnees[id] || { checked: false, pct: defaultPct };
        etat.actionsSelectionnees[id] = { ...cur, checked: !cur.checked };
        render();
      },
      onSetActionPct: (id, pct) => {
        etat.actionsSelectionnees[id] = { ...(etat.actionsSelectionnees[id] || {}), checked: true, pct };
        render();
      },
      onSetActionDegres: (id, degres) => {
        etat.actionsSelectionnees[id] = { ...(etat.actionsSelectionnees[id] || {}), checked: true, degres };
        render();
      },
      onToggleAfficherPlus: () => {
        etat.afficherPlusActions = !etat.afficherPlusActions;
        render();
      },
      onChangeNomCabinet: (v) => {
        etat.nomCabinet = v;
      },
      onExporterCertificat: async () => {
        etat.typeCertificat = "loading";
        render();
        try {
          const { exporterCertificat } = await import("./certificat.js");
          // Le certificat doit refléter le même "kgCO2e/acte" que celui
          // affiché à l'écran (hors prescriptions par défaut, ou avec si
          // l'utilisateur a coché la case) — on ne réexpose que ce champ
          // recalculé, le reste du résultat (empreinte totale, etc.) suit
          // sa propre logique déjà existante côté certificat.
          const aDesPrescriptions = etat.data.prescriptions.active && resultats.parPoste.prescriptions > 0;
          const parActePourCertificat =
            !aDesPrescriptions || etat.inclurePrescriptions
              ? resultats.parActe
              : etat.data.profil.nbActesAn > 0
                ? resultats.totalKgHorsPrescriptions / etat.data.profil.nbActesAn
                : 0;
          await exporterCertificat(document.getElementById("canvas-certificat"), {
            famille: familleActuelle(),
            profil: etat.data.profil,
            results: { ...resultats, parActe: parActePourCertificat },
            nomCabinet: etat.nomCabinet,
          });
          etat.typeCertificat = "ok";
        } catch (e) {
          console.error(e);
          etat.typeCertificat = "erreur";
        }
        render();
      },
      onEnregistrerBilan: () => {
        enregistrerBilan({ data: etat.data, resultats, nomCabinet: etat.nomCabinet });
        etat.ecran = "historique";
        render();
      },
      onVoirHistorique: () => {
        etat.ecran = "historique";
        render();
      },
      onBack: () => {
        etat.ecran = "wizard";
        etat.etapeIndex = 0;
        render();
      },
      onRestart: reinitialiser,
    });
  } else if (etat.ecran === "historique") {
    ui.renderHistorique(racine, {
      bilans: listerBilans(),
      onSupprimer: (id) => {
        import("./stockage.js").then((m) => {
          m.supprimerBilan(id);
          render();
        });
      },
      onBack: () => {
        etat.ecran = "resultats";
        render();
      },
      onNouveauBilan: reinitialiser,
    });
  }

  relierLibelles(racine);

  if (champActif) {
    const nouvelElement = document.querySelector(`[data-field="${champActif}"]`);
    if (nouvelElement) {
      nouvelElement.focus();
      if (selStart !== null && "setSelectionRange" in nouvelElement) {
        try {
          nouvelElement.setSelectionRange(selStart, selStart);
        } catch (e) {
          /* type d'input sans sélection, ignorer */
        }
      }
    }
  }
}

function demarrer() {
  etat.ecran = "wizard";
  etat.etapeIndex = 0;
  sauvegarderBrouillon(etat.data);
  render();
}

function reinitialiser() {
  etat.ecran = "intro";
  etat.etapeIndex = 0;
  etat.data = etatInitial();
  etat.actionsSelectionnees = {};
  etat.afficherPlusActions = false;
  etat.typeCertificat = "idle";
  etat.nomCabinet = "";
  supprimerBrouillon();
  render();
}

// --- Entrée directe depuis l'accueil : cab/?demarrer=1, éventuellement avec
// &metier=<libellé exact d'un métier de FAMILLES>. Ouvre le questionnaire à
// l'étape 1 sans passer par l'écran de présentation. Un métier inconnu est
// ignoré (valeurs par défaut). L'adresse est ensuite ramenée à cab/ pour
// qu'un rechargement ne relance pas un nouveau bilan. ---
function lireEntreeDirecte() {
  const params = new URLSearchParams(window.location.search);
  if (!params.has("demarrer") && !params.has("metier")) return null;
  const metier = params.get("metier") || "";
  const famille = FAMILLES.find((f) => f.metiers.includes(metier));
  history.replaceState(null, "", window.location.pathname);
  return { famille, metier };
}

function demarrerAvecMetier(entree) {
  if (entree.famille) {
    etat.data.profil.familleId = entree.famille.id;
    etat.data.profil.metierId = entree.metier;
  }
  demarrer();
}

// --- Démarrage : propose de reprendre un brouillon de saisie s'il en existe un ---
function initialiser() {
  const entree = lireEntreeDirecte();
  const brouillon = lireBrouillon();
  if (brouillon && brouillon.data) {
    ui.renderPropositionBrouillon(racine, {
      date: brouillon.sauvegardeLe,
      onReprendre: () => {
        etat.data = fusionnerAvecDefauts(brouillon.data);
        etat.ecran = "wizard";
        etat.etapeIndex = 0;
        render();
      },
      onIgnorer: () => {
        supprimerBrouillon();
        if (entree) demarrerAvecMetier(entree);
        else render();
      },
    });
  } else if (entree) {
    demarrerAvecMetier(entree);
  } else {
    render();
  }
}

initialiser();
