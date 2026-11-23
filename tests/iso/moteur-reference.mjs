// Moteur de référence de la carte, écrit sur des Map : plus lent mais simple
// à lire. Il n'est plus utilisé par le site (iso/js/moteur-csr.js fait le
// même calcul sur tableaux typés) ; il sert à vérifier, dans
// tests/iso-moteur.test.mjs, que le moteur rapide donne exactement les mêmes
// résultats, ordre compris. Les règles de coût (pente, sens, carrefours) ne
// sont pas recopiées : elles viennent des fonctions partagées de graph.js.
import { isEdgeUsable, coutsArete, penteArete, croisementComparable, delaiCarrefour, PASSES_LISSAGE_ALTITUDE } from "../../iso/js/graph.js";

/** Liste d'adjacence d'un mode : Map nœud → [{ to, cost, length, delay }]. */
export function buildAdjacency(graph, elevations, mode, nodeDegrees, nodeIncidentEdges, { urbain = false } = {}) {
  const adjacency = new Map();
  const junctionDelay = delaiCarrefour(mode);
  const couts = {};
  const addDirected = (from, to, cost, length, edge) => {
    if (!adjacency.has(from)) adjacency.set(from, []);
    let delay = 0;
    if ((nodeDegrees.get(to) || 0) >= 3 && croisementComparable(graph, edge, from, to, nodeIncidentEdges)) delay = junctionDelay;
    adjacency.get(from).push({ to, cost: cost + delay, length, delay });
  };
  for (const edge of graph.edges) {
    if (!isEdgeUsable(edge, mode)) continue;
    coutsArete(edge, penteArete(edge, elevations), mode, urbain, couts);
    if (!couts.backwardOnly) addDirected(edge.from, edge.to, couts.costForward, edge.length, edge);
    if (!couts.forwardOnly) addDirected(edge.to, edge.from, couts.costBackward, edge.length, edge);
  }
  return adjacency;
}

/** Graphe inverse (trajets vers l'adresse). */
export function transposeAdjacency(adjacency) {
  const inverse = new Map();
  for (const [from, voisins] of adjacency)
    for (const { to, cost, length, delay } of voisins) {
      if (!inverse.has(to)) inverse.set(to, []);
      inverse.get(to).push({ to: from, cost, length, delay });
    }
  return inverse;
}

class MinHeap {
  constructor() { this.items = []; }
  get size() { return this.items.length; }
  push(priority, value) {
    this.items.push([priority, value]);
    let i = this.items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.items[parent][0] <= this.items[i][0]) break;
      [this.items[parent], this.items[i]] = [this.items[i], this.items[parent]];
      i = parent;
    }
  }
  pop() {
    const top = this.items[0];
    const last = this.items.pop();
    if (this.items.length > 0) {
      this.items[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = 2 * i + 2;
        let smallest = i;
        if (l < this.items.length && this.items[l][0] < this.items[smallest][0]) smallest = l;
        if (r < this.items.length && this.items[r][0] < this.items[smallest][0]) smallest = r;
        if (smallest === i) break;
        [this.items[i], this.items[smallest]] = [this.items[smallest], this.items[i]];
        i = smallest;
      }
    }
    return top;
  }
}

/** Plus courts temps depuis originId, jusqu'à maxCost secondes. */
export function dijkstra(adjacency, originId, maxCost, distanceOut, delayOut) {
  const dist = new Map();
  const heap = new MinHeap();
  dist.set(originId, 0);
  distanceOut?.set(originId, 0);
  delayOut?.set(originId, 0);
  heap.push(0, originId);
  while (heap.size > 0) {
    const [d, u] = heap.pop();
    if (d > (dist.get(u) ?? Infinity)) continue;
    if (d > maxCost) continue;
    for (const { to, cost, length, delay } of adjacency.get(u) || []) {
      const nd = d + cost;
      if (nd > maxCost) continue;
      if (nd < (dist.get(to) ?? Infinity)) {
        dist.set(to, nd);
        distanceOut?.set(to, (distanceOut.get(u) ?? 0) + (length ?? 0));
        delayOut?.set(to, (delayOut.get(u) ?? 0) + (delay ?? 0));
        heap.push(nd, to);
      }
    }
  }
  return dist;
}

/** Temps selon le sens : départ, arrivée (graphe inverse) ou somme aller-retour. */
export function tempsSelonDirection(adjacency, origine, plafond, direction, distancesOut, delaysOut) {
  if (direction === "depart") return dijkstra(adjacency, origine, plafond, distancesOut, delaysOut);
  const inverse = transposeAdjacency(adjacency);
  if (direction === "arrivee") return dijkstra(inverse, origine, plafond, distancesOut, delaysOut);
  const dA = distancesOut ? new Map() : undefined, eA = delaysOut ? new Map() : undefined;
  const dR = distancesOut ? new Map() : undefined, eR = delaysOut ? new Map() : undefined;
  const aller = dijkstra(adjacency, origine, plafond, dA, eA);
  const retour = dijkstra(inverse, origine, plafond, dR, eR);
  const somme = new Map();
  for (const [n, t] of aller) {
    const r = retour.get(n);
    if (r === undefined) continue;
    somme.set(n, t + r);
    distancesOut?.set(n, (dA.get(n) ?? 0) + (dR.get(n) ?? 0));
    delaysOut?.set(n, (eA.get(n) ?? 0) + (eR.get(n) ?? 0));
  }
  return somme;
}

function voisinsNonOrientes(graph) {
  const voisins = new Map();
  for (const e of graph.edges) {
    if (!voisins.has(e.from)) voisins.set(e.from, []);
    if (!voisins.has(e.to)) voisins.set(e.to, []);
    voisins.get(e.from).push(e.to);
    voisins.get(e.to).push(e.from);
  }
  return voisins;
}

/** Lissage des altitudes : moyenne de chaque nœud et de ses voisins. */
export function lisserAltitudes(graph, elevations, passes = PASSES_LISSAGE_ALTITUDE) {
  const voisins = voisinsNonOrientes(graph);
  for (let p = 0; p < passes; p++) {
    const lissees = new Map();
    for (const [id, z] of elevations) {
      let somme = z, n = 1;
      for (const v of voisins.get(id) || []) {
        const zv = elevations.get(v);
        if (zv !== undefined) { somme += zv; n++; }
      }
      lissees.set(id, somme / n);
    }
    for (const [id, z] of lissees) elevations.set(id, z);
  }
}

/** Altitudes manquantes complétées par la moyenne des voisins connus. */
export function completerAltitudes(graph, elevations, passes = 6) {
  const voisins = voisinsNonOrientes(graph);
  let manquants = [...graph.nodeCoords.keys()].filter((id) => !elevations.has(id));
  for (let p = 0; p < passes && manquants.length; p++) {
    const ajouts = [];
    for (const id of manquants) {
      const zs = (voisins.get(id) || []).map((v) => elevations.get(v)).filter((z) => z !== undefined);
      if (zs.length) ajouts.push([id, zs.reduce((a, b) => a + b, 0) / zs.length]);
    }
    if (!ajouts.length) break;
    for (const [id, z] of ajouts) elevations.set(id, z);
    manquants = manquants.filter((id) => !elevations.has(id));
  }
  return manquants.length;
}

/** Nœuds atteignables depuis l'origine en ignorant modes et sens. */
export function checkRawConnectivity(graph, originNode) {
  const voisins = voisinsNonOrientes(graph);
  const visited = new Set([originNode]);
  const queue = [originNode];
  while (queue.length > 0) {
    const u = queue.shift();
    for (const to of voisins.get(u) || []) if (!visited.has(to)) { visited.add(to); queue.push(to); }
  }
  return { reachable: visited.size, total: graph.nodeCoords.size };
}
