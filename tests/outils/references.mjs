// Résultats de référence des tests : comparaison au caractère près.
// MAJ_REFERENCES=1 (npm run references) réécrit les fichiers de référence
// au lieu de comparer ; relire ensuite le diff git de tests/references/.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const DOSSIER = fileURLToPath(new URL("../references/", import.meta.url));

/** Compare `valeur` (sérialisée en JSON) à la référence `nom`, ou l'écrit. */
export function verifierReference(nom, valeur) {
  const chemin = DOSSIER + nom + ".json";
  const texte = JSON.stringify(valeur, null, 1) + "\n";
  if (process.env.MAJ_REFERENCES === "1" || !existsSync(chemin)) {
    writeFileSync(chemin, texte);
    return;
  }
  const attendu = readFileSync(chemin, "utf8");
  if (texte !== attendu) {
    const a = JSON.parse(attendu), b = JSON.parse(texte);
    assert.deepStrictEqual(b, a, `Résultat différent de la référence ${nom}.json`);
    assert.equal(texte, attendu, `Référence ${nom}.json : mêmes valeurs mais écriture différente`);
  }
}

/** Générateur pseudo-aléatoire reproductible (congruence linéaire). */
export function aleatoire(graine) {
  let g = graine >>> 0;
  return () => ((g = (Math.imul(g, 1103515245) + 12345) >>> 0), g / 4294967296);
}
export const choisir = (rnd, liste) => liste[Math.floor(rnd() * liste.length)];
