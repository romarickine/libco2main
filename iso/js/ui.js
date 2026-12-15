// SPDX-License-Identifier: EUPL-1.2
// Copyright (c) 2026 Lib&CO2 SASU — La carte du sans-voiture, licence EUPL 1.2 (voir iso/LICENCE.md).
// ==========================================================================
// Interface : carte, formulaire, rendu
// (Leaflet est chargé globalement via <script> dans index.html — pas un
// module ES6, d'où l'usage direct de la variable globale L.)
// ==========================================================================
import { calculerCarteArrierePlan } from "./calcul-arriere-plan.js";
import { creerCoucheTuiles, surveillerFondDeCarte, suivreTailleCarte } from "./fond-carte.js";
import { geocodeAddress, fetchAddressSuggestions } from "./ign-api.js";
import { exportMapImage } from "./export-image.js";
import { echapperHtml } from "../../shared/js/echappement.js";
import { MESSAGE_DEPART_REFUSE } from "./isochrones.js";
import { getModeColors } from "./colors.js";
import { htmlInspection } from "./ui-inspection.js";
import { texteReseau, lignesDiagnostic } from "./ui-resume.js";
import { LIBELLES_SENS, LIBELLES_MOMENT, texteCourtReglages, texteDetailReglages } from "./libelles-reglages.js";

/** Valeur cochée d'un groupe de boutons radio (réglages à icônes). */
export function choixCoche(nom, defaut) {
  return document.querySelector('input[name="' + nom + '"]:checked')?.value || defaut;
}

/**
 * Réglages des îlots passés dans l'adresse de la page, pour les essais :
 * ?ilots=off (seule la zone reliée au départ) ou
 * ?ilots=minHex,ancreMin,distParHexM,partDegradée%,pochesVoitureMax (ex. 5,40,100,70,10).
 * Sans paramètre : valeurs de config.js.
 * @returns {object|false|undefined}
 */
function reglagesIlotsDepuisUrl() {
  const v = new URLSearchParams(location.search).get("ilots");
  if (v == null) return undefined;
  if (v === "off") return false;
  const [minHex, ancreMin, distParHexM, deg, poches] = v.split(",").map(Number);
  const r = {};
  if (Number.isFinite(minHex)) r.minHex = minHex;
  if (Number.isFinite(ancreMin)) r.ancreMin = ancreMin;
  if (Number.isFinite(distParHexM)) r.distParHexM = distParHexM;
  if (Number.isFinite(deg)) r.partDegradeeMax = deg / 100;
  if (Number.isFinite(poches)) r.pochesVoitureMax = poches;
  return r;
}

/**
 * Démarre l'interface : carte Leaflet (fonds IGN), formulaire d'adresse avec
 * suggestions, lancement du calcul, affichage des zones, export image et
 * outil de diagnostic. Fonction volumineuse (environ 660 lignes) : à
 * découper lors de sa prochaine évolution.
 */
export function initUI() {
  const map = L.map("map").setView([46.6, 2.2], 6);
  // Fond IGN : tuiles redemandées en cas d'échec, message si certaines
  // manquent encore (fond-carte.js). Jeu de tuiles PM_0_19, niveaux 0 à 19
  // (GetCapabilities du WMTS, lu le 04/11/2026).
  const CoucheTuiles = creerCoucheTuiles(L);
  const planIgn = new CoucheTuiles(
    "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&FORMAT=image/png&TILEMATRIXSET=PM_0_19&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}",
    { attribution: "&copy; IGN - Géoplateforme", maxZoom: 19 },
  );
  const satellite = new CoucheTuiles(
    "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM_0_19&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}",
    { attribution: "&copy; IGN - Géoplateforme", maxZoom: 19 },
  );
  planIgn.addTo(map);
  surveillerFondDeCarte(L, map, [planIgn, satellite]);
  suivreTailleCarte(map);
  L.control.layers({ "Plan IGN": planIgn, "Satellite (orthophotos IGN)": satellite }).addTo(map);

  // Bandeau « carte affichée » et, sur mobile, choix du trafic et légende :
  // posés dans la carte ; un clic dessus ne doit pas atteindre la carte.
  const surCarte = document.getElementById("surCarte");
  if (surCarte) {
    map.getContainer().appendChild(surCarte);
    L.DomEvent.disableClickPropagation(surCarte);
    L.DomEvent.disableScrollPropagation(surCarte);
  }

  // Infobulle d'une icône choisie au doigt : visible quelques secondes.
  let minuterieInfobulle = null;
  document.querySelectorAll(".choix-icone input").forEach((input) => {
    input.addEventListener("change", () => {
      document.querySelectorAll(".choix-icone.montre-infobulle").forEach((el) => el.classList.remove("montre-infobulle"));
      const label = input.closest(".choix-icone");
      label?.classList.add("montre-infobulle");
      clearTimeout(minuterieInfobulle);
      minuterieInfobulle = setTimeout(() => label?.classList.remove("montre-infobulle"), 4000);
    });
  });

  // Pas de marqueur tant qu'aucun point de départ n'a été choisi (adresse
  // uniquement — pas de sélection par clic sur la carte) — créé au premier besoin.
  let marker = null;
  function placeMarker(lat, lon) {
    if (!marker) {
      marker = L.marker([lat, lon]).addTo(map);
    } else {
      marker.setLatLng([lat, lon]);
    }
  }
  const layers = { Walk: [], Bike: [], Ebike: [] };
  let lastComputation = null; // { results, lat, lon, address } du dernier calcul réussi, pour l'export image
  const colors = getModeColors();

  function clearLayers() {
    for (const k in layers) {
      layers[k].forEach((l) => map.removeLayer(l));
      layers[k] = [];
    }
  }

  async function resolveAndGoToAddress(text) {
    const statusEl = document.getElementById("status");
    statusEl.className = "";
    statusEl.textContent = "Recherche de l\u2019adresse\u2026";
    try {
      const { lon, lat, label } = await geocodeAddress(text);
      document.getElementById("lat").value = lat.toFixed(6);
      document.getElementById("lon").value = lon.toFixed(6);
      placeMarker(lat, lon);
      map.setView([lat, lon], 15);
      statusEl.textContent = "Trouvé : " + label;
    } catch (e) {
      statusEl.className = "error";
      statusEl.textContent = "Adresse introuvable ou service indisponible.";
    }
  }

  document.getElementById("geocode").addEventListener("click", () => {
    const q = document.getElementById("address").value.trim();
    if (q) {
      resolveAndGoToAddress(q);
    }
  });

  // --- Autocomplétion en direct ---
  const addressInput = document.getElementById("address");
  const suggestionsBox = document.getElementById("addressSuggestions");
  let suggestionDebounceTimer = null;
  let currentSuggestions = [];
  let highlightedIndex = -1;

  function renderSuggestions(items) {
    currentSuggestions = items;
    highlightedIndex = -1;
    if (items.length === 0) {
      suggestionsBox.classList.remove("active");
      suggestionsBox.innerHTML = "";
      return;
    }
    suggestionsBox.innerHTML = items
      .map(
        (item, i) =>
          '<div class="address-suggestion-item" data-index="' +
          i +
          '">' +
          echapperHtml(item.fulltext || item.label || "") +
          "</div>",
      )
      .join("");
    suggestionsBox.classList.add("active");
  }

  function closeSuggestions() {
    suggestionsBox.classList.remove("active");
    suggestionsBox.innerHTML = "";
    currentSuggestions = [];
    highlightedIndex = -1;
  }

  function selectSuggestion(item) {
    const text = item.fulltext || item.label || "";
    addressInput.value = text;
    closeSuggestions();
    resolveAndGoToAddress(text);
  }

  addressInput.addEventListener("input", () => {
    const text = addressInput.value.trim();
    clearTimeout(suggestionDebounceTimer);
    if (text.length < 3) {
      closeSuggestions();
      return;
    }
    suggestionDebounceTimer = setTimeout(async () => {
      try {
        const results = await fetchAddressSuggestions(text);
        renderSuggestions(results);
      } catch (e) {
        closeSuggestions();
      }
    }, 300);
  });

  addressInput.addEventListener("keydown", (e) => {
    if (!suggestionsBox.classList.contains("active")) {
      return;
    }
    const items = suggestionsBox.querySelectorAll(".address-suggestion-item");
    if (e.key === "ArrowDown") {
      e.preventDefault();
      highlightedIndex = Math.min(highlightedIndex + 1, items.length - 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      highlightedIndex = Math.max(highlightedIndex - 1, 0);
    } else if (e.key === "Enter") {
      if (highlightedIndex >= 0 && currentSuggestions[highlightedIndex]) {
        e.preventDefault();
        selectSuggestion(currentSuggestions[highlightedIndex]);
        return;
      }
      closeSuggestions();
      return;
    } else if (e.key === "Escape") {
      closeSuggestions();
      return;
    } else {
      return;
    }
    items.forEach((el, i) => el.classList.toggle("highlighted", i === highlightedIndex));
  });

  suggestionsBox.addEventListener("click", (e) => {
    const target = e.target.closest(".address-suggestion-item");
    if (!target) {
      return;
    }
    const index = parseInt(target.dataset.index, 10);
    if (currentSuggestions[index]) {
      selectSuggestion(currentSuggestions[index]);
    }
  });

  document.addEventListener("click", (e) => {
    if (e.target !== addressInput && !suggestionsBox.contains(e.target)) {
      closeSuggestions();
    }
  });

  // --- Fenêtre méthodologie ---
  const methodologyOverlay = document.getElementById("methodologyOverlay");
  for (const id of ["openMethodology", "openMethodologyBis"]) {
    document.getElementById(id)?.addEventListener("click", () => {
      methodologyOverlay.classList.add("active");
    });
  }
  document.getElementById("closeMethodology").addEventListener("click", () => {
    methodologyOverlay.classList.remove("active");
  });
  methodologyOverlay.addEventListener("click", (e) => {
    if (e.target === methodologyOverlay) {
      methodologyOverlay.classList.remove("active");
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      methodologyOverlay.classList.remove("active");
    }
  });

  // --- Bascule formulaire / carte sur mobile ---
  const layoutEl = document.getElementById("layout");
  const tabFormButton = document.getElementById("tabFormButton");
  const tabMapButton = document.getElementById("tabMapButton");
  function showMobileTab(tab) {
    layoutEl.classList.toggle("show-sidebar", tab === "form");
    layoutEl.classList.toggle("show-map", tab === "map");
    tabFormButton.classList.toggle("active", tab === "form");
    tabMapButton.classList.toggle("active", tab === "map");
    if (tab === "map") {
      setTimeout(() => map.invalidateSize(), 50);
    } // Leaflet doit recalculer sa taille une fois visible
  }
  tabFormButton.addEventListener("click", () => showMobileTab("form"));
  tabMapButton.addEventListener("click", () => showMobileTab("map"));

  // Rappel de la carte affichée (qui peut différer du réglage choisi tant que
  // le calcul de l'autre trafic n'est pas fini) : bandeau court sur la carte,
  // phrase complète dans le panneau, boutons du trafic sur la carte (mobile).
  function afficherRecap(direction, moment) {
    const court = document.getElementById("recapCarteCourt");
    const s = LIBELLES_SENS[direction] || LIBELLES_SENS.depart;
    const m = LIBELLES_MOMENT[moment] || LIBELLES_MOMENT.pointe;
    if (court) {
      court.innerHTML = '<span class="visually-hidden">Carte affichée : </span>' + echapperHtml(s.court + " \u00b7 " + m.nom);
      court.title = texteCourtReglages(direction, moment);
    }
    const detail = document.getElementById("recapCarte");
    if (detail) {
      detail.innerHTML = "<strong>Carte affichée</strong> : " + echapperHtml(texteDetailReglages(direction, moment));
      detail.hidden = false;
    }
    document.querySelectorAll(".choix-icone-carte").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.moment === moment)));
    const surCarte = document.getElementById("surCarte");
    if (surCarte) surCarte.hidden = false;
  }

  // Affiche le résultat d'un calcul (carte, compteurs, informations, état).
  // Sert au calcul demandé et au basculement entre moments du trajet.
  function afficherCarte(r, { lat, lon, direction, moment, recadrer = true }) {
    const statusEl = document.getElementById("status");
    const { computation, probeJunctionCount, probeChosenRadiusMeters, usedRadiusMeters, radiusRetried } = r;
    clearLayers();
    placeMarker(lat, lon);
    const { results, delayCarApplied, diagnostics } = computation;

    document.getElementById("networkInfo").textContent = texteReseau(computation, { probeJunctionCount, usedRadiusMeters, moment });
    afficherRecap(direction, moment);
    lastComputation = {
      results,
      lat,
      lon,
      address: document.getElementById("address").value.trim(),
      diagnostics,
      delayCarApplied,
      direction,
      moment,
    };
    document.getElementById("exportSection").classList.add("active");
    document.getElementById("diagnosticSection").classList.add("active");

    // Anneaux non chevauchants : l'ordre d'empilement n'a plus d'incidence
    // visuelle (aucune zone ne recouvre une autre), on garde Ebike -> Bike ->
    // Walk par habitude de lecture (grand vers petit).
    for (const key of ["Ebike", "Bike", "Walk"]) {
      const r = results[key];
      // Légende : seule la limite de durée est montrée à l'usager ; taille de
      // zone et bord atteint vont dans la console.
      document.getElementById("count" + key).textContent = r.plafondAtteint
        ? "limitée à " + r.plafondAtteint.minutes + " min"
        : "";
      if (r.polygons.length === 0) {
        continue;
      }
      const geojson = { type: "MultiPolygon", coordinates: r.polygons };
      const layer = L.geoJSON(geojson, {
        style: { color: colors[key], weight: 1.5, opacity: 1, fillColor: colors[key], fillOpacity: 0.5 },
      }).addTo(map);
      layers[key].push(layer);
    }

    showMobileTab("map");
    map.invalidateSize();
    const allLayers = [...layers.Walk, ...layers.Bike, ...layers.Ebike];
    if (recadrer && allLayers.length > 0) {
      const group = L.featureGroup(allLayers);
      map.fitBounds(group.getBounds(), { maxZoom: 15 });
    }

    for (const ligne of lignesDiagnostic(computation, { probeChosenRadiusMeters, usedRadiusMeters, radiusRetried })) console.info("Carte : " + ligne);
    statusEl.className = "";
    statusEl.textContent = "Calcul terminé.";
  }

  // Les deux moments du trajet sont calculés pour la même adresse : le moment
  // choisi d'abord, l'autre ensuite en arrière-plan, sur le même réseau. Le
  // curseur « Trafic » bascule alors d'une carte à l'autre sans nouveau calcul.
  // calculs : { cle, lat, lon, direction, parMoment: { pointe, journee }, enCours: Promise|null }
  let calculs = null;
  const autreMoment = (m) => (m === "pointe" ? "journee" : "pointe");
  const libelleMoment = (m) => LIBELLES_MOMENT[m]?.nom.toLowerCase() ?? m;

  // Trafic voiture : boutons radio à icônes du panneau (name="moment"),
  // doublés sur mobile par deux boutons posés sur la carte.
  const momentChoisi = () => choixCoche("moment", "pointe");
  document.querySelectorAll(".choix-icone-carte").forEach((bouton) => {
    bouton.addEventListener("click", () => {
      const radio = document.querySelector('input[name="moment"][value="' + bouton.dataset.moment + '"]');
      if (radio && !radio.checked) {
        radio.checked = true;
        radio.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
  });
  const basculerMoment = async () => {
    const moment = momentChoisi();
    document.querySelectorAll(".choix-icone-carte").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.moment === moment)));
    const statusEl = document.getElementById("status");
    const direction = choixCoche("direction", "aller-retour");
    const lat = parseFloat(document.getElementById("lat").value);
    const lon = parseFloat(document.getElementById("lon").value);
    if (!calculs || calculs.cle !== [lat, lon, direction].join("|")) return; // pas de carte pour ce point : rien à basculer
    if (calculs.parMoment[moment]) {
      afficherCarte(calculs.parMoment[moment], { ...calculs, moment, recadrer: false });
      return;
    }
    if (calculs.enCours) {
      statusEl.className = "";
      statusEl.textContent = "Calcul « " + libelleMoment(moment) + " » en cours, la carte s'affichera dès qu'il sera prêt…";
      // Sur mobile, le panneau est caché : le bandeau de la carte le dit aussi.
      document
        .getElementById("recapCarteCourt")
        ?.insertAdjacentHTML("beforeend", '<span class="recap-attente">Carte « ' + echapperHtml(libelleMoment(moment)) + " » en préparation…</span>");
      const cle = calculs.cle;
      try {
        await calculs.enCours;
      } catch {
        /* message affiché ci-dessous */
      }
      if (calculs?.cle === cle && momentChoisi() === moment) {
        if (calculs.parMoment[moment]) afficherCarte(calculs.parMoment[moment], { ...calculs, moment, recadrer: false });
        else {
          statusEl.className = "error";
          statusEl.textContent = "Le calcul « " + libelleMoment(moment) + " » n'a pas abouti : relancez le calcul avec ce trafic.";
        }
      }
    }
  };
  document.querySelectorAll('input[name="moment"]').forEach((r) => r.addEventListener("change", basculerMoment));

  document.getElementById("compute").addEventListener("click", async () => {
    const btn = document.getElementById("compute");
    const statusEl = document.getElementById("status");
    const progressWrapper = document.getElementById("progressWrapper");
    const progressInner = document.getElementById("progressInner");
    const progressPercent = document.getElementById("progressPercent");

    const lat = parseFloat(document.getElementById("lat").value);
    const lon = parseFloat(document.getElementById("lon").value);
    if (!isFinite(lat) || !isFinite(lon)) {
      statusEl.className = "error";
      statusEl.textContent = "Choisissez d\u2019abord un point de départ (adresse, clic sur la carte, ou coordonnées).";
      return;
    }

    const direction = choixCoche("direction", "aller-retour");
    const moment = momentChoisi();
    btn.disabled = true;
    statusEl.className = "";
    statusEl.textContent = calculs?.enCours ? "Démarrage… (fin du calcul de l'autre moment du trajet en cours)" : "Démarrage…";
    progressWrapper.classList.add("active");
    progressInner.style.width = "0%";
    progressPercent.textContent = "0%";
    clearLayers();
    placeMarker(lat, lon);
    ["countWalk", "countBike", "countEbike"].forEach((id) => {
      document.getElementById(id).textContent = "";
    });

    try {
      const resultat = await calculerCarteArrierePlan({
          lon,
          lat,
          direction,
          moment,
          ilots: reglagesIlotsDepuisUrl(),
          onEtat: ({ message, fraction }) => {
            statusEl.textContent = message;
            const pct = Math.round(fraction * 100);
            progressInner.style.width = pct + "%";
            progressPercent.textContent = pct + "%";
          },
        });

      const contexte = { lat, lon, direction, moment };
      calculs = { cle: [lat, lon, direction].join("|"), lat, lon, direction, parMoment: { [moment]: resultat }, enCours: null };
      afficherCarte(resultat, contexte);
      // Second moment en arrière-plan, même rayon de départ (même réseau).
      const second = autreMoment(moment);
      const suivi = calculs;
      suivi.enCours = calculerCarteArrierePlan({
        lon,
        lat,
        direction,
        moment: second,
        rayonImpose: resultat.usedRadiusMeters,
        ilots: reglagesIlotsDepuisUrl(),
      })
        .then((r2) => {
          suivi.parMoment[second] = r2;
        })
        .catch((err) => console.warn("Calcul « " + libelleMoment(second) + " » en arrière-plan :", err))
        .finally(() => {
          suivi.enCours = null;
        });
    } catch (e) {
      console.error(e);
      afficherErreurCalcul(statusEl, e);
    } finally {
      btn.disabled = false;
      progressWrapper.classList.remove("active");
    }
  });

  // --- Export de carte ---
  document.getElementById("exportButton").addEventListener("click", async () => {
    const exportButton = document.getElementById("exportButton");
    const exportStatus = document.getElementById("exportStatus");
    const basemapChoice = document.getElementById("exportBasemap").value;
    const resolutionChoice = document.getElementById("exportResolution").value;
    exportButton.disabled = true;
    try {
      await exportMapImage(lastComputation, basemapChoice, resolutionChoice, (msg) => {
        exportStatus.textContent = msg;
      });
    } finally {
      exportButton.disabled = false;
    }
  });

  // --- Temps de déplacement en un point cliqué ---
  // Le clic est toujours actif (plus de case à cocher préalable) : l'objectif
  // est que l'usager puisse valider en un coup d'œil la cohérence de la carte.
  let diagnosticMarker = null;
  map.on("click", async (e) => {
    if (!lastComputation || !lastComputation.diagnostics) {
      document.getElementById("diagnosticOutput").style.display = "block";
      document.getElementById("diagnosticOutput").innerHTML = '<p class="hint">Lancez d’abord un calcul.</p>';
      return;
    }
    const calcul = lastComputation;
    const clickLon = e.latlng.lng,
      clickLat = e.latlng.lat;
    // Données calculées là où se trouve le réseau (worker, voir inspection.js).
    let info;
    try {
      info = await calcul.diagnostics.inspecter(clickLon, clickLat);
    } catch {
      return;
    }
    if (!info || calcul !== lastComputation) {
      return;
    }
    const { nodeLon, nodeLat } = info;

    if (diagnosticMarker) {
      map.removeLayer(diagnosticMarker);
    }
    diagnosticMarker = L.circleMarker([nodeLat, nodeLon], {
      radius: 6,
      color: "#b3452f",
      fillColor: "#b3452f",
      fillOpacity: 0.8,
    }).addTo(map);

    const html = htmlInspection(info, calcul);
    const out = document.getElementById("diagnosticOutput");
    out.style.display = "block";
    out.innerHTML = html;
  });
}

// Erreurs dues aux services de l'IGN (réseau coupé, saturation, limite de
// débit) plutôt qu'au calcul lui-même : message compréhensible pour
// l'utilisateur, détail technique replié en dessous (utile pour un
// signalement), et rien d'inséré en HTML brut.
const MOTIF_ERREUR_SERVICE =
  /Failed to fetch|NetworkError|Load failed|réseau|saturé|pool error|Unable to obtain connection|HTTP (429|5\d\d)|délai dépassé/i;

/**
 * Affiche l'échec d'un calcul dans la zone d'état.
 * @param {HTMLElement} statusEl  Zone d'état (#status).
 * @param {Error} erreur
 */
function afficherErreurCalcul(statusEl, erreur) {
  statusEl.className = "error";
  statusEl.textContent = "";
  const message = document.createElement("p");
  if (erreur.message === MESSAGE_DEPART_REFUSE) {
    // Point refusé (voie interdite à pied et à vélo) : consigne directe.
    message.textContent = MESSAGE_DEPART_REFUSE;
    statusEl.append(message);
    return;
  }
  message.textContent = MOTIF_ERREUR_SERVICE.test(erreur.message)
    ? "Les services de l\u2019IGN (réseau routier, altitudes) ne répondent pas correctement en ce moment : ils sont probablement saturés. Réessayez dans quelques minutes."
    : "Erreur pendant le calcul.";
  const details = document.createElement("details");
  const resume = document.createElement("summary");
  resume.textContent = "Détail technique";
  const texte = document.createElement("p");
  texte.textContent = erreur.message;
  details.append(resume, texte);
  statusEl.append(message, details);
}
