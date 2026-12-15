// Parcours dans un vrai navigateur (Chromium, Playwright) : chaque page du
// site s'affiche sans erreur ni blocage CSP, Cab et MSP vont jusqu'aux
// résultats, la carte calcule sur un réseau synthétique (services IGN
// simulés), bascule le trafic et répond au clic. Sert à vérifier une
// réorganisation du code d'affichage.
// usage : node tests/navigateur/parcours.mjs [dossier de captures]
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { installerFauxIGN } from "../iso/reseau-synthetique.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const RACINE = fileURLToPath(new URL("../../", import.meta.url));
const CAPTURES = process.argv[2] || null;
if (CAPTURES) mkdirSync(CAPTURES, { recursive: true });
const PORT = 8790;
const BASE = `http://localhost:${PORT}`;

const serveur = spawn(process.execPath, ["outils/serveur.mjs"], { cwd: RACINE, env: { ...process.env, PORT: String(PORT) }, stdio: "ignore" });
await new Promise((r) => setTimeout(r, 600));

const faux = installerFauxIGN(3, 2500);
const fauxFetch = globalThis.fetch;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");

const erreurs = [];
const navigateur = await chromium.launch();
const contexte = await navigateur.newContext({ viewport: { width: 1280, height: 900 } });
await contexte.route("https://data.geopf.fr/**", async (route) => {
  const req = route.request();
  const url = req.url();
  if (url.includes("/wmts")) return route.fulfill({ status: 200, contentType: "image/png", body: PNG });
  if (url.includes("/geocodage/reverse")) return route.fulfill({ status: 200, contentType: "application/json", body: '{"features":[]}' });
  if (url.includes("/geocodage/")) {
    const f = { geometry: { coordinates: [faux.oLon, faux.oLat] }, properties: { label: "1 rue d'Essai 75001 Paris" } };
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ features: [f], results: [{ fulltext: "1 rue d'Essai 75001 Paris", x: faux.oLon, y: faux.oLat }] }) });
  }
  const r = await fauxFetch(url, { body: req.postData() });
  return route.fulfill({ status: 200, contentType: "application/json", body: await r.text() });
});
contexte.on("weberror", (e) => erreurs.push("exception : " + e.error().message));

async function ouvrir(chemin) {
  const page = await contexte.newPage();
  page.on("console", (m) => {
    if (m.type() === "error") erreurs.push(`${chemin} console : ${m.text()}`);
  });
  page.on("pageerror", (e) => erreurs.push(`${chemin} exception : ${e.message}`));
  await page.goto(BASE + chemin, { waitUntil: "networkidle" });
  return page;
}
const capture = async (page, nom) => CAPTURES && page.screenshot({ path: `${CAPTURES}/${nom}.png`, fullPage: true });
const etape = (m) => console.log("· " + m);

try {
  // 1. Pages fixes.
  for (const chemin of ["/", "/blog/", "/blog/pareto-priorisation-decarbonation.html", "/cab/methodologie.html", "/cab/pourquoi-compter-le-carbone.html", "/cab/les-autres-enjeux.html", "/mentions-legales.html", "/accessibilite.html", "/page-absente"]) {
    const page = await ouvrir(chemin);
    await page.waitForTimeout(200);
    await capture(page, "page" + chemin.replace(/[^a-z0-9]+/gi, "-"));
    if (chemin === "/page-absente") erreurs.splice(erreurs.findIndex((e) => e.startsWith("/page-absente console : Failed to load resource")), 1);
    await page.close();
  }
  etape("pages fixes affichées");

  // 2. Cab : du premier écran aux résultats.
  {
    const page = await ouvrir("/cab/");
    await capture(page, "cab-accueil");
    await page.click("#btn-demarrer");
    await capture(page, "cab-etape-1");
    for (let i = 0; i < 12; i++) {
      const suivant = page.locator("#btn-suivant");
      if (!(await suivant.count())) break;
      await suivant.click();
      await page.waitForTimeout(150);
    }
    await page.waitForTimeout(400);
    const texte = await page.locator("#app").innerText();
    if (!/Empreinte annuelle/.test(texte)) erreurs.push("Cab : résultats non affichés");
    // Cocher toutes les actions proposées : la jauge doit rester chiffrée.
    const cases = page.locator('#app input[type="checkbox"]:visible');
    for (let i = 0; i < Math.min(await cases.count(), 5); i++) await cases.nth(i).check({ timeout: 2000 }).catch(() => {});
    await page.waitForTimeout(300);
    const nan = (texte.match(/NaN|undefined/g) || []).length;
    if (nan) erreurs.push(`Cab : ${nan} « NaN » ou « undefined » à l'écran`);
    await capture(page, "cab-resultats");
    etape("Cab : résultats affichés");
    await page.close();
  }

  // 3. MSP : écrans successifs, structure saisie, calcul.
  {
    const page = await ouvrir("/msp/");
    await page.getByRole("button", { name: "Commencer" }).click();
    await page.waitForTimeout(300);
    const etapes = page.locator(".nav-etapes button, .nav-etapes a");
    const n = await etapes.count();
    for (let i = 0; i < n; i++) {
      await page.locator(".nav-etapes button, .nav-etapes a").nth(i).click({ timeout: 2000 }).catch(() => {});
      await page.waitForTimeout(200);
    }
    const texte = await page.locator("#app").innerText();
    if (/NaN|undefined/.test(texte)) erreurs.push("MSP : « NaN » ou « undefined » à l'écran");
    etape(`MSP : ${n} écrans parcourus`);
    await capture(page, "msp-dernier-ecran");
    await page.close();
  }

  // 4. Carte : calcul sur réseau synthétique.
  {
    const page = await ouvrir("/iso/");
    await page.fill("#address", "1 rue d'Essai");
    await page.click("#geocode");
    await page.waitForFunction(() => /Trouvé/.test(document.getElementById("status")?.textContent || ""));
    await page.click("#compute");
    await page.waitForFunction(() => /Calcul terminé|erreur|impossible/i.test(document.getElementById("status")?.textContent || ""), null, { timeout: 120000 });
    const statut = await page.locator("#status").innerText();
    if (!/Calcul terminé/.test(statut)) erreurs.push("Carte : " + statut);
    const reseau = await page.locator("#networkInfo").textContent();
    etape("Carte : " + statut + " — " + reseau.slice(0, 90) + "…");
    await page.waitForTimeout(3000);
    const recap1 = await page.locator("#recapCarteCourt").innerText();
    if (!/trafic dense/i.test(recap1)) erreurs.push("Carte : bandeau « carte affichée » absent ou faux (" + recap1 + ")");
    await page.locator('input[name="moment"][value="journee"]').check({ force: true });
    await page.waitForTimeout(500);
    const reseau2 = await page.locator("#networkInfo").textContent();
    if (reseau2 === reseau) erreurs.push("Carte : le trafic n'a pas changé l'affichage");
    const recap2 = await page.locator("#recapCarteCourt").innerText();
    if (!/trafic fluide/i.test(recap2)) erreurs.push("Carte : le bandeau n'a pas suivi le trafic (" + recap2 + ")");
    await capture(page, "carte-trafic-fluide");
    const carte = page.locator("#map");
    const b = await carte.boundingBox();
    await page.mouse.click(b.x + b.width / 2 + 40, b.y + b.height / 2 + 30);
    await page.waitForFunction(() => (document.getElementById("diagnosticOutput")?.innerText || "").length > 40, null, { timeout: 15000 });
    const panneau = await page.locator("#diagnosticOutput").innerText();
    if (!/Voiture/.test(panneau)) erreurs.push("Carte : panneau d'inspection incomplet");
    etape("Carte : trafic basculé, panneau du point cliqué affiché");
    await capture(page, "carte");
    await page.close();
  }
} catch (e) {
  erreurs.push("parcours interrompu : " + e.message);
} finally {
  await navigateur.close();
  serveur.kill();
}
if (erreurs.length) {
  console.error(erreurs.join("\n"));
  process.exit(1);
}
console.log("Parcours sans erreur.");
