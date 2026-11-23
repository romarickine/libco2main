// Calcule une carte sur un réseau synthétique et imprime l'empreinte SHA-256
// de tout le résultat (zones, compteurs, temps voiture et des modes, ordre
// compris). Lancé dans un processus à part par tests/iso.test.mjs : les
// mémoires du module (réseau gardé, caches) ne passent pas d'un cas à l'autre.
// usage : node empreinte.mjs <graine> <sens[,sens…]> <ilots 0|1> <rayon m | carte> [pointe|journee]
import { createHash } from "node:crypto";
import { installerFauxIGN } from "./reseau-synthetique.mjs";
globalThis.document = { hidden: true };
const [graine, sensListe, ilotsTxt, rayonTxt, moment = "pointe"] = process.argv.slice(2);
const CARTE = rayonTxt === "carte";
const { LON0, LAT0, oLon, oLat } = installerFauxIGN(graine, CARTE ? 15000 : Number(rayonTxt));
const { computeIsochronesNetwork } = await import("../../iso/js/isochrones.js");
const { calculerCarte } = await import("../../iso/js/calcul-carte.js");
const ser = (m) => JSON.stringify([...m]);
const sortie = [];
for (const sens of sensListe.split(",")) {
  const ilots = ilotsTxt === "1" ? undefined : false;
  const c = CARTE
    ? (await calculerCarte({ lon: LON0, lat: LAT0, direction: sens, moment, ilots })).computation
    : await computeIsochronesNetwork({ lon: oLon, lat: oLat, networkRadiusMeters: Number(rayonTxt), direction: sens, moment, ilots, onProgress: () => {} });
  const h = createHash("sha256");
  h.update(JSON.stringify(c.results));
  h.update(JSON.stringify([c.nodeCount, c.edgeCount, c.rawConnectivity, c.urbanContext, c.parkingLisiere, c.facteurCongestion, c.partReseauUrbain]));
  const d = c.diagnostics;
  h.update(ser(d.carTimes)); h.update(ser(d.carDistances)); h.update(ser(d.carJunctionDelays));
  for (const k of Object.keys(d.modeTimesByKey)) h.update(ser(d.modeTimesByKey[k]));
  { const ci = d.carIndex; h.update(JSON.stringify(ci.emprise ?? null) + (ci.buckets ? ci.buckets.size : ci.size)); }
  sortie.push(sens + ":" + h.digest("hex").slice(0, 16));
}
console.log(sortie.join(" "));
