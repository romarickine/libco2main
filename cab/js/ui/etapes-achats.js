// © 2026 Lib&CO2 SASU — tous droits réservés. Reproduction, modification ou redistribution du code interdites sans accord écrit préalable.
/**
 * ui/etapes-achats.js — étapes Matériel, Déchets, Alimentation et Services
 * ---------------------------------------------------------------------------
 * Chaque fonction remplit la zone de l'étape et branche ses champs. Les
 * quatre premières étapes (Profil, Déplacements, Local, Numérique) et la mise
 * à jour du total en cours sont dans etapes-saisie.js, qui réexporte celles-ci.
 */
import {
  attacherCases,
  attacherChampsNombre,
  attacherChampsNombreDispatch,
  badgeLive,
  champNombreHtml,
  bornesPraticiens,
  bornesParPersonne,
} from "./commun.js";
import { PLAFONDS } from "../../../shared/js/bornes-saisie.js";

// --- Étape 5 : Matériel ---------------------------------------------------------
export function renderStepMateriel(el, { data, famille, resultats, ctx }) {
  const inv = data.investissements;
  const det = resultats.detail;
  const estPharmacien = data.profil.metierId === "Pharmacien(ne) titulaire d'officine";
  const estSante = famille.id === "sante";
  // Filet de sécurité : ces deux sections ont été ajoutées après la mise en
  // production initiale ; un brouillon ou un état sauvegardé antérieur peut
  // ne pas les contenir. On retombe sur des valeurs neutres plutôt que de
  // laisser planter le rendu (voir aussi fusionnerAvecDefauts dans etat-initial.js,
  // qui couvre déjà le cas normal de reprise de brouillon).
  const presc = data.prescriptions || { active: false, depenseMedicaments: 0, depenseActes: 0 };
  data.pharmacien = data.pharmacien || { caMedicaments: 0, caParapharmacie: 0 };
  el.innerHTML = `
    <p class="texte-discret" data-style="margin-top:-8px; margin-bottom:20px;">Postes adaptés à votre famille de métier (<strong>${famille.label}</strong>). Une estimation en euros dépensés par an suffit.</p>
    <div class="ligne-champs">
    ${famille.consommables
      .map(
        (c) => `
      <div class="champ"><label class="libelle">${c.label}${badgeLive(det.materiel[c.id], `materiel_${c.id}`)}</label>${champNombreHtml(`materiel_${c.id}`, data.materiel[c.id] || 0, { suffix: "€ / an", ...bornesParPersonne(data, PLAFONDS.achatsAnnuelsParPersonne) })}</div>
    `,
      )
      .join("")}
    </div>
    ${
      estPharmacien
        ? `
      <hr class="separateur" />
      <div class="groupe-champs-titre">Médicaments et parapharmacie vendus</div>
      <p class="texte-discret" data-style="margin-top:-6px; margin-bottom:16px;">Poste spécifique à l'officine : votre chiffre d'affaires HT, réparti entre médicaments et parapharmacie, chacun avec un facteur d'émission propre.</p>
      <div class="ligne-champs">
      <div class="champ"><label class="libelle">Chiffre d'affaires médicaments (€ HT / an)${badgeLive(det.medicamentsVendus, "medicamentsVendus")}</label>${champNombreHtml("ca_medicaments", data.pharmacien.caMedicaments || 0, { suffix: "€ HT / an", ...bornesPraticiens(data, PLAFONDS.caMedicamentsParPharmacien) })}</div>
      <div class="champ"><label class="libelle">Chiffre d'affaires parapharmacie (€ HT / an)${badgeLive(det.parapharmacie, "parapharmacie")}</label>${champNombreHtml("ca_parapharmacie", data.pharmacien.caParapharmacie || 0, { suffix: "€ HT / an", ...bornesPraticiens(data, PLAFONDS.caParapharmacieParPharmacien) })}</div>
      </div>
    `
        : ""
    }
    ${
      estSante
        ? `
      <hr class="separateur" />
      <div class="groupe-champs-titre">Prescriptions</div>
      <div class="encadre-info">
        <label data-style="display:flex; align-items:flex-start; gap:10px; cursor:pointer;">
          <input type="checkbox" data-champ-case="prescriptionActive" ${presc.active ? "checked" : ""} data-style="margin-top:3px;" />
          <span>
            <span data-style="font-weight:700; font-size:14px;">Des praticiens de la structure prescrivent des médicaments et/ou des actes médicaux (examens, dispositifs)</span>
            <div data-style="font-size:12px; color:var(--lc-vert-info); margin-top:4px; line-height:1.5;">En tant que prescripteurs, vous avez un levier de décarbonation propre (éco-prescription, déprescription). Ce poste est affiché séparément du reste du bilan, pour rester comparable avec les structures qui ne prescrivent pas.</div>
          </span>
        </label>
        ${
          presc.active
            ? `
          <div data-style="margin-top:18px;">
            <div class="ligne-champs">
            <div class="champ"><label class="libelle">Dépense totale de médicaments prescrits, pour l'ensemble de la patientèle de la structure (€ / an)${badgeLive(det.prescriptionsMedicaments, "prescriptionsMedicaments")}</label>${champNombreHtml("presc_medicaments", presc.depenseMedicaments || 0, { suffix: "€ / an", ...bornesPraticiens(data, PLAFONDS.medicamentsParPraticien) })}</div>
            <div class="champ"><label class="libelle">Dépense totale d'actes prescrits — examens complémentaires, dispositifs (€ / an)${badgeLive(det.prescriptionsActes, "prescriptionsActes")}</label>${champNombreHtml("presc_actes", presc.depenseActes || 0, { suffix: "€ / an", ...bornesPraticiens(data, PLAFONDS.medicamentsParPraticien) })}</div>
            </div>
            <p class="texte-discret" data-style="margin-top:-6px;">Cumulez tous les praticiens prescripteurs de la structure, pas un seul. Une première approche à affiner : utilisez les montants que vous connaissez le mieux (ex. volume de prescriptions habituel), même approximatifs.</p>
          </div>`
            : ""
        }
      </div>
    `
        : ""
    }
    <hr class="separateur" />
    <div class="encadre-info">
      <label data-style="display:flex; align-items:flex-start; gap:10px; cursor:pointer;">
        <input type="checkbox" data-champ-case="actif" ${inv.actif ? "checked" : ""} data-style="margin-top:3px;" />
        <span>
          <span data-style="font-weight:700; font-size:14px;">J'ai fait des investissements en gros matériel (&gt; 60 kg) ou en mobilier il y a moins de 5 ans</span>
          <div data-style="font-size:12px; color:var(--lc-vert-info); margin-top:4px; line-height:1.5;">Les équipements lourds et le mobilier professionnel sont comptabilisés au prorata de leur amortissement, par défaut sur 5 ans.</div>
        </span>
      </label>
      ${
        inv.actif
          ? `
        <div data-style="margin-top:18px;">
          <div data-style="font-weight:600; font-size:13.5px; margin-bottom:10px;">Gros matériel (valeur d'achat totale, en euros)</div>
          <div class="ligne-champs">
          ${(famille.grosMateriel || [])
            .map(
              (g) => `
            <div class="champ"><label class="libelle">${g.label}${badgeLive(det.grosMateriel[g.id], `gros_${g.id}`)}</label>${champNombreHtml(`gros_${g.id}`, inv.gros[g.id] || 0, { suffix: "€ (valeur d'achat)", ...bornesParPersonne(data, PLAFONDS.materielParPersonne) })}</div>
          `,
            )
            .join("")}
          </div>
          <div data-style="font-weight:600; font-size:13.5px; margin-top:8px; margin-bottom:10px;">Mobilier professionnel (bureau, tables, chaises…)</div>
          <div class="champ"><label class="libelle">Valeur d'achat totale du mobilier récent${badgeLive(det.mobilier, "mobilier")}</label>${champNombreHtml("mobilier", inv.mobilier || 0, { suffix: "€ (valeur d'achat)", ...bornesParPersonne(data, PLAFONDS.mobilierParPersonne) })}</div>
        </div>`
          : ""
      }
    </div>
  `;
  attacherCases(el, (f, v) => {
    if (f === "prescriptionActive") ctx.onChangePrescriptions("active", v);
    else ctx.onChangeInvestissements(f, v);
  });
  // Distribution déclarative des champs numériques vers le bon callback,
  // selon le préfixe de leur identifiant. Ajouter un nouveau champ de ce
  // type ne demande qu'une ligne ici, plutôt que d'allonger une chaîne
  // if/else — voir attacherChampsNombreDispatch ci-dessous.
  attacherChampsNombreDispatch(el, [
    { prefixe: "materiel_", cb: (id, v) => ctx.onChangeMaterielLive(id, v) },
    { prefixe: "gros_", cb: (id, v) => ctx.onChangeGrosMaterielLive(id, v) },
    { cle: "mobilier", cb: (v) => ctx.onChangeInvestissementsLive("mobilier", v) },
    { cle: "ca_medicaments", cb: (v) => ctx.onChangePharmacienLive("caMedicaments", v) },
    { cle: "ca_parapharmacie", cb: (v) => ctx.onChangePharmacienLive("caParapharmacie", v) },
    { cle: "presc_medicaments", cb: (v) => ctx.onChangePrescriptionsLive("depenseMedicaments", v) },
    { cle: "presc_actes", cb: (v) => ctx.onChangePrescriptionsLive("depenseActes", v) },
  ]);
}

// --- Étape : Déchets ----------------------------------------------------
export function renderStepDechets(el, { data, famille, resultats, ctx }) {
  const d = data.dechets;
  const estSante = famille.id === "sante";
  const nbEquipe = (data.profil.nbPraticiens || 1) + (data.profil.nbSalaries || 0);
  const detailDechets = resultats.detail.dechets || {};

  const champDechet = (cle, label) => `
    <div class="champ">
      <label class="libelle">${label} (kg/semaine)${badgeLive(detailDechets[cle], cle)}</label>
      ${champNombreHtml(cle, d[cle] || 0, { step: 0.5, ...bornesParPersonne(data, PLAFONDS.dechetsKgSemaineParPersonne) })}
    </div>`;

  el.innerHTML = `
    <p class="texte-discret" data-style="margin-top:-8px; margin-bottom:6px;">Déchets courants générés par l'activité (emballages, consommables usagés, papier...) — le <strong>traitement en fin de vie</strong> uniquement. La fabrication de ces produits est déjà comptée dans le poste "Matériel et consommables" : ne recomptez pas la même chose ici.</p>
    ${
      nbEquipe > 1
        ? `
      <div class="encadre-info" data-style="margin-bottom:18px;">
        <strong>${nbEquipe} personnes dans la structure.</strong>
        <div data-style="font-size:12.5px; color:var(--lc-vert-info); margin-top:4px; line-height:1.5;">Estimez le volume de déchets pour <strong>l'ensemble de la structure</strong>, pas seulement le vôtre.</div>
      </div>
    `
        : ""
    }
    <div class="ligne-champs">
      ${champDechet("plastique", "Plastique")}
      ${champDechet("metal", "Métal (hors aluminium)")}
      ${champDechet("papier", "Papier")}
      ${champDechet("carton", "Carton")}
      ${champDechet("aluminium", "Aluminium")}
      ${champDechet("verre", "Verre")}
      ${champDechet("menagers", "Déchets ménagers non triés")}
      ${champDechet("electronique", "Déchets électroniques (DEEE)")}
    </div>
    ${
      estSante
        ? `
      <hr class="separateur" />
      <div class="encadre-info">
        <div class="champ" data-style="margin-bottom:0;">
          <label class="libelle">DASRI — déchets d'activité de soins à risques infectieux (kg/semaine)${badgeLive(detailDechets.dasri, "dasri")}</label>
          ${champNombreHtml("dasri", d.dasri || 0, { step: 0.1, ...bornesParPersonne(data, PLAFONDS.dasriKgSemaineParPersonne) })}
        </div>
        <p class="aide" data-style="margin-top:8px; margin-bottom:0;">Matériel piquant/coupant, produits biologiques — incinération à haute température obligatoire (code de la santé publique), bien plus émissive que les déchets courants ci-dessus. Ne comptez ici que le DASRI, pas les déchets ménagers déjà saisis plus haut.</p>
      </div>
    `
        : ""
    }
  `;
  attacherChampsNombre(el, ctx.onChangeDechetsLive);
}

// --- Étape 6 : Alimentation --------------------------------------------------
export function renderStepAlimentation(el, { data, resultats, ctx }) {
  const a = data.alimentation;
  const nbEquipe = (data.profil.nbPraticiens || 1) + (data.profil.nbSalaries || 0);
  // Le plafond du curseur doit suivre la taille de l'équipe : ce champ
  // compte les repas de TOUTE la structure (voir l'encart ci-dessous), donc
  // un cabinet de 10 ETP a mécaniquement besoin d'un maximum bien supérieur
  // à celui d'un praticien seul. Base : jusqu'à 5 repas/semaine/personne (un
  // déjeuner par jour travaillé), avec un plancher à 10 pour ne jamais être
  // plus restrictif qu'avant pour un praticien seul.
  const maxRepas = Math.max(10, nbEquipe * 5);
  el.innerHTML = `
    ${
      nbEquipe > 1
        ? `
      <div class="encadre-info" data-style="margin-bottom:18px;">
        <strong>${nbEquipe} personnes dans la structure.</strong>
        <div data-style="font-size:12.5px; color:var(--lc-vert-info); margin-top:4px; line-height:1.5;">Comptez le nombre de repas professionnels pour <strong>l'ensemble de l'équipe</strong> (tous les praticiens et salariés cumulés), pas seulement les vôtres.</div>
      </div>
    `
        : `<p class="texte-discret" data-style="margin-top:-6px; margin-bottom:16px;">Si la structure compte plusieurs praticiens ou salariés, ce total doit couvrir toute l'équipe.</p>`
    }
    <div class="ligne-champs">
    <div class="champ">
      <label class="libelle">Repas professionnels (déjeuners sur site ou au restaurant) par semaine, pour l'ensemble de la structure : <span id="valeur-repas">${a.repasParSemaine}</span> <span class="texte-discret" data-style="font-weight:400;">/ ${maxRepas} max</span>${badgeLive(resultats.detail.alimentation, "alimentation")}</label>
      <input type="range" min="0" max="${maxRepas}" value="${Math.min(a.repasParSemaine, maxRepas)}" data-champ-range="repasParSemaine" id="range-repas" />
    </div>
    <div class="champ">
      <label class="libelle">Part de repas végétariens : <span id="valeur-vege">${a.partVegetarienne}</span>%</label>
      <input type="range" min="0" max="100" value="${a.partVegetarienne}" data-champ-range="partVegetarienne" id="range-vege" />
    </div>
    </div>
  `;
  el.querySelector("#range-repas").addEventListener("input", (e) => {
    document.getElementById("valeur-repas").textContent = e.target.value;
    ctx.onChangeAlimentationLive("repasParSemaine", Number(e.target.value));
  });
  el.querySelector("#range-vege").addEventListener("input", (e) => {
    document.getElementById("valeur-vege").textContent = e.target.value;
    ctx.onChangeAlimentationLive("partVegetarienne", Number(e.target.value));
  });
}

// --- Étape 7 : Services ---------------------------------------------------------
export function renderStepServices(el, { data, resultats, ctx }) {
  const s = data.services;
  const det = resultats.detail;
  el.innerHTML = `
    <div class="ligne-champs">
    <div class="champ"><label class="libelle">Comptabilité, banque, assurance, cotisations, courrier (€ / an)${badgeLive(det.servicesCompta, "servicesCompta")}</label>
      <div class="aide">Regroupez ces postes pour aller vite : un ratio moyen d'émission par euro dépensé est appliqué.</div>
      ${champNombreHtml("servicesAn", s.servicesAn, bornesParPersonne(data, PLAFONDS.servicesParPersonne))}
    </div>
    <div class="champ"><label class="libelle">Prestataires et sous-traitance (€ / an)${badgeLive(det.servicesSousTraitance, "servicesSousTraitance")}</label>${champNombreHtml("sousTraitanceAn", s.sousTraitanceAn, bornesParPersonne(data, PLAFONDS.servicesParPersonne))}</div>
    <div class="champ"><label class="libelle">Nombre de colis / livraisons reçus ou envoyés par an${badgeLive(det.fret, "fret")}</label>${champNombreHtml("nbColisAn", s.nbColisAn, bornesParPersonne(data, PLAFONDS.colisParPersonne))}</div>
    </div>
  `;
  attacherChampsNombre(el, ctx.onChangeServicesLive);
}
