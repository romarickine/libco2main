# libco2.fr — guide du développeur

Site statique : les fichiers du dépôt sont ceux qui sont servis, sans étape de construction. Node.js 22 ou plus sert uniquement aux outils de développement : tests, vérifications, serveur local. Aucune dépendance n'est à installer.

Les dossiers `tests/`, `outils/`, `docs/` et le fichier `package.json` sont dans le dépôt, mais `.htaccess` les rend introuvables en ligne.

Le manuel complet (architecture, contenu des dossiers, fonctionnement de chaque outil) est un document du projet Claude « Lib Et Co2 Outil » : « Manuel de libco2.fr ».

## Pages de présentation

- `index.html` (accueil), `confiance.html` (« Pourquoi nous faire confiance ») et `decouvrir/` (une page à partager par outil : `cab.html`, `msp.html`, `carte-sans-voiture.html`) partagent `assets/css/vitrine.css`.
- Charte, valeurs et interdits : `docs/DESIGN.md`. Contrôle avant livraison : aucun interdit sur ces pages.
- Images de partage (1200 × 630) : `assets/partage/`. Captures des outils : `assets/portfolio/`.
- L'accueil remplit la liste des métiers depuis `FAMILLES` (`assets/js/demarrage-bilan.js`) et envoie vers `cab/?metier=…&demarrer=1` : Cab ouvre alors directement l'étape 1 avec ce métier (`lireEntreeDirecte` dans `cab/js/main.js`). `cab/?demarrer=1` seul ouvre l'étape 1 avec les valeurs par défaut.
- Un nouvel article de blog qui présente un outil : ajouter un lien dans la section « Pour aller plus loin » de sa page `decouvrir/`.

## Commandes

| Commande | Rôle |
| --- | --- |
| `npm run serveur` | sert le site sur http://localhost:8000. Les modules ES6 ne fonctionnent pas en ouvrant un fichier par double-clic. |
| `npm run verifier` | vérifie liens internes, imports, syntaxe JavaScript, plan du site, en-têtes des pages publiques, absence de script ou de style écrit dans les pages (CSP) et empreintes d'intégrité de Leaflet. |
| `npm test` | lance les tests des calculs de Cab, MSP et de la carte (jeu rapide, environ 30 s) et les compare aux résultats de référence de `tests/references/`. |
| `npm run test:complet` | mêmes tests, plus les grands rayons de la carte (plusieurs minutes). |
| `npm run test:navigateur` | parcours dans Chromium (Playwright) : toutes les pages, Cab jusqu'aux résultats, écrans de MSP, calcul de la carte sur un réseau simulé. Accepte un dossier de captures en argument. |
| `npm run references` | réécrit les résultats de référence après un changement **voulu** de résultat. Relire ensuite `git diff tests/references/`. |
| `npm run controle` | `verifier` puis `test`. |

GitHub lance `verifier` et `test` à chaque envoi (`.github/workflows/controle.yml`). Le résultat s'affiche dans l'onglet Actions du dépôt.

## Règles

1. **Un seul exemplaire des données communes.** Facteurs d'émission, communes, zonage et plan d'action sont dans `shared/` et nulle part ailleurs.
2. **Toute valeur chiffrée est sourcée ou marquée estimée**, avec son raisonnement (`SOURCÉ` / `ESTIMÉ`).
3. **Calcul et affichage séparés.** Les modules de calcul ne touchent jamais à la page, et `stockage*.js` est le seul à lire ou écrire `localStorage`.
4. **CSP stricte.** Aucun `<script>` sans `src`, aucun `style="…"`, aucun `on…="…"` dans les pages. Un style calculé s'écrit `data-style="…"` (appliqué par `shared/js/styles-dynamiques.js`).
5. **Tout texte saisi ou reçu d'un service passe par `echapperHtml()`** avant d'être inséré en HTML.
6. **Les commentaires décrivent l'existant.** L'histoire d'un choix (date, décision, ancienne valeur) va dans le message de commit. Les anciens commentaires de ce type sont archivés dans `docs/HISTORIQUE.md`.
7. **Résultats identiques** pour toute réorganisation du code : `npm test` (et `npm run test:complet` pour la carte) doit passer sans réécrire les références.

## Modifier un facteur d'émission

1. Modifier la valeur dans `shared/js/data/facteurs-emission.js`, avec sa source.
2. `npm test` : les références de Cab et MSP changent. Vérifier que seuls les postes concernés bougent, puis lancer `npm run references`.
3. La page « Méthodologie » se met à jour seule : ses tableaux sont générés depuis ce fichier. Les notices Word se mettent à jour à part.
4. Noter le changement dans la section « Historique des révisions » de la méthodologie.

## Mettre en ligne

1. Enregistrer les changements dans git, avec un message qui dit quoi et pourquoi.
2. Envoyer sur GitHub (`romarickine/libco2main`, branche `main`).
3. Dans l'espace client OVH, lancer « Déployer Git ».
4. Après un changement de la carte (`iso/js/`), mettre à jour la copie de l'outil privé en lots. Il réutilise `calcul-carte.js` et `export-image.js`, et a besoin de tous les fichiers de `iso/js/`.

Leaflet : `iso/index.html` vérifie l'empreinte de `leaflet.js` et `leaflet.css`. Un fichier modifié, même ses fins de ligne, est refusé par le navigateur. `npm run verifier` le signale.
