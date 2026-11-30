import { isActive } from "./subscriptions.js";

/**
 * Un lecteur peut ouvrir un titre si son abonnement est actif
 * et si l'éditeur a cédé les droits dans son pays.
 */
export function canRead(user, book, now = new Date()) {
  if (!user || !book) return { ok: false, reason: "introuvable" };
  if (!isActive(user.subscription, now)) return { ok: false, reason: "abonnement_inactif" };
  const allowed = book.countries.includes("*") || book.countries.includes(user.country);
  if (!allowed) return { ok: false, reason: "droits_pays" };
  return { ok: true };
}
