// SPDX-License-Identifier: EUPL-1.2
// Copyright (c) 2026 Lib&CO2 SASU — La carte du sans-voiture, licence EUPL 1.2 (voir iso/LICENCE.md).
// ==========================================================================
// Altitudes des nœuds sur tableaux : complément des valeurs manquantes par
// les voisins, puis lissage le long du réseau (mêmes résultats que le moteur
// de référence des tests).
// ==========================================================================
import { PASSES_LISSAGE_ALTITUDE } from "./graph.js";
import { indexerGraphe } from "./moteur-csr.js";

/**
 * Voisins de chaque nœud le long des tronçons, sans tenir compte du sens, dans
 * le même ordre que les listes construites par completerAltitudes et
 * lisserAltitudes (moteur de référence). Gardé sur l'index (calculé une fois).
 */
function voisinsNonOrientes(idx) {
  if (idx.voisins) return idx.voisins;
  const { n, m, de, vers } = idx;
  const debut = new Int32Array(n + 1);
  for (let e = 0; e < m; e++) {
    debut[de[e] + 1]++;
    debut[vers[e] + 1]++;
  }
  for (let i = 0; i < n; i++) debut[i + 1] += debut[i];
  const pos = debut.slice(0, n);
  const voisin = new Int32Array(2 * m);
  for (let e = 0; e < m; e++) {
    voisin[pos[de[e]]++] = vers[e];
    voisin[pos[vers[e]]++] = de[e];
  }
  idx.voisins = { debut, voisin };
  return idx.voisins;
}

/**
 * Même calcul que completerAltitudes (moteur de référence), sur tableaux : altitudes
 * manquantes complétées par la moyenne des voisins connus, en quelques passes.
 * Modifie `elevations` en place (mêmes valeurs, ajoutées dans le même ordre).
 * @returns {number} Nombre de nœuds encore sans altitude.
 */
export function completerAltitudesCSR(graph, elevations, passes = 6) {
  const idx = indexerGraphe(graph);
  const { debut, voisin } = voisinsNonOrientes(idx);
  const z = new Float64Array(idx.n);
  const connu = new Uint8Array(idx.n);
  for (let i = 0; i < idx.n; i++) {
    const v = elevations.get(idx.ids[i]);
    if (v !== undefined) {
      z[i] = v;
      connu[i] = 1;
    }
  }
  let manquants = [];
  for (let i = 0; i < idx.n; i++) if (!connu[i]) manquants.push(i);
  for (let p = 0; p < passes && manquants.length; p++) {
    const ajoutsI = [];
    const ajoutsZ = [];
    for (const i of manquants) {
      let somme = 0,
        nb = 0;
      for (let k = debut[i]; k < debut[i + 1]; k++) {
        const v = voisin[k];
        if (connu[v]) {
          somme += z[v];
          nb++;
        }
      }
      if (nb) {
        ajoutsI.push(i);
        ajoutsZ.push(somme / nb);
      }
    }
    if (!ajoutsI.length) break;
    for (let a = 0; a < ajoutsI.length; a++) {
      const i = ajoutsI[a];
      z[i] = ajoutsZ[a];
      connu[i] = 1;
      elevations.set(idx.ids[i], ajoutsZ[a]);
    }
    manquants = manquants.filter((i) => !connu[i]);
  }
  return manquants.length;
}

/**
 * Même calcul que lisserAltitudes (moteur de référence), sur tableaux : chaque nœud
 * prend la moyenne de sa propre altitude et de celles de ses voisins.
 * Modifie `elevations` en place (mêmes valeurs).
 */
export function lisserAltitudesCSR(graph, elevations, passes = PASSES_LISSAGE_ALTITUDE) {
  const idx = indexerGraphe(graph);
  const { debut, voisin } = voisinsNonOrientes(idx);
  const z = new Float64Array(idx.n);
  const connu = new Uint8Array(idx.n);
  for (let i = 0; i < idx.n; i++) {
    const v = elevations.get(idx.ids[i]);
    if (v !== undefined) {
      z[i] = v;
      connu[i] = 1;
    }
  }
  const lisse = new Float64Array(idx.n);
  for (let p = 0; p < passes; p++) {
    for (let i = 0; i < idx.n; i++) {
      if (!connu[i]) continue;
      let somme = z[i],
        nb = 1;
      for (let k = debut[i]; k < debut[i + 1]; k++) {
        const v = voisin[k];
        if (connu[v]) {
          somme += z[v];
          nb++;
        }
      }
      lisse[i] = somme / nb;
    }
    for (let i = 0; i < idx.n; i++) if (connu[i]) z[i] = lisse[i];
  }
  for (let i = 0; i < idx.n; i++) if (connu[i]) elevations.set(idx.ids[i], z[i]);
}
