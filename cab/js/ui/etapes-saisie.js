// © 2026 Lib&CO2 SASU — tous droits réservés. Reproduction, modification ou redistribution du code interdites sans accord écrit préalable.
/**
 * ui/etapes-saisie.js — les étapes du questionnaire
 * ---------------------------------------------------------------------------
 * Profil, déplacements, local, numérique ici ; matériel, déchets,
 * alimentation et services dans etapes-achats.js, réexportés ici. Chaque
 * fonction remplit la zone de l'étape et branche ses champs.
 * majBadgesEtTotal met à jour les estimations affichées en direct sans
 * redessiner l'étape (pour ne pas interrompre la saisie).
 *
 * Utilisé par : ui.js (renderWizard), main.js via ui.js (majBadgesEtTotal).
 */
import { FAMILLES, FE_ENERGIE, FE_TRANSPORT } from "../../../shared/js/data/facteurs-emission.js";
import {
  attacherCases,
  attacherChampsNombre,
  attacherSelects,
  badgeLive,
  champNombreHtml,
  fmt,
  formatTotal,
  bornesParPersonne,
} from "./commun.js";
import { ZONES, chargerCommunes, kmModalTotal } from "../../../shared/js/data/zonage-insee.js";
import { PLAFONDS, maxPour, raisonPersonnes } from "../../../shared/js/bornes-saisie.js";
import { echapperHtml } from "../../../shared/js/echappement.js";
import { activerListeSuggestions, majListeSuggestions } from "../../../shared/js/accessibilite.js";
export { renderStepMateriel, renderStepDechets, renderStepAlimentation, renderStepServices } from "./etapes-achats.js";

// Met à jour, sans redessiner tout le formulaire, les badges en direct et le
// total affiché dans l'en-tête — appelé à chaque frappe dans un champ
// numérique pour rester réactif sans casser la saisie clavier en cours.
export function majBadgesEtTotal(resultats) {
  const det = resultats.detail;
  const simples = {
    domTrav: det.domTrav,
    visites: det.visites,
    congres: det.congres,
    localElec: det.localElec,
    localChauffage: det.localChauffage,
    localDeporte: det.localDeporte,
    immoBatiment: det.immoBatiment,
    patientele: det.patientele,
    numOrdisFixes: det.numOrdisFixes,
    numOrdisPortables: det.numOrdisPortables,
    numEcrans: det.numEcrans,
    numUsage: det.numUsage,
    mobilier: det.mobilier,
    alimentation: det.alimentation,
    servicesCompta: det.servicesCompta,
    servicesSousTraitance: det.servicesSousTraitance,
    fret: det.fret,
    medicamentsVendus: det.medicamentsVendus,
    parapharmacie: det.parapharmacie,
    prescriptionsMedicaments: det.prescriptionsMedicaments,
    prescriptionsActes: det.prescriptionsActes,
  };
  Object.entries(simples).forEach(([k, v]) => {
    const elmt = document.querySelector(`[data-badge="${k}"]`);
    if (elmt) elmt.textContent = `≈ ${fmt(v)} kgCO2e/an`;
  });
  Object.entries(det.materiel || {}).forEach(([id, v]) => {
    const elmt = document.querySelector(`[data-badge="materiel_${id}"]`);
    if (elmt) elmt.textContent = `≈ ${fmt(v)} kgCO2e/an`;
  });
  Object.entries(det.grosMateriel || {}).forEach(([id, v]) => {
    const elmt = document.querySelector(`[data-badge="gros_${id}"]`);
    if (elmt) elmt.textContent = `≈ ${fmt(v)} kgCO2e/an`;
  });
  const totalEl = document.querySelector(".total-valeur");
  if (totalEl) totalEl.textContent = formatTotal(resultats.totalT);
  Object.entries(det.dechets || {}).forEach(([cle, v]) => {
    const elmt = document.querySelector(`[data-badge="${cle}"]`);
    if (elmt) elmt.textContent = `≈ ${fmt(v)} kgCO2e/an`;
  });
}

// --- Étape 1 : Profil --------------------------------------------------------

export function renderStepProfil(el, { data, famille, ctx }) {
  const p = data.profil;
  el.innerHTML = `
    <div class="groupe-champs-titre">Votre activité</div>
    <div class="champ">
      <label class="libelle">Famille de métier</label>
      <div class="grille-familles">
        ${FAMILLES.map(
          (f) => `
          <div class="carte-famille ${f.id === p.familleId ? "selectionne" : ""}" data-famille="${f.id}">
            <div class="titre">${f.label}</div>
          </div>`,
        ).join("")}
      </div>
    </div>
    <div class="champ">
      <label class="libelle">Votre métier précis</label>
      <select class="champ-select" data-champ-select="metierId">
        ${famille.metiers.map((m) => `<option value="${m}" ${m === p.metierId ? "selected" : ""}>${m}</option>`).join("")}
      </select>
    </div>
    <hr class="separateur" />
    <div class="groupe-champs-titre">Votre structure</div>
    <div class="champ">
      <label class="libelle">Mode de pratique</label>
      <select class="champ-select" data-champ-select="mode">
        <option value="seul" ${p.mode === "seul" ? "selected" : ""}>Seul(e), sans salarié</option>
        <option value="associes" ${p.mode === "associes" ? "selected" : ""}>En association / ${famille.lieuLabel} de groupe</option>
        <option value="employeur" ${p.mode === "employeur" ? "selected" : ""}>Avec salarié(s)</option>
      </select>
    </div>
    ${
      p.mode !== "seul"
        ? `
      <div class="ligne-champs">
        <div class="champ"><label class="libelle">Praticiens (ETP) dans la structure</label>${champNombreHtml("nbPraticiens", p.nbPraticiens, { min: 1, max: PLAFONDS.personnes })}</div>
        ${p.mode === "employeur" ? `<div class="champ"><label class="libelle">Salariés (ETP)</label>${champNombreHtml("nbSalaries", p.nbSalaries, { min: 0, max: PLAFONDS.personnes })}</div>` : ""}
      </div>`
        : `<div class="texte-discret" data-style="margin-top:-12px; margin-bottom:22px; display:flex; gap:5px;">Vous exercez seul(e) : la structure compte 1 praticien (vous-même).</div>`
    }

    <hr class="separateur" />
    <div class="groupe-champs-titre">Votre zone géographique</div>
    <div class="champ" id="zone-finder">
      <label class="libelle">Ville de votre activité</label>
      <div class="aide" data-style="margin-bottom:8px;">Utilisée pour estimer les déplacements de votre patientèle/clientèle, à partir du zonage INSEE en aires urbaines 2010 (le même que celui utilisé par l'Enquête Mobilité des Personnes 2019) — recherche 100% locale, sans connexion requise.</div>
      <div class="zone-suggestions">
        <input type="text" id="input-ville" placeholder="Tapez le nom de votre ville (ex : Saint-Étienne)" value="${echapperHtml(p.villeLabel)}" autocomplete="off" />
        <div class="liste-suggestions" id="liste-suggestions-ville" data-style="display:none;"></div>
      </div>
      <div id="ville-confirmee"></div>
      <div class="texte-discret" data-style="margin-top:10px; margin-bottom:6px;">Vous pouvez ajuster manuellement si nécessaire :</div>
      <select class="champ-select" data-champ-select="zoneId" aria-label="Zone géographique (ajustement manuel)">
        ${ZONES.map((z) => `<option value="${z.id}" ${z.id === p.zoneId ? "selected" : ""}>${z.label}</option>`).join("")}
      </select>
    </div>

    <hr class="separateur" />
    <div class="groupe-champs-titre">Votre volume d'activité</div>
    <div class="ligne-champs">
    <div class="champ">
      <label class="libelle">Nombre total de ${famille.acteLabel} réalisé(e)s par an, pour l'ensemble de ${famille.lieuArticleLe}</label>
      <div class="aide">Ce bilan d'émissions porte sur l'ensemble de ${famille.lieuArticleLe}, pas seulement sur votre propre activité : additionnez les ${famille.acteLabel} de tous les praticiens de la structure.</div>
      ${champNombreHtml("nbActesAn", p.nbActesAn, { min: 1, max: maxPour(PLAFONDS.actesParPraticien, p.nbPraticiens || 1), raison: raisonPersonnes(p.nbPraticiens || 1).replace("personne", "praticien") })}
    </div>

    <div class="champ">
      <label class="libelle">Part des ${famille.acteLabel} réalisé(e)s dans ${p.mode === "seul" ? "votre" : "le"} ${famille.lieuLabel} : <span id="valeur-partCabinet">${p.partCabinet}</span>%</label>
      <div class="aide">Le reste est supposé réalisé au domicile du/de la ${famille.publicSingulier} ou à distance (visio).</div>
      <input type="range" min="0" max="100" value="${p.partCabinet}" data-champ-range="partCabinet" id="range-partCabinet" />
    </div>
    </div>

    <div class="champ">
      <label class="libelle">Recevez-vous de la ${famille.publicLabel} dans un lieu fixe ?</label>
      <div class="groupe-boutons">
        <button class="bouton-choix ${p.recoitPublic ? "selectionne" : ""}" data-recoit="true">Oui</button>
        <button class="bouton-choix ${!p.recoitPublic ? "selectionne" : ""}" data-recoit="false">Non</button>
      </div>
    </div>
  `;

  el.querySelectorAll("[data-famille]").forEach((c) =>
    c.addEventListener("click", () => ctx.onChangeFamille(c.dataset.famille)),
  );
  attacherSelects(el, ctx.onChangeProfil);
  attacherChampsNombre(el, ctx.onChangeProfilLive);
  // Le maximum d'actes suit le nombre de praticiens saisi sur le même écran.
  const champPraticiens = el.querySelector('[data-champ-nombre="nbPraticiens"]');
  const champActes = el.querySelector('[data-champ-nombre="nbActesAn"]');
  if (champPraticiens && champActes) {
    champPraticiens.addEventListener("input", () => {
      const n = Math.max(1, Math.min(PLAFONDS.personnes, Number(champPraticiens.value) || 1));
      champActes.max = maxPour(PLAFONDS.actesParPraticien, n);
      champActes.dataset.raisonMax = raisonPersonnes(n).replace("personne", "praticien");
    });
  }
  el.querySelector("#range-partCabinet").addEventListener("input", (e) => {
    document.getElementById("valeur-partCabinet").textContent = e.target.value;
    ctx.onChangeProfilLive("partCabinet", Number(e.target.value));
  });
  el.querySelectorAll("[data-recoit]").forEach((b) =>
    b.addEventListener("click", () => ctx.onChangeProfil("recoitPublic", b.dataset.recoit === "true")),
  );

  // Autocomplétion ville
  const inputVille = el.querySelector("#input-ville");
  const listeSugg = el.querySelector("#liste-suggestions-ville");
  const zoneActuelleObj = ZONES.find((z) => z.id === p.zoneId);
  if (p.villeLabel && zoneActuelleObj) {
    el.querySelector("#ville-confirmee").innerHTML =
      `<div data-style="font-size:12.5px; color:var(--couleur-primaire); background:var(--couleur-primaire-fond); border-radius:4px; padding:8px 12px; margin-top:10px;"><strong>${echapperHtml(p.villeLabel)}</strong> → zone associée : <strong>${echapperHtml(zoneActuelleObj.label)}</strong></div>`;
  }
  // La liste des communes se charge dès l'affichage de l'étape, pour que les
  // suggestions soient immédiates à la première frappe.
  chargerCommunes();
  let suggestions = [];
  const choisirVille = (option) => {
    const c = suggestions.find((x) => x.code === option.dataset.code);
    ctx.onChangeProfil("villeLabel", c.nom);
    ctx.onChangeProfil("zoneId", c.zoneId);
  };
  activerListeSuggestions(inputVille, listeSugg, choisirVille);
  inputVille.addEventListener("input", async () => {
    const saisie = inputVille.value;
    const { chercherCommunes } = await chargerCommunes();
    if (inputVille.value !== saisie) return; // une frappe plus récente a pris le relais
    suggestions = chercherCommunes(saisie, 10);
    if (suggestions.length === 0) {
      listeSugg.style.display = "none";
      majListeSuggestions(inputVille, listeSugg, false);
      return;
    }
    listeSugg.innerHTML = suggestions
      .map(
        (c) =>
          `<div class="suggestion" role="option" data-code="${echapperHtml(c.code)}"><span>${echapperHtml(c.nom)}</span><span class="texte-discret">(${echapperHtml(c.dep)})</span></div>`,
      )
      .join("");
    listeSugg.style.display = "block";
    majListeSuggestions(inputVille, listeSugg, true);
    listeSugg.querySelectorAll("[data-code]").forEach((s) => {
      s.addEventListener("mousedown", () => choisirVille(s));
    });
  });
  inputVille.addEventListener("blur", () =>
    setTimeout(() => {
      listeSugg.style.display = "none";
      majListeSuggestions(inputVille, listeSugg, false);
    }, 150),
  );
}

// --- Étape 2 : Déplacements professionnels ----------------------------------
export function renderStepDeplacements(el, { data, resultats, ctx }) {
  const d = data.deplacements;
  const det = resultats.detail;
  const nbEquipe = (data.profil.nbPraticiens || 1) + (data.profil.nbSalaries || 0);
  const optionsMode = (excludeAvion) =>
    Object.entries(FE_TRANSPORT)
      .filter(([k]) => !excludeAvion || !k.startsWith("avion"))
      .map(([k, v]) => `<option value="${k}">${v.label}</option>`)
      .join("");

  el.innerHTML = `
    <p class="texte-discret" data-style="margin-top:-8px; margin-bottom:14px;">Trajets domicile-travail, visites professionnelles (domicile client/patient, EHPAD, chantiers…) et déplacements pour congrès ou représentations.</p>
    ${
      nbEquipe > 1
        ? `
      <div class="encadre-info" data-style="margin-bottom:20px;">
        <strong>Vous avez indiqué ${nbEquipe} personnes dans la structure (praticiens + salariés).</strong>
        <div data-style="font-size:12.5px; color:var(--lc-vert-info); margin-top:4px; line-height:1.5;">Ce poste doit couvrir <strong>l'ensemble de l'équipe</strong>, pas seulement vos propres trajets : additionnez (ou estimez en moyenne × ${nbEquipe}) les distances domicile-travail, les visites et les déplacements pour congrès de tous les praticiens et salariés de la structure.</div>
      </div>
    `
        : `<p class="texte-discret" data-style="margin-top:-10px; margin-bottom:20px;">Si la structure compte plusieurs praticiens ou salariés, ces champs doivent couvrir l'ensemble de l'équipe, pas seulement vos propres trajets.</p>`
    }
    <div class="ligne-champs">
      <div class="champ"><label class="libelle">Mode de transport principal domicile-travail</label><select class="champ-select" data-champ-select="modeDomTrav">${optionsMode(true)}</select></div>
      <div class="champ"><label class="libelle">Distance aller (km)</label>${champNombreHtml("kmAllerJour", d.kmAllerJour, bornesParPersonne(data, PLAFONDS.kmDomicileTravailParPersonne))}</div>
      <div class="champ"><label class="libelle">Jours travaillés / semaine</label>${champNombreHtml("joursSemaine", d.joursSemaine, { step: 0.5, max: 7 })}</div>
      <div class="champ"><label class="libelle">Semaines travaillées / an${badgeLive(det.domTrav, "domTrav")}</label>${champNombreHtml("semainesAn", d.semainesAn, { max: 52 })}</div>
    </div>
    <hr class="separateur" />
    <div class="ligne-champs">
      <div class="champ"><label class="libelle">Km parcourus par an en visites professionnelles</label><div class="aide">Domicile de patients/clients, EHPAD, chantiers, rendez-vous extérieurs — pour l'ensemble de la structure.</div>${champNombreHtml("kmVisitesAn", d.kmVisitesAn, bornesParPersonne(data, PLAFONDS.kmTourneesParPersonne))}</div>
      <div class="champ"><label class="libelle">Mode de transport principal pour ces visites${badgeLive(det.visites, "visites")}</label><select class="champ-select" data-champ-select="modeVisites">${optionsMode(true)}</select></div>
    </div>
    <hr class="separateur" />
    <div class="ligne-champs">
      <div class="champ"><label class="libelle">Congrès / formations / représentations par an</label>${champNombreHtml("nbCongresAn", d.nbCongresAn, bornesParPersonne(data, PLAFONDS.congresParPersonne))}</div>
      <div class="champ"><label class="libelle">Mode de transport principal</label>
        <select class="champ-select" data-champ-select="modeCongres">
          <option value="voiture_thermique">Voiture thermique</option>
          <option value="voiture_electrique">Voiture électrique</option>
          <option value="train_tgv">Train / TGV</option>
          <option value="avion_court">Avion court-courrier</option>
          <option value="avion_moyen">Avion moyen-courrier</option>
          <option value="avion_long">Avion long-courrier</option>
        </select>
      </div>
      <div class="champ"><label class="libelle">Distance aller-retour moyenne (km)${badgeLive(det.congres, "congres")}</label>${champNombreHtml("kmCongresAR", d.kmCongresAR, { max: PLAFONDS.kmAllerRetourLointain, raison: "(tour de la Terre)" })}</div>
    </div>
  `;
  attacherSelects(el, ctx.onChangeDeplacements);
  attacherChampsNombre(el, ctx.onChangeDeplacementsLive);
  el.querySelector('[data-champ-select="modeDomTrav"]').value = d.modeDomTrav;
  el.querySelector('[data-champ-select="modeVisites"]').value = d.modeVisites;
  el.querySelector('[data-champ-select="modeCongres"]').value = d.modeCongres;
}

// --- Étape 3 : Local ----------------------------------------------------------
export function renderStepLocal(el, { data, famille, zone, resultats, ctx }) {
  const l = data.local;
  const p = data.profil;
  const det = resultats.detail;
  const anneeEnCours = new Date().getFullYear();
  el.innerHTML = `
    <div class="champ">
      <label class="libelle">Exercez-vous dans un ${famille.lieuLabel} professionnel (local dédié) ?</label>
      <div class="groupe-boutons">
        <button class="bouton-choix ${l.aLocal ? "selectionne" : ""}" data-alocal="true">Oui</button>
        <button class="bouton-choix ${!l.aLocal ? "selectionne" : ""}" data-alocal="false">Non (uniquement à domicile / itinérant)</button>
      </div>
    </div>
    ${
      l.aLocal
        ? `
      <div class="ligne-champs">
        <div class="champ"><label class="libelle">Surface du ${famille.lieuLabel} (m²)</label>${champNombreHtml("surface", l.surface, bornesParPersonne(data, PLAFONDS.surfaceParPersonne))}</div>
        <div class="champ"><label class="libelle">Énergie principale de chauffage</label>
          <select class="champ-select" data-champ-select="energieChauffage">
            ${Object.entries(FE_ENERGIE)
              .map(([k, v]) => `<option value="${k}" ${k === l.energieChauffage ? "selected" : ""}>${v.label}</option>`)
              .join("")}
          </select>
        </div>
      </div>
      <p class="texte-discret" data-style="margin-top:-8px; margin-bottom:16px;">Par défaut, la consommation est estimée à partir de ratios ADEME adaptés à votre activité (déclarations OPERAT 2024 du dispositif Éco Énergie Tertiaire). Vous pouvez saisir vos consommations réelles si vous les connaissez.</p>
      <div data-style="display:flex; gap:14px; margin-bottom:8px;">${badgeLive(det.localElec, "localElec")}${badgeLive(det.localChauffage, "localChauffage")}</div>

      <div class="champ"><label class="libelle"><input type="checkbox" data-champ-case="consoElecConnue" ${l.consoElecConnue ? "checked" : ""} data-style="margin-right:8px;" />Je connais ma consommation réelle d'électricité (factures)</label>
        ${l.consoElecConnue ? champNombreHtml("consoElecKwh", l.consoElecKwh, { suffix: "kWh/an", ...bornesParPersonne(data, PLAFONDS.kWhParM2 * PLAFONDS.surfaceParPersonne) }) : ""}
      </div>
      <div class="champ"><label class="libelle"><input type="checkbox" data-champ-case="consoChauffageConnue" ${l.consoChauffageConnue ? "checked" : ""} data-style="margin-right:8px;" />Je connais ma consommation réelle de chauffage (factures)</label>
        ${l.consoChauffageConnue ? champNombreHtml("consoChauffageKwh", l.consoChauffageKwh, { suffix: "kWh/an", ...bornesParPersonne(data, PLAFONDS.kWhParM2 * PLAFONDS.surfaceParPersonne) }) : ""}
      </div>
      <hr class="separateur" />
      <div class="groupe-champs-titre">Bâtiment (carbone de construction)${badgeLive(det.immoBatiment, "immoBatiment")}</div>
      <div class="ligne-champs">
        <div class="champ"><label class="libelle">Année de construction du bâtiment</label>${champNombreHtml("anneeConstruction", l.anneeConstruction, { max: anneeEnCours, libelle: "Année de construction du bâtiment" })}</div>
        <div class="champ"><label class="libelle">Année de la dernière rénovation lourde (facultatif)</label>${champNombreHtml("anneeRenovation", l.anneeRenovation, { max: anneeEnCours, libelle: "Année de la dernière rénovation lourde" })}</div>
        <div class="champ"><label class="libelle">Coût de cette rénovation (€, facultatif)</label>${champNombreHtml("coutRenovation", l.coutRenovation, { suffix: "€", max: maxPour(PLAFONDS.coutTravauxParM2, l.surface || 1), raison: "pour " + (l.surface || 0) + " m²", libelle: "Coût de la rénovation lourde" })}</div>
      </div>
      <p class="texte-discret" data-style="margin-top:-8px; margin-bottom:16px;">Locataire ou propriétaire, la construction du bâtiment que vous occupez est comptée : son empreinte est répartie sur 30 ans à partir de la construction ou de la dernière rénovation lourde (au moins 275 € de travaux par m²). Au-delà de 30 ans, ou si l'année n'est pas renseignée, rien n'est compté. Elle apparaît dans le poste « Immobilisations ».</p>
      <hr class="separateur" />
      <div class="champ"><label class="libelle"><input type="checkbox" data-champ-case="localDeporte" ${l.localDeporte ? "checked" : ""} data-style="margin-right:8px;" />Utilisez-vous un local déporté (ex : EHPAD, antenne secondaire) ?${badgeLive(det.localDeporte, "localDeporte")}</label>
        ${l.localDeporte ? champNombreHtml("surfaceDeportee", l.surfaceDeportee, { suffix: "m² approx.", ...bornesParPersonne(data, PLAFONDS.surfaceParPersonne) }) : ""}
      </div>
      ${
        p.recoitPublic
          ? `
        <div class="encadre-info">
          <div data-style="font-weight:600; font-size:13.5px;">Déplacements de votre ${famille.publicLabel} vers ${famille.lieuArticleLe}${badgeLive(det.patientele, "patientele")}</div>
          <div data-style="font-size:12px; color:var(--lc-vert-info); margin-top:6px; line-height:1.5;">
            Calculés automatiquement à partir de la zone choisie à l'étape précédente (<strong>${zone.label}</strong>), selon la répartition modale de cette zone, ajustée au motif de déplacement le plus proche de votre activité (Enquête Mobilité des Personnes 2019, SDES) — zone géographique déterminée via le zonage INSEE en aires urbaines 2010.
            Base : ${Math.round(resultats.nbActesLieuFixe)} ${famille.acteLabel} réalisé(e)s ${famille.lieuArticleLe}, sur environ ${kmModalTotal(zone).toFixed(1)} km aller-retour par ${famille.uniteActe} en moyenne (tous modes confondus).
          </div>
        </div>`
          : ""
      }
    `
        : ""
    }
  `;
  el.querySelectorAll("[data-alocal]").forEach((b) =>
    b.addEventListener("click", () => ctx.onChangeLocal("aLocal", b.dataset.alocal === "true")),
  );
  attacherSelects(el, ctx.onChangeLocal);
  attacherChampsNombre(el, ctx.onChangeLocalLive);
  attacherCases(el, ctx.onChangeLocal);
}

// --- Étape 4 : Numérique -------------------------------------------------------
export function renderStepNumerique(el, { data, resultats, ctx }) {
  const n = data.numerique;
  const det = resultats.detail;
  el.innerHTML = `
    <div class="ligne-champs">
      <div class="champ"><label class="libelle">Ordinateurs fixes${badgeLive(det.numOrdisFixes, "numOrdisFixes")}</label>${champNombreHtml("nbOrdisFixes", n.nbOrdisFixes, bornesParPersonne(data, PLAFONDS.equipementsInfoParPersonne))}</div>
      <div class="champ"><label class="libelle">Ordinateurs portables${badgeLive(det.numOrdisPortables, "numOrdisPortables")}</label>${champNombreHtml("nbOrdisPortables", n.nbOrdisPortables, bornesParPersonne(data, PLAFONDS.equipementsInfoParPersonne))}</div>
      <div class="champ"><label class="libelle">Écrans supplémentaires${badgeLive(det.numEcrans, "numEcrans")}</label>${champNombreHtml("nbEcransSuppl", n.nbEcransSuppl, bornesParPersonne(data, PLAFONDS.equipementsInfoParPersonne))}</div>
    </div>
    <div class="champ">
      <label class="libelle">Niveau d'usage numérique quotidien (mails, cloud, visio, stockage)${badgeLive(det.numUsage, "numUsage")}</label>
      <select class="champ-select" data-champ-select="usage">
        <option value="faible" ${n.usage === "faible" ? "selected" : ""}>Faible — une vingtaine de mails par jour, pas de visio</option>
        <option value="moyen" ${n.usage === "moyen" ? "selected" : ""}>Moyen — une cinquantaine de mails par jour, 2 h de visio par semaine</option>
        <option value="fort" ${n.usage === "fort" ? "selected" : ""}>Fort — plus de 100 mails par jour, 1 h de visio par jour, gros fichiers</option>
      </select>
    </div>
  `;
  attacherSelects(el, ctx.onChangeNumerique);
  attacherChampsNombre(el, ctx.onChangeNumeriqueLive);
}

