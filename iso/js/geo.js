// SPDX-License-Identifier: EUPL-1.2
// Copyright (c) 2026 Lib&CO2 SASU — La carte du sans-voiture, licence EUPL 1.2 (voir iso/LICENCE.md).
// Distance à vol d'oiseau entre deux points.

/** Rayon moyen de la Terre (m), sphère de référence. */
export const EARTH_RADIUS = 6371000;

/**
 * Distance à vol d'oiseau entre deux points (formule de haversine, Terre
 * sphérique de rayon 6 371 km).
 * @param {number} lon1 @param {number} lat1 @param {number} lon2 @param {number} lat2  Degrés décimaux.
 * @returns {number} Mètres.
 */
export function haversineMeters(lon1, lat1, lon2, lat2) {
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return EARTH_RADIUS * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
