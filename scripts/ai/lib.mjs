// Couche unique d'appel au modèle : un seul endroit pour changer de fournisseur ou de modèle.
import { execSync } from "node:child_process";
import { appendFileSync, readFileSync, existsSync } from "node:fs";

const API_URL = "https://api.anthropic.com/v1/messages";

// Prix indicatifs en USD par million de tokens. A vérifier sur la page tarifs du fournisseur.
const PRICES = {
  "claude-haiku-5-5": { in: 1, out: 5 },
  "claude-sonnet-5-5": { in: 3, out: 15 },
};

export const config = {
  model: process.env.AI_MODEL || "claude-sonnet-5-5",
  verifierModel: process.env.AI_VERIFIER_MODEL || process.env.AI_MODEL || "claude-sonnet-5-5",
  maxDiffChars: Number(process.env.AI_MAX_DIFF_CHARS || 120000),
  dryRun: process.env.AI_DRY_RUN === "1",
};

export function sh(cmd) {
  return execSync(cmd, { encoding: "utf8", maxBuffer: 50 * 1024 * 1024 }).trim();
}

// Diff de la PR, sans les fichiers qui n'apportent rien à une revue (lockfiles, build, médias).
export function getDiff(base, head = "HEAD") {
  const exclude = [
    ":(exclude)*.lock", ":(exclude)package-lock.json", ":(exclude)pnpm-lock.yaml",
    ":(exclude)bun.lockb", ":(exclude)dist/**", ":(exclude)build/**",
    ":(exclude)*.png", ":(exclude)*.jpg", ":(exclude)*.svg", ":(exclude)*.pdf",
  ].map((p) => `'${p}'`).join(" ");
  return sh(`git diff --unified=5 ${base}...${head} -- . ${exclude}`);
}

export function readContext() {
  // Règles du projet lues par les agents : mêmes fichiers que pour l'agent de dev.
  const files = [".github/ai/review-rules.md", "CLAUDE.md", "AGENTS.md"];
  return files
    .filter((f) => existsSync(f))
    .map((f) => `--- ${f} ---\n${readFileSync(f, "utf8").slice(0, 15000)}`)
    .join("\n\n");
}

export async function callModel({ system, user, model = config.model, maxTokens = 4000, mock }) {
  if (config.dryRun) {
    return { text: typeof mock === "function" ? mock() : JSON.stringify(mock ?? {}), usage: { input_tokens: 0, output_tokens: 0 }, model };
  }
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY manquante");
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model, max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] }),
    });
    if (res.ok) {
      const data = await res.json();
      const text = data.content.filter((c) => c.type === "text").map((c) => c.text).join("");
      logCost(model, data.usage);
      return { text, usage: data.usage, model };
    }
    lastErr = new Error(`API ${res.status}: ${await res.text()}`);
    if (res.status < 500 && res.status !== 429) break;
    await new Promise((r) => setTimeout(r, 2000 * attempt));
  }
  throw lastErr;
}

// Extrait le premier objet JSON de la réponse, même entouré de texte ou de balises ```.
export function parseJson(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("Pas de JSON dans la réponse du modèle");
  return JSON.parse(text.slice(start, end + 1));
}

let totalCost = 0;
function logCost(model, usage) {
  const p = PRICES[model];
  if (!p || !usage) return;
  const cost = (usage.input_tokens * p.in + usage.output_tokens * p.out) / 1e6;
  totalCost += cost;
  console.log(`[cout] ${model} in=${usage.input_tokens} out=${usage.output_tokens} ~${cost.toFixed(4)} USD`);
}
export const getTotalCost = () => totalCost;

export function summary(md) {
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n");
  else console.log(md);
}

export async function githubApi(path, { method = "GET", body } = {}) {
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY;
  if (!token || !repo) { console.log(`[github] ${method} ${path} (ignoré hors CI)`); return null; }
  const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`GitHub ${res.status}: ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

// Un seul commentaire par PR, mis à jour à chaque push, repéré par un marqueur.
export async function upsertComment(prNumber, marker, body) {
  const comments = (await githubApi(`/issues/${prNumber}/comments?per_page=100`)) || [];
  const existing = comments.find((c) => c.body?.includes(marker));
  const full = `${marker}\n${body}`;
  if (existing) await githubApi(`/issues/comments/${existing.id}`, { method: "PATCH", body: { body: full } });
  else await githubApi(`/issues/${prNumber}/comments`, { method: "POST", body: { body: full } });
}
