import { PLANS } from "./subscriptions.js";

// Codes promo des campagnes opérateur : jours offerts ajoutés à l'abonnement.
const CODES = {
  RENTREE26: { bonusDays: 7, plans: ["monthly"], until: "2026-12-31T23:59:59Z" },
  LECTURE3: { bonusDays: 3, plans: ["weekly", "monthly"], until: "2026-12-15T23:59:59Z" },
};

export function applyPromo(subscription, code, now = new Date()) {
  const promo = CODES[code?.trim().toUpperCase()];
  if (!promo) return { ok: false, reason: "code_inconnu" };
  if (new Date(promo.until) < now) return { ok: false, reason: "code_expire" };
  if (!promo.plans.includes(subscription.plan)) return { ok: false, reason: "formule_non_eligible" };
  if (subscription.promoUsed) return { ok: false, reason: "deja_utilise" };
  const days = PLANS[subscription.plan].days + promo.bonusDays;
  return { ok: true, subscription: { ...subscription, promoUsed: code, extraDays: promo.bonusDays, totalDays: days } };
}
