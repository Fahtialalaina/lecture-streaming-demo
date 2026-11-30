// Abonnements souscrits via l'opérateur mobile : jour, semaine ou mois.
export const PLANS = {
  daily: { label: "Jour", days: 1 },
  weekly: { label: "Semaine", days: 7 },
  monthly: { label: "Mois", days: 30 },
};

/** Date d'expiration en UTC, à partir de la date de souscription. */
export function expiresAt(subscription) {
  const plan = PLANS[subscription.plan];
  if (!plan) throw new Error(`Formule inconnue : ${subscription.plan}`);
  // L'abonnement court jusqu'à la fin de la dernière journée.
  const end = new Date(subscription.startedAt);
  end.setUTCDate(end.getUTCDate() + plan.days);
  end.setUTCHours(23, 59, 59, 999);
  return end;
}

export function isActive(subscription, now = new Date()) {
  if (!subscription || subscription.status !== "paid") return false;
  return expiresAt(subscription) > now;
}
