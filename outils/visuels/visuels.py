"""Génère les visuels SVG / HTML des pages decouvrir/ (diagramme en boîtes,
graphe à bulles, histogramme groupé). Sortie : fragments HTML à insérer."""
import math, html

def esc(s): return html.escape(s, quote=True)

# ---------------------------------------------------------------- boîtes
def flux(etapes, label):
    """etapes : liste de (titre, détail). Diagramme en boîtes reliées par des
    flèches (HTML + CSS : texte net et réagencement vertical sur mobile)."""
    li = "\n".join(
        f'          <li><span class="flux-titre">{esc(t)}</span><span class="flux-detail">{esc(d)}</span></li>'
        for t, d in etapes)
    return f'''        <ol class="flux" aria-label="{esc(label)}">
{li}
        </ol>'''

# ---------------------------------------------------------------- bulles
def _pack(radii, ecart=4):
    """Empilement glouton de cercles (le plus grand au centre), déterministe."""
    pos = []
    for i, r in enumerate(radii):
        if i == 0:
            pos.append((0.0, 0.0, r)); continue
        cands = []
        for (x1, y1, r1) in pos:
            for k in range(72):
                a = 2 * math.pi * k / 72
                d = r1 + r + ecart
                cands.append((x1 + d * math.cos(a), y1 + d * math.sin(a)))
        for a_i in range(len(pos)):
            for b_i in range(a_i + 1, len(pos)):
                (x1, y1, r1), (x2, y2, r2) = pos[a_i], pos[b_i]
                d1, d2 = r1 + r + ecart, r2 + r + ecart
                dx, dy = x2 - x1, y2 - y1; d = math.hypot(dx, dy)
                if d == 0 or d > d1 + d2 or d < abs(d1 - d2): continue
                a = (d1 * d1 - d2 * d2 + d * d) / (2 * d); h = math.sqrt(max(d1 * d1 - a * a, 0))
                xm, ym = x1 + a * dx / d, y1 + a * dy / d
                cands += [(xm + h * dy / d, ym - h * dx / d), (xm - h * dy / d, ym + h * dx / d)]
        best = None
        for (x, y) in cands:
            if all(math.hypot(x - px, y - py) >= pr + r + ecart - 0.01 for px, py, pr in pos):
                score = math.hypot(x * 0.8, y * 1.25)  # amas un peu plus large que haut
                if best is None or score < best[0]: best = (score, x, y)
        pos.append((best[1], best[2], r))
    return pos

def bulles_valeurs(items, titre, unite="%", rmax=62, case=128):
    """items : (libellé, valeur). Aire proportionnelle à la valeur ; une
    rangée triée par valeur décroissante, valeur et libellé sous chaque bulle
    (aucun trait de rappel, aucun croisement)."""
    items = sorted(items, key=lambda x: -x[1])
    vmax = items[0][1]
    cy = rmax + 6
    out = []
    for i, (lib, v) in enumerate(items):
        r = max(rmax * math.sqrt(v / vmax), 6)
        cx = case * i + case / 2
        val = f"{v:g}".replace(".", ",") + f" {unite}"
        ls = _lignes(lib, 15)
        ty = 2 * rmax + 40
        ts = "".join(f'<tspan x="{cx:.1f}" y="{ty + 24 + k * 19:.1f}">{esc(l)}</tspan>' for k, l in enumerate(ls))
        out.append(f'<g><title>{esc(lib)} : {esc(val)}</title>'
                   f'<circle class="bulle-donnee" cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}"/>'
                   f'<text class="bulle-val" x="{cx:.1f}" y="{ty:.1f}" text-anchor="middle">{esc(val)}</text>'
                   f'<text class="bulle-lib" text-anchor="middle">{ts}</text></g>')
    W = case * len(items); H = 2 * rmax + 40 + 24 + 3 * 19
    # Variante étroite (mobile) : une bulle par ligne, valeur et libellé à droite.
    re_, ligne = 34, 0
    etroit = []
    y = 0
    for lib, v in items:
        r = max(re_ * math.sqrt(v / vmax), 5)
        hl = max(2 * r, 30) + 10
        cy2 = y + hl / 2
        val = f"{v:g}".replace(".", ",") + f" {unite}"
        etroit.append(f'<g><circle class="bulle-donnee" cx="{re_ + 2}" cy="{cy2:.1f}" r="{r:.1f}"/>'
                      f'<text class="bulle-lib" x="{2 * re_ + 16}" y="{cy2 + 6:.1f}"><tspan class="bulle-val">{esc(val)}</tspan> {esc(lib)}</text></g>')
        y += hl
    svg_etroit = f'<svg class="graphe graphe-etroit" viewBox="0 0 360 {y:.0f}" role="img" aria-label="{esc(titre)}">{"".join(etroit)}</svg>'
    table = "".join(f"<tr><th scope=\"row\">{esc(l)}</th><td>{f'{v:g}'.replace('.', ',')} {unite}</td></tr>" for l, v in items)
    return f'''        <figure class="visuel">
          <svg class="graphe graphe-large" viewBox="0 0 {W:.0f} {H:.0f}" role="img" aria-label="{esc(titre)}">
            {"".join(out)}
          </svg>
          {svg_etroit}
          <details class="donnees"><summary>Voir les valeurs</summary><table class="tableau"><tbody>{table}</tbody></table></details>
        </figure>'''

def _lignes(texte, max_car=13):
    mots, lignes, cur = texte.split(), [], ""
    for m in mots:
        if cur and len(cur) + 1 + len(m) > max_car: lignes.append(cur); cur = m
        else: cur = (cur + " " + m).strip()
    lignes.append(cur); return lignes

def _nid(items, r, par_ligne, classe):
    ecart = 8; dx = 2 * r + ecart; dy = dx * math.sqrt(3) / 2
    cells = []
    for i, lib in enumerate(items):
        ligne, col = divmod(i, par_ligne)
        decal = dx / 2 if ligne % 2 else 0
        cells.append((r + 4 + col * dx + decal, r + 4 + ligne * dy, lib))
    W = max(x for x, _, _ in cells) + r + 4; H = max(y for _, y, _ in cells) + r + 4
    out = []
    for x, y, lib in cells:
        ls = _lignes(lib)
        y1 = y - (len(ls) - 1) * 9.5 + 5
        ts = "".join(f'<tspan x="{x:.1f}" y="{y1 + k * 19:.1f}">{esc(l)}</tspan>' for k, l in enumerate(ls))
        out.append(f'<g><circle class="bulle-liste" cx="{x:.1f}" cy="{y:.1f}" r="{r}"/><text class="bulle-texte" text-anchor="middle">{ts}</text></g>')
    return f'<svg class="graphe {classe}" viewBox="0 0 {W:.0f} {H:.0f}" aria-hidden="true">{"".join(out)}</svg>'

def bulles_liste(items, titre, r=66, par_ligne=4):
    """items : libellés (liste sans valeur). Bulles de même taille en nid
    d'abeille ; variante à deux bulles par rangée pour les écrans étroits.
    La liste est aussi écrite en texte pour les lecteurs d'écran."""
    items_html = "".join(f"<li>{esc(l)}</li>" for l in items)
    return f'''        <figure class="visuel visuel-bulles">
          {_nid(items, r, par_ligne, "graphe-large")}
          {_nid(items, 70, 2, "graphe-etroit")}
          <figcaption class="visuellement-cache">{esc(titre)}</figcaption>
          <ul class="visuellement-cache">{items_html}</ul>
        </figure>'''

# ---------------------------------------------------------------- histogramme
def histogramme_groupe(categories, series, titre, unite, ymax, pas_y, x_titre):
    """series : [(nom, classe_css, [valeurs])]. Colonnes groupées, 22 px,
    2 px d'écart dans un groupe, coin arrondi de 4 px côté valeur."""
    W, H = 640, 336; g, d, h, b = 48, 12, 32, 52
    pw, ph = W - g - d, H - h - b
    n = len(categories); bande = pw / n; bw = 22; gap = 2
    def Y(v): return h + ph * (1 - v / ymax)
    out = []
    v = 0
    while v <= ymax + 1e-9:
        y = Y(v)
        out.append(f'<line class="grille" x1="{g}" x2="{W - d}" y1="{y:.1f}" y2="{y:.1f}"/>'
                   f'<text class="axe" x="{g - 8}" y="{y + 4:.1f}" text-anchor="end">{v:g}</text>')
        v += pas_y
    out.append(f'<text class="axe" x="{g - 40}" y="14">{esc(unite)}</text>')
    tot = len(series) * bw + (len(series) - 1) * gap
    for i, c in enumerate(categories):
        x0 = g + bande * i + (bande - tot) / 2
        for k, (nom, cls, vals) in enumerate(series):
            val = vals[i]; x = x0 + k * (bw + gap); y = Y(val); hh = H - b - y; rr = min(4, hh)
            path = (f"M{x:.1f},{H - b} V{y + rr:.1f} Q{x:.1f},{y:.1f} {x + rr:.1f},{y:.1f} "
                    f"H{x + bw - rr:.1f} Q{x + bw:.1f},{y:.1f} {x + bw:.1f},{y + rr:.1f} V{H - b} Z")
            vt = f"{val:g}".replace(".", ",")
            out.append(f'<path class="{cls}" d="{path}"><title>{esc(nom)}, pente {esc(c)} : {vt} {esc(unite)}</title></path>')
        out.append(f'<text class="axe" x="{g + bande * i + bande / 2:.1f}" y="{H - b + 20}" text-anchor="middle">{esc(c)}</text>')
    out.append(f'<line class="base" x1="{g}" x2="{W - d}" y1="{H - b}" y2="{H - b}"/>')
    out.append(f'<text class="axe" x="{g + pw / 2:.1f}" y="{H - 10}" text-anchor="middle">{esc(x_titre)}</text>')
    leg = "".join(f'<span><i class="pastille-{cls}"></i>{esc(nom)}</span>' for nom, cls, _ in series)
    entetes = "".join(f"<th scope=\"col\">{esc(nom)}</th>" for nom, _, _ in series)
    lignes = "".join("<tr><th scope=\"row\">" + esc(c) + "</th>" + "".join(
        "<td>" + f"{s[2][i]:g}".replace(".", ",") + "</td>" for s in series) + "</tr>" for i, c in enumerate(categories))
    return f'''        <figure class="visuel">
          <p class="legende-graphe">{leg}</p>
          <svg class="graphe graphe-histo" viewBox="0 0 {W} {H}" role="img" aria-label="{esc(titre)}">
            {"".join(out)}
          </svg>
          <details class="donnees"><summary>Voir les valeurs</summary><table class="tableau"><thead><tr><th scope="col">{esc(x_titre)}</th>{entetes}</tr></thead><tbody>{lignes}</tbody></table></details>
        </figure>'''


# ---------------------------------------------------------------- liste à icônes (remplace les bulles, 14/12/2026)
from icones import ICONES


def liste_icones(items, titre):
    """items : (icône, titre, commentaire). Icône au trait dessinée pour l'élément, titre et une phrase ; ni
    pastille ni cadre (demande du porteur : les bulles faisaient bas de gamme)."""
    lis = []
    for cle, t, c in items:
        svg = ("<svg class=\"icone-liste\" viewBox=\"0 0 24 24\" aria-hidden=\"true\">"
               + "".join(ICONES[cle]) + "</svg>")
        lis.append(f"          <li>{svg}\n            <div><h3>{esc(t)}</h3><p>{esc(c)}</p></div></li>")
    return (f'        <ul class="liste-icones" aria-label="{esc(titre)}">\n' + "\n".join(lis) + "\n        </ul>")


def barres(items, titre, unite="%"):
    """Barres horizontales d'une série, valeur au bout ; tableau des valeurs dessous."""
    pas, hb, g, W = 36, 20, 250, 680
    vmax = max(v for _, v in items); utile = W - g - 60; H = pas * len(items) + 6
    out = []
    for i, (lib, v) in enumerate(items):
        y = 4 + i * pas; w = max(utile * v / vmax, 3); val = f"{v:g}".replace(".", ",") + f" {unite}"
        out.append(f'<g><title>{esc(lib)} : {esc(val)}</title>'
                   f'<text class="axe-lib" x="{g - 12}" y="{y + 15}" text-anchor="end">{esc(lib)}</text>'
                   f'<rect class="barre-velo" x="{g}" y="{y}" width="{w:.1f}" height="{hb}" rx="3"/>'
                   f'<text class="bulle-val" x="{g + w + 8:.1f}" y="{y + 15}">{esc(val)}</text></g>')
    table = "".join(f"<tr><th scope=\"row\">{esc(l)}</th><td>{f'{v:g}'.replace('.', ',')} {unite}</td></tr>"
                    for l, v in items)
    return f'''        <figure class="visuel">
          <svg class="graphe graphe-barres" viewBox="0 0 {W} {H}" role="img" aria-label="{esc(titre)}">
            {"".join(out)}
          </svg>
          <details class="donnees"><summary>Voir les valeurs</summary><table class="tableau"><tbody>{table}</tbody></table></details>
        </figure>'''
