// Agent "triage d'échec" : quand la CI échoue, lit la fin du journal et propose la cause probable.
// Évite au développeur de fouiller 2 000 lignes de log.
import { readFileSync, existsSync } from "node:fs";
import { callModel, parseJson, summary, upsertComment } from "./lib.mjs";

const MARKER = "<!-- ai-ci-triage -->";
const logFile = process.argv[2] || "ci.log";
const prNumber = process.env.PR_NUMBER;

async function main() {
  if (!existsSync(logFile)) { summary("Triage IA : pas de journal à analyser."); return; }
  // Les erreurs utiles sont presque toujours dans la fin du journal.
  const log = readFileSync(logFile, "utf8").split("\n").slice(-400).join("\n")
    .replace(/(sk-[A-Za-z0-9_-]{10,}|ghp_[A-Za-z0-9]{20,}|eyJ[A-Za-z0-9._-]{20,})/g, "[secret masqué]");

  const out = parseJson((await callModel({
    model: process.env.AI_TRIAGE_MODEL || "claude-haiku-5-5",
    system: `Tu analyses la fin d'un journal de CI en échec. Donne la cause la plus probable,
la ligne d'erreur exacte, et la correction. Si le journal ne permet pas de conclure, dis-le.
Distingue : erreur de code, test instable, problème d'environnement (dépendance, réseau, secret manquant).
Réponds en JSON : {"type": "code|test_instable|environnement|inconnu", "error_line": "...", "cause": "...", "fix": "...", "confidence": "haute|moyenne|faible"}`,
    user: log,
    mock: { type: "inconnu", error_line: "", cause: "mock", fix: "", confidence: "faible" },
  })).text);

  const body = `### Échec de CI : analyse\n- Type : **${out.type}** (confiance ${out.confidence})\n` +
    `- Ligne : \`${out.error_line}\`\n- Cause probable : ${out.cause}\n- Correction : ${out.fix}`;
  summary(body);
  if (prNumber) await upsertComment(prNumber, MARKER, body);
}

main().catch((e) => { console.error(`Triage IA indisponible : ${e.message}`); process.exit(0); });
