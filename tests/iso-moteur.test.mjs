// Le moteur rapide de la carte (iso/js/moteur-csr.js) doit donner
// exactement les mêmes résultats que le moteur de référence sur Map
// (tests/iso/moteur-reference.mjs) : mêmes temps au bit près, même ordre de
// parcours, mêmes distances et pénalités de carrefour, mêmes altitudes.
// Réseaux synthétiques variés (graines paires : toutes natures et sens au
// hasard ; impaires : réseau réaliste).
import { test } from "node:test";
import assert from "node:assert/strict";
import { installerFauxIGN } from "./iso/reseau-synthetique.mjs";
import { parseIGNRoadsToGraph, computeNodeDegrees, computeNodeIncidentEdges, findNearestNode } from "../iso/js/graph.js";
import { preparerReseau, adjacenceCSR, tempsSelonDirectionCSR, versMap, connexiteBruteCSR } from "../iso/js/moteur-csr.js";
import { completerAltitudesCSR, lisserAltitudesCSR } from "../iso/js/altitudes-csr.js";
import * as ref from "./iso/moteur-reference.mjs";

const MODES = ["walk", "bike", "ebike", "car"];
const SENS = ["depart", "arrivee", "aller-retour"];
const memeMap = (a, b, quoi) => assert.deepStrictEqual([...a], [...b], quoi);

for (const graine of [11, 12, 13, 14, 15, 16]) {
  test(`Moteur rapide = moteur de référence (graine ${graine})`, () => {
    const { features, oLon, oLat } = installerFauxIGN(graine, 900 + (graine % 3) * 400);
    const graph = parseIGNRoadsToGraph({ features }, 8);
    const degres = computeNodeDegrees(graph);
    const incidents = computeNodeIncidentEdges(graph);

    // Altitudes : un quart des nœuds sans valeur, complétés puis lissés.
    const base = new Map(graph.nodeElev || []);
    let k = 0;
    for (const id of [...base.keys()]) if (k++ % 4 === 0) base.delete(id);
    const altRef = new Map(base), altCSR = new Map(base);
    assert.equal(completerAltitudesCSR(graph, altCSR), ref.completerAltitudes(graph, altRef), "altitudes restantes");
    memeMap(altCSR, altRef, "altitudes complétées");
    lisserAltitudesCSR(graph, altCSR, 2);
    ref.lisserAltitudes(graph, altRef, 2);
    memeMap(altCSR, altRef, "altitudes lissées");

    const origine = findNearestNode(graph, oLon, oLat);
    const prep = preparerReseau(graph, altRef, degres, incidents);
    const iOrigine = prep.idx.index.get(origine);
    const brute = connexiteBruteCSR(prep.idx, iOrigine);
    assert.deepStrictEqual(brute, ref.checkRawConnectivity(graph, origine), "connexité brute");

    for (const mode of MODES)
      for (const urbain of [false, true]) {
        const adjRef = ref.buildAdjacency(graph, altRef, mode, degres, incidents, { urbain });
        const adjCSR = adjacenceCSR(prep, mode, { urbain, details: true });
        for (const sens of SENS) {
          const quoi = `${mode} ${urbain ? "ville" : "hors ville"} ${sens}`;
          const dist = new Map(), delais = new Map();
          const tRef = ref.tempsSelonDirection(adjRef, origine, 1800, sens, dist, delais);
          const r = tempsSelonDirectionCSR(adjCSR, iOrigine, 1800, sens, true);
          memeMap(versMap(prep.idx.ids, r.ordre, r.temps), tRef, quoi + " : temps");
          memeMap(versMap(prep.idx.ids, r.ordre, r.distance), dist, quoi + " : distances");
          memeMap(versMap(prep.idx.ids, r.ordre, r.delai), delais, quoi + " : pénalités de carrefour");
        }
      }
  });
}
