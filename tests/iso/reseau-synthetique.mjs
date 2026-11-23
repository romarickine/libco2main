// Faux services IGN pour les tests de la carte : réseau routier synthétique
// (grille déformée, natures et sens tirés au hasard, altitudes simulées)
// servi par un faux WFS, et fausse altimétrie. Graine paire : réseau
// « chaotique » (toutes natures) ; impaire : réseau réaliste.
export function installerFauxIGN(graineTxt, rayonM) {
  let graine = Number(graineTxt);
  const rnd = () => ((graine = (graine * 1103515245 + 12345) % 2147483648), graine / 2147483648);
  const LON0 = 2.347 + rnd() * 0.01, LAT0 = 48.859 + rnd() * 0.01;
  const mLat = 111320, mLon = 111320 * Math.cos((LAT0 * Math.PI) / 180);
  const R = rayonM + 400;
  const PAS = 60 + Math.floor(rnd() * 60);
  const K = Math.round(R / PAS);
  const chaos = Number(graineTxt) % 2 === 0;
  const naturesChaos = ["Route à 1 chaussée", "Route à 1 chaussée", "Route à 1 chaussée", "Route à 2 chaussées", "Rond-point", "Chemin", "Sentier", "Piste cyclable", "Route empierrée", "Escalier", "Bretelle", "Type autoroutier"];
  const sensChaos = ["Double sens", "Double sens", "Sens direct", "Sens inverse"];
  const naturesReal = [...Array(14).fill("Route à 1 chaussée"), "Route à 2 chaussées", "Route à 2 chaussées", "Rond-point", "Chemin", "Sentier", "Piste cyclable", "Route empierrée", "Escalier"];
  const sensReal = [...Array(8).fill("Double sens"), "Sens direct", "Sens inverse"];
  const natures = chaos ? naturesChaos : naturesReal;
  const sens = chaos ? sensChaos : sensReal;
  const pt = new Map();
  const P = (i, j) => {
    const k = i + "," + j;
    if (!pt.has(k)) pt.set(k, [LON0 + (i * PAS + (rnd() - 0.5) * PAS * 0.4) / mLon, LAT0 + (j * PAS + (rnd() - 0.5) * PAS * 0.4) / mLat, 30 + Math.sin(i / 7) * 25 + Math.cos(j / 5) * 15]);
    return pt.get(k);
  };
  const feats = [];
  let id = 0;
  for (let i = -K; i <= K; i++)
    for (let j = -K; j <= K; j++) {
      const voisins = [[1, 0], [0, 1]];
      if (rnd() < 0.15) voisins.push([1, 1]);
      for (const [di, dj] of voisins) {
        if (i + di > K || j + dj > K) continue;
        if (rnd() < 0.06) continue;
        const a = P(i, j), b = P(i + di, j + dj);
        const nf = natures[Math.floor(rnd() * natures.length)];
        const coords = [a.slice()];
        const nForme = Math.floor(rnd() * 3);
        for (let f = 1; f <= nForme; f++) {
          const t = f / (nForme + 1);
          coords.push([a[0] + (b[0] - a[0]) * t + (rnd() - 0.5) * 0.00008, a[1] + (b[1] - a[1]) * t + (rnd() - 0.5) * 0.00008, a[2] + (b[2] - a[2]) * t]);
        }
        coords.push(b.slice());
        for (const c of coords) if (rnd() < 0.05) c.length = 2;
        const v = rnd() < 0.2 ? null : [20, 30, 40, 50, 70, 90][Math.floor(rnd() * 6)];
        feats.push({
          type: "Feature",
          id: "f" + id,
          geometry: { type: "LineString", coordinates: coords },
          properties: {
            cleabs: "TR" + String(id++).padStart(8, "0"),
            nature: nf,
            sens_de_circulation: sens[Math.floor(rnd() * sens.length)],
            vitesse_moyenne_vl: v,
            acces_vehicule_leger: rnd() < 0.03 ? "Physiquement impossible" : "Libre",
            importance: rnd() < 0.2 ? null : String(1 + Math.floor(rnd() * 5)),
            prive: rnd() < 0.02,
          },
        });
      }
    }
  const bb = feats.map((f) => {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const [x, y] of f.geometry.coordinates) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
    return [a, b, c, d];
  });
  globalThis.fetch = async (url, opts) => {
    url = String(url);
    if (url.includes("/wfs/")) {
      const q = new URL(url).searchParams;
      const b = q.get("BBOX").split(",").map(Number);
      let out = [];
      if (Math.abs(b[0] - LAT0) < 2) {
        const [minLat, minLon, maxLat, maxLon] = b;
        out = feats.filter((f, k) => !(bb[k][2] < minLon || bb[k][0] > maxLon || bb[k][3] < minLat || bb[k][1] > maxLat));
      }
      const start = +q.get("startIndex"), count = +q.get("count");
      const body = JSON.stringify({ type: "FeatureCollection", numberMatched: out.length, features: out.slice(start, start + count) });
      return { ok: true, status: 200, text: async () => body, json: async () => JSON.parse(body), headers: new Map() };
    }
    if (url.includes("/altimetrie/")) {
      const body = JSON.parse(opts.body);
      const lons = String(body.lon).split("|").map(Number), lats = String(body.lat).split("|").map(Number);
      const r = JSON.stringify({ elevations: lons.map((x, k) => ({ z: 30 + Math.sin(x * 900) * 20 + Math.cos(lats[k] * 700) * 10 })) });
      return { ok: true, status: 200, text: async () => r, json: async () => JSON.parse(r) };
    }
    throw new Error("URL inattendue " + url);
  };
  const oLon = LON0 + (rnd() - 0.5) * 0.002, oLat = LAT0 + (rnd() - 0.5) * 0.002;
  return { LON0, LAT0, oLon, oLat, features: feats };
}
