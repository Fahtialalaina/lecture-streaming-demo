import { test } from "node:test";
import assert from "node:assert/strict";
import { canRead } from "../src/access.js";
import { expiresAt } from "../src/subscriptions.js";
import { findBook } from "../src/catalog.js";

const now = new Date("2026-12-03T10:00:00Z");
const active = { plan: "weekly", status: "paid", startedAt: "2026-12-01T00:00:00Z" };

test("abonné actif dans un pays autorisé : accès", () => {
  assert.equal(canRead({ country: "SN", subscription: active }, findBook("b2"), now).ok, true);
});

test("abonnement expiré : refus", () => {
  const old = { plan: "daily", status: "paid", startedAt: "2026-11-01T00:00:00Z" };
  assert.equal(canRead({ country: "SN", subscription: old }, findBook("b2"), now).reason, "abonnement_inactif");
});

test("paiement non confirmé par l'opérateur : refus", () => {
  assert.equal(canRead({ country: "SN", subscription: { ...active, status: "pending" } }, findBook("b2"), now).ok, false);
});

test("pays sans droits éditeur : refus", () => {
  assert.equal(canRead({ country: "MG", subscription: active }, findBook("b2"), now).reason, "droits_pays");
});

test("formule semaine : expire 7 jours après la souscription", () => {
  assert.equal(expiresAt(active).toISOString(), "2026-12-08T00:00:00.000Z");
});
