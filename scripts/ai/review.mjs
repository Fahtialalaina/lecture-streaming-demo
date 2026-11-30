// Agent de revue de PR en deux passes :
// 1. un relecteur propose des problèmes, chacun avec la ligne exacte qui le prouve ;
// 2. un vérificateur indépendant relit chaque problème contre le diff et écarte ce qui n'est pas prouvé.
// Seuls les problèmes bloquants vérifiés font échouer le check. Le reste est un commentaire.
import { writeFileSync } from "node:fs";
import { config, getDiff, readContext, callModel, parseJson, summary, upsertComment, getTotalCost } from "./lib.mjs";

const MARKER = "<!-- ai-review -->";
const base = process.env.BASE_REF ? `origin/${process.env.BASE_REF}` : process.argv[2] || "origin/main";
const prNumber = process.env.PR_NUMBER;

const REVIEW_SYSTEM = `Tu es relecteur de code senior. Tu relis un diff de pull request.
Tu ne signales que des problèmes réels et vérifiables dans le diff : bug, faille de sécurité,
perte de données, régression de contrôle d'accès, migration dangereuse, secret exposé, erreur non gérée.
Pas de remarques de style, pas de suggestions de goût.
Pour chaque problème, cite mot pour mot la ligne du diff qui le prouve (champ "evidence").
Si tu ne peux pas citer de ligne, ne signale pas le problème.
Réponds uniquement en JSON :
{"summary": "...", "findings": [{"file": "...", "line": 0, "severity": "bloquant|important|mineur",
"category": "securite|donnees|bug|perf|test|autre", "title": "...", "evidence": "...", "explanation": "...", "fix": "..."}]}`;

const VERIFY_SYSTEM = `Tu es vérificateur. On te donne un diff et une liste de problèmes trouvés par un autre relecteur.
Pour chaque problème, vérifie : la ligne citée existe-t-elle vraiment dans le diff (lignes ajoutées "+")
et prouve-t-elle le problème ? Le code autour ne le corrige-t-il pas déjà ?
Sois strict : en cas de doute, rejette. Réajuste la gravité si elle est exagérée.
Réponds uniquement en JSON :
{"verdicts": [{"index": 0, "keep": true, "severity": "bloquant|important|mineur", "reason": "..."}]}`;

function evidenceInDiff(diff, evidence) {
  // Compare ligne à ligne : le modèle cite souvent sans le "+", sur plusieurs lignes, ou avec "...".
  if (!evidence) return false;
  const clean = (l) => l.replace(/^[+\- ]/, "").replace(/\.\.\.|…/g, "").replace(/\s+/g, " ").trim();
  const diffLines = diff.split("\n").filter((l) => l.startsWith("+") || l.startsWith(" ")).map(clean).filter(Boolean);
  const evLines = evidence.split("\n").map(clean).filter((l) => l.length >= 8);
  return evLines.some((e) => diffLines.some((d) => d.includes(e) || (d.length >= 15 && e.includes(d))));
}

async function main() {
  let diff = getDiff(base);
  if (!diff) { summary("Revue IA : diff vide, rien à relire."); return; }
  let truncated = false;
  if (diff.length > config.maxDiffChars) { diff = diff.slice(0, config.maxDiffChars); truncated = true; }

  const context = readContext();
  const review = parseJson((await callModel({
    system: REVIEW_SYSTEM,
    user: `Règles du projet :\n${context || "(aucune)"}\n\nDiff :\n${diff}`,
    mock: process.env.AI_MOCK_REVIEW ? JSON.parse(process.env.AI_MOCK_REVIEW) : { summary: "mock", findings: [] },
  })).text);

  // Garde-fou déterministe avant même le vérificateur : une preuve introuvable dans le diff est écartée.
  const candidates = (review.findings || []).filter((f) => evidenceInDiff(diff, f.evidence));
  const droppedNoEvidence = (review.findings || []).length - candidates.length;
  for (const f of review.findings || []) {
    if (!candidates.includes(f)) console.log(`[sans preuve] ${f.title} :: ${JSON.stringify(f.evidence)}`);
  }

  let kept = [];
  if (candidates.length) {
    const verify = parseJson((await callModel({
      model: config.verifierModel,
      system: VERIFY_SYSTEM,
      user: `Diff :\n${diff}\n\nProblèmes :\n${JSON.stringify(candidates.map((f, index) => ({ index, ...f })), null, 2)}`,
      mock: { verdicts: candidates.map((_, index) => ({ index, keep: true })) },
    })).text);
    kept = (verify.verdicts || [])
      .filter((v) => v.keep && candidates[v.index])
      .map((v) => ({ ...candidates[v.index], severity: v.severity || candidates[v.index].severity }));
  }

  const blockers = kept.filter((f) => f.severity === "bloquant");
  const icon = { bloquant: "🔴", important: "🟠", mineur: "🟡" };
  const lines = [
    `### Revue IA`,
    review.summary ? `${review.summary}\n` : "",
    kept.length ? kept.map((f) =>
      `- ${icon[f.severity] || ""} **${f.title}** (\`${f.file}:${f.line}\`, ${f.category})\n  > ${f.evidence}\n\n  ${f.explanation}\n\n  Correction proposée : ${f.fix}`
    ).join("\n") : "Aucun problème vérifié.",
    "",
    `<sub>${(review.findings || []).length} proposés, ${droppedNoEvidence} écartés faute de preuve, ${candidates.length - kept.length} rejetés par le vérificateur.` +
    `${truncated ? " Diff tronqué, revue partielle." : ""} Coût ~${getTotalCost().toFixed(3)} USD. La revue humaine reste obligatoire.</sub>`,
  ].join("\n");

  summary(lines);
  writeFileSync("ai-review.json", JSON.stringify({ kept, blockers: blockers.length }, null, 2));
  if (prNumber) await upsertComment(prNumber, MARKER, lines);

  if (blockers.length && process.env.AI_BLOCKING !== "0") {
    console.error(`${blockers.length} problème(s) bloquant(s) vérifié(s).`);
    process.exit(1);
  }
}

main().catch((e) => {
  // Une panne de l'IA ne doit jamais bloquer une livraison : on signale et on laisse passer.
  console.error(`Revue IA indisponible : ${e.message}`);
  summary(`Revue IA indisponible : ${e.message}`);
  process.exit(0);
});
