// © 2026 Lib&CO2 SASU — tous droits réservés. Reproduction, modification ou redistribution du code interdites sans accord écrit préalable.
/**
 * format.js — affichage des nombres à la française, commun à Cab et MSP.
 */

/**
 * Nombre formaté en français (espace des milliers, virgule décimale), avec
 * exactement `decimales` chiffres après la virgule.
 * @param {number} n
 * @param {number} [decimales]
 * @param {string} [vide]  Texte rendu si la valeur manque (null, undefined,
 *   NaN) ; sans lui, la valeur est formatée telle quelle.
 * @returns {string}
 */
export function formatNombre(n, decimales = 0, vide) {
  if (vide !== undefined && (n == null || Number.isNaN(n))) return vide;
  return Number(n).toLocaleString("fr-FR", { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
}
