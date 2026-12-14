---
version: 1
name: libco2-vitrine
description: Charte des pages de présentation de libco2.fr (accueil, Pourquoi nous faire confiance, pages Découvrir) et règles visuelles communes aux outils.
colors:
  fond: "#ffffff"
  bande: "#f4f6f3"
  encre: "#1b2b26"
  texte: "#3e4a45"
  discret: "#5c665f"
  ligne: "#e3e7e3"
  accent: "#2e673e"        # vert du logo : action principale et liens, rien d'autre
  accent-survol: "#1f4a2c"
  accent-msp: "#0071c1"    # remplace l'accent sur les pages MSP uniquement
  accent-msp-survol: "#005490"
typography:
  famille: "Inter (fichier variable hébergé sur le site), polices système en repli"
  texte: { taille: 17px, interligne: 1.6, graisse: 400 }
  petit: { taille: 15px, interligne: 1.5, graisse: 400 }
  h1: { taille: 44px, mobile: 32px, interligne: 1.1, graisse: 700 }
  h2: { taille: 30px, mobile: 26px, interligne: 1.2, graisse: 700 }
  h3: { taille: 20px, interligne: 1.3, graisse: 700 }
  boutons-et-libelles: { graisse: 600 }
rounded:
  tout: 4px                # boutons, champs, cadres, captures
spacing:
  colonne-lecture: 68ch
  conteneur: 1120px
  entre-sections: 80px     # 56px sous 680px de large
  dans-un-bloc: 24px
motion:
  seule-transition: "couleur de fond et de texte, 0,15 s"
---

# Overview

Idée directrice : **une fiche de mesure**. On entre un métier, on obtient un chiffre par acte. La page commence donc par le premier champ du bilan, pas par une affiche. Les autres contenus sont lus comme un document : texte aligné à gauche, listes et tableaux de vraie longueur, captures d'écran réelles.

Références relevées le 14/12/2026 :
- *Nos Gestes Climat* (ADEME) : le titre annonce le calcul, la crédibilité arrive plus bas dans un bloc « données ADEME / libre et documenté ». Repris : le calcul d'abord, la preuve ensuite. Non repris : l'illustration de personnage, les cartes à icône.
- *Système de design de l'État* : échelle typographique (texte 16 px / 24, h1 40 px, h2 32 px, h3 28 px ; mobile h1 32 px). Repris : l'ordre de grandeur des tailles. Non repris : la police Marianne et les couleurs de l'État, réservées aux sites publics (risque de confusion avec un service public).

Observé (avant cette charte, mesuré sur libco2.fr le 01/12/2026) : héros vert centré avec texte court au-dessus du titre, deux boutons, capture flottante avec ombre floue de 60 px ; rangée « 8 min / 100+ / 0 € » ; grille de 3 cartes identiques puis de 4 cartes ; rayons de 16 à 24 px, boutons en pilule ; 4 graisses.

# Colors

Un seul accent par page. Vert du logo pour l'accueil, Cab, la carte et le blog ; bleu du logo pour MSP. L'accent ne sert qu'à l'action principale et aux liens. Les fonds teintés restent neutres (bande gris-vert). Aucun dégradé.

# Typography

Une famille (Inter), trois graisses : 400 texte, 600 boutons et libellés, 700 titres. Texte courant à 17 px minimum sur les pages de présentation. Les chiffres alignés en tableau utilisent `font-variant-numeric: tabular-nums`. Pas de petites capitales espacées, pas de mot coloré ni en italique dans un titre.

# Layout

Colonne de lecture de 68 caractères au plus, alignée à gauche. Une page de présentation se lit de haut en bas : ce que fait l'outil, pour qui, ce qu'on obtient, comment c'est calculé, d'où viennent les chiffres, limites, puis l'action. Les grilles servent à aligner des informations de même nature (tableau), pas à faire des rangées de cartes.

# Elevation & Depth

Aucune ombre. Les cadres et captures ont une bordure de 1 px identique sur les quatre côtés, jamais de liseré coloré sur un seul côté.

# Shapes

Rayon unique de 4 px pour boutons, champs, cadres et captures. Pas de pilule.

# Motion

Rien n'apparaît en fondu, rien ne glisse. Seule la couleur change au survol (0,15 s). `prefers-reduced-motion` est respecté par le socle.

# Voice & Content Strategy

Phrases courtes, vocabulaire du métier (cabinet, séance, patientèle). Chaque chiffre affiché vient d'une source citée sur la page ou dans la page « Pourquoi nous faire confiance ». Pas de chiffre rond décoratif, pas de « + » marketing, pas de témoignage inventé.

# Components

- Bouton principal : fond accent, texte blanc, 600, 15 px, 12 × 20 px de marge, rayon 4 px. Un seul par écran visible.
- Bouton secondaire : fond blanc, bordure 1 px accent, texte accent.
- Champ et liste déroulante : hauteur 48 px, bordure 1 px `#8a958f`, rayon 4 px, texte 17 px.
- Cadre : fond blanc ou bande, bordure 1 px ligne, rayon 4 px, marge intérieure 24 px.
- Tableau : lignes séparées par un filet de 1 px, pas de zébrure.
- Capture : image réelle de l'outil, bordure 1 px, rayon 4 px, sans ombre.

# Visuels des pages de présentation

Moins de texte, plus de visuels. Chaque bloc d'information prend la forme qui correspond à sa nature :
- **une méthode** (étapes qui s'enchaînent) → diagramme en boîtes numérotées reliées par une flèche (`.flux`, HTML) ; vertical sous 860 px ;
- **une liste** → liste à icônes : une icône au trait dessinée pour chaque élément (`outils/visuels/icones.py`, grille 24, trait 1,75, couleur de l'accent), le titre et une phrase de commentaire ; filet en haut de chaque élément, ni cadre, ni pastille, ni cercle de couleur derrière l'icône. Les bulles sont abandonnées (décision du porteur du 14/12/2026 : effet bas de gamme) ; une liste qui porte des valeurs devient un histogramme ;
- **des valeurs nombreuses** → histogramme (colonnes de 22 px, coin de 4 px côté valeur, 2 px d'écart, grille fine, légende au-dessus dès deux séries) ; défilable sous 680 px ;
- **un seul chiffre** → chiffre mis en avant, avec sa source juste dessous.

Chaque graphique a un tableau des valeurs (« Voir les valeurs ») ou une liste lue par les lecteurs d'écran, et une infobulle par marque (`<title>`). Le générateur est `outils/visuels/visuels.py` avec ses icônes `outils/visuels/icones.py` (Python, hors ligne) ; les SVG produits sont écrits dans les pages, sans script.

Couleurs de données (palette vérifiée : clarté, chroma, séparation pour les daltonismes, contraste) : vert `#2e7d46` (le vert du logo `#2e673e` est trop terne pour colorer une donnée), bleu `#0071c1` en seconde série. Le texte des graphiques reste dans les couleurs de texte, jamais dans la couleur d'une série.

# Do's and Don'ts

À faire :
- Commencer par l'action ou le fait principal.
- Montrer de vraies captures et de vrais chiffres sourcés.
- Vérifier contraste ≥ 4,5:1, cibles ≥ 24 px, rendu à 1440 px et 390 px.

Interdits (contrôle avant livraison, rechercher dans le CSS et le HTML des pages de présentation) :
- icône générique d'une bibliothèque, icône sans élément de liste à illustrer, icône dans une pastille de couleur, emojis comme icônes ; bulles ;
- `backdrop-filter`, dégradés, `box-shadow` floue ;
- `border-radius` supérieur à 4 px (sauf cercles 50 %) ;
- texte court ou étiquette au-dessus d'un titre, pastille au-dessus du titre ;
- héros centré à deux boutons et capture flottante ;
- rangée de chiffres clés décoratifs, grille de cartes identiques ;
- animation d'apparition (`@keyframes`, `animation`) ;
- fond crème, police serif de titre, mot en italique, étiquettes en police mono.

Seuil : 0 interdit sur une page de présentation. Un seul trouvé = page à reprendre.
