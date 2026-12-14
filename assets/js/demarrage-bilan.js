// Démarrage du bilan depuis l'accueil : remplit la liste des métiers à partir
// de la liste unique du socle (FAMILLES, shared/js/data/facteurs-emission.js),
// puis affiche la liste et son libellé. Le formulaire envoie vers
// cab/?metier=…&demarrer=1 ; Cab ouvre alors directement le questionnaire avec
// ce métier. Sans script, le bouton seul mène au questionnaire (cab/?demarrer=1).
import { FAMILLES } from "../../shared/js/data/facteurs-emission.js";

const liste = document.getElementById("choix-metier");
const libelle = document.querySelector('label[for="choix-metier"]');

if (liste && libelle) {
  for (const famille of FAMILLES) {
    const groupe = document.createElement("optgroup");
    groupe.label = famille.label;
    for (const metier of famille.metiers) {
      const option = document.createElement("option");
      option.value = metier;
      option.textContent = metier;
      groupe.append(option);
    }
    liste.append(groupe);
  }
  liste.hidden = false;
  libelle.hidden = false;
}
