// Vérification statique du site, sans navigateur ni réseau :
//  - liens internes et ressources des pages HTML ;
//  - imports JavaScript (statiques et dynamiques) ;
//  - syntaxe de chaque fichier JavaScript ;
//  - plan du site : toute page publique y figure, toute adresse existe ;
//  - en-tête de chaque page publique (langue, titre, description, adresse
//    canonique, un seul h1) ;
//  - politique de sécurité : aucun script ni style écrit dans les pages ;
//  - empreintes d'intégrité de Leaflet.
// Sortie non nulle si un défaut est trouvé.
import { readFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { join, dirname, resolve, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const HORS_SITE = new Set([".git", ".github", "node_modules", "tests", "outils", "docs"]);
const defauts = [];
const defaut = (fichier, message) => defauts.push(`${relative(RACINE, fichier)} : ${message}`);

function lister(dossier, ext, liste = []) {
  for (const nom of readdirSync(dossier)) {
    if (HORS_SITE.has(nom)) continue;
    const chemin = join(dossier, nom);
    if (statSync(chemin).isDirectory()) lister(chemin, ext, liste);
    else if (nom.endsWith(ext)) liste.push(chemin);
  }
  return liste;
}

function cible(depuis, url) {
  const propre = url.split("#")[0].split("?")[0];
  if (!propre) return null;
  let chemin = propre.startsWith("/") ? join(RACINE, propre) : resolve(dirname(depuis), propre);
  if (propre.endsWith("/") || (existsSync(chemin) && statSync(chemin).isDirectory())) chemin = join(chemin, "index.html");
  return chemin;
}
const externe = (url) => /^(https?:|mailto:|tel:|data:|blob:|javascript:|#)/i.test(url) || url.includes("${");

// --- Pages HTML ---------------------------------------------------------------
const pages = lister(RACINE, ".html");
const publiques = [];
for (const page of pages) {
  const html = readFileSync(page, "utf8");
  for (const [, url] of html.matchAll(/\s(?:href|src|srcset|content)="([^"]+)"/g)) {
    for (const morceau of url.split(",")) {
      const u = morceau.trim().split(/\s+/)[0];
      if (!u || externe(u) || !/^[./a-zA-Z0-9_-]/.test(u) || /\s/.test(u)) continue;
      if (!/\.[a-z0-9]{2,5}([?#].*)?$|\/$/i.test(u) && !u.startsWith("/")) continue; // texte libre (content="…")
      const c = cible(page, u);
      if (c && !existsSync(c)) defaut(page, `lien ou ressource introuvable : ${u}`);
    }
  }
  if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html.replace(/<script[^>]*type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/gi, ""))) defaut(page, "script écrit dans la page (bloqué par la CSP)");
  if (/<style[\s>]/i.test(html)) defaut(page, "balise <style> (bloquée par la CSP)");
  if (/\sstyle="/i.test(html)) defaut(page, "attribut style= (bloqué par la CSP ; utiliser data-style)");
  if (/\son[a-z]+="/i.test(html)) defaut(page, "gestionnaire d'événement dans le HTML (bloqué par la CSP)");
  const noindex = /<meta\s+name="robots"\s+content="[^"]*noindex/i.test(html);
  if (!noindex) {
    publiques.push(page);
    if (!/<html[^>]*\slang="fr"/i.test(html)) defaut(page, "langue fr absente");
    if (!/<title>[^<]{5,}<\/title>/i.test(html)) defaut(page, "titre absent");
    if (!/<meta\s+name="description"\s+content="[^"]{30,}"/i.test(html)) defaut(page, "description absente ou trop courte");
    if (!/<link\s+rel="canonical"\s+href="https:\/\/libco2\.fr\//i.test(html)) defaut(page, "adresse canonique absente");
    const h1 = (html.match(/<h1[\s>]/gi) || []).length;
    if (h1 !== 1) defaut(page, `${h1} titres h1 (un seul attendu)`);
  }
  // Empreintes d'intégrité (Leaflet).
  for (const [, src, attendu] of html.matchAll(/(?:src|href)="([^"]+)"[^>]*\sintegrity="([^"]+)"/g)) {
    const c = cible(page, src);
    if (!c || !existsSync(c)) continue;
    const [algo, valeur] = attendu.split("-");
    const calcule = createHash(algo).update(readFileSync(c)).digest("base64");
    if (calcule !== valeur) defaut(page, `empreinte d'intégrité fausse pour ${src} (le navigateur refusera le fichier)`);
  }
}

// --- JavaScript ---------------------------------------------------------------
for (const js of lister(RACINE, ".js").filter((f) => !f.includes(`${sep}vendor${sep}`))) {
  const code = readFileSync(js, "utf8");
  try {
    execFileSync(process.execPath, ["--check", js], { stdio: "pipe" });
  } catch (e) {
    defaut(js, "erreur de syntaxe\n" + String(e.stderr));
  }
  const imports = [...code.matchAll(/\bfrom\s+"([^"]+)"/g), ...code.matchAll(/\bimport\s*\(\s*"([^"]+)"\s*\)/g), ...code.matchAll(/^\s*import\s+"([^"]+)"/gm)];
  for (const [, chemin] of imports) {
    if (!chemin.startsWith(".")) continue;
    if (!existsSync(resolve(dirname(js), chemin))) defaut(js, `import introuvable : ${chemin}`);
  }
}

// --- Plan du site ---------------------------------------------------------------
const plan = readFileSync(join(RACINE, "sitemap.xml"), "utf8");
const adresses = [...plan.matchAll(/<loc>https:\/\/libco2\.fr\/([^<]*)<\/loc>/g)].map((m) => m[1]);
for (const a of adresses) {
  const c = cible(join(RACINE, "x"), "/" + a);
  if (!existsSync(c)) defaut(join(RACINE, "sitemap.xml"), `adresse sans page : /${a}`);
}
for (const page of publiques) {
  let adresse = relative(RACINE, page).split(sep).join("/");
  if (adresse.endsWith("index.html")) adresse = adresse.slice(0, -"index.html".length);
  if (!adresses.includes(adresse)) defaut(page, "page publique absente de sitemap.xml");
}
if (/<lastmod>/.test(plan)) {
  const sans = (plan.match(/<url>/g) || []).length - (plan.match(/<lastmod>/g) || []).length;
  if (sans) defaut(join(RACINE, "sitemap.xml"), `${sans} adresse(s) sans <lastmod>`);
}

if (defauts.length) {
  console.error(defauts.join("\n"));
  console.error(`\n${defauts.length} défaut(s).`);
  process.exit(1);
}
console.log(`Vérification : ${pages.length} pages, ${adresses.length} adresses du plan du site, aucun défaut.`);
