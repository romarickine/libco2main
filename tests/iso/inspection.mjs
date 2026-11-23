// Panneau « temps jusqu'à ce point » sur un réseau synthétique : HTML produit
// pour 12 points, dans les trois sens. Lancé à part par tests/iso.test.mjs.
import { createHash } from "node:crypto";
import { installerFauxIGN } from "./reseau-synthetique.mjs";
globalThis.document = { hidden: true };
const { oLon, oLat } = installerFauxIGN(3, 2500);
const { computeIsochronesNetwork } = await import("../../iso/js/isochrones.js");
const { inspecterPoint } = await import("../../iso/js/inspection.js");
const { htmlInspection } = await import("../../iso/js/ui-inspection.js");
const sortie = {};
for (const direction of ["depart", "arrivee", "aller-retour"]) {
  const c = await computeIsochronesNetwork({ lon: oLon, lat: oLat, networkRadiusMeters: 2500, direction, onProgress: () => {} });
  const h = createHash("sha256");
  for (let i = 0; i < 12; i++) {
    const lon = oLon + Math.cos(i) * 0.004 * (1 + (i % 3)), lat = oLat + Math.sin(i) * 0.003 * (1 + (i % 3));
    const info = inspecterPoint(c.diagnostics, lon, lat);
    h.update(htmlInspection(info, { lon: oLon, lat: oLat, direction, delayCarApplied: c.delayCarApplied }));
  }
  sortie[direction] = h.digest("hex").slice(0, 16);
}
console.log(JSON.stringify(sortie));
