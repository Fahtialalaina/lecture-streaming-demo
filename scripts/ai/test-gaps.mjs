// Agent "trous de tests" : repère le code modifié sans test modifié et propose des cas de test.
// Il ne commite rien : il propose, l'humain décide.
import { config, sh, getDiff, callModel, parseJson, summary, upsertComment } from "./lib.mjs";

const MARKER = "<!-- ai-test-gaps -->";
const base = process.env.BASE_REF ? `origin/${process.env.BASE_REF}` : process.argv[2] || "origin/main";
const prNumber = process.env.PR_NUMBER;

const isTest = (f) => /(\.|_)(test|spec)\.[jt]sx?$|^tests?\/|__tests__\/|test_.*\.py$/.test(f);
const isSource = (f) => /\.(ts|tsx|js|jsx|mjs|py)$/.test(f) && !isTest(f) && !/\.config\.|\.d\.ts$/.test(f);

async function main() {
  const files = sh(`git diff --name-only ${base}...HEAD`).split("\n").filter(Boolean);
  const src = files.filter(isSource);
  const tests = files.filter(isTest);
  if (!src.length) { summary("Tests IA : aucun fichier source modifié."); return; }
  if (tests.length) { summary(`Tests IA : ${tests.length} fichier(s) de test modifié(s) avec le code, rien à signaler.`); return; }

  const diff = getDiff(base).slice(0, config.maxDiffChars);
  const out = parseJson((await callModel({
    model: process.env.AI_TEST_MODEL || "claude-haiku-5-5",
    system: `Tu proposes des cas de test pour du code modifié sans test. Concentre-toi sur la logique métier
et les cas limites (valeurs vides, droits d'accès, fuseaux horaires, doublons). 5 cas maximum, les plus utiles.
Réponds en JSON : {"cases": [{"file": "...", "name": "...", "why": "...", "sketch": "..."}]}`,
    user: diff,
    mock: { cases: [{ file: src[0], name: "cas mock", why: "mock", sketch: "expect(true).toBe(true)" }] },
  })).text);

  const body = [
    `### Tests suggérés`,
    `${src.length} fichier(s) source modifié(s), aucun test modifié.`,
    ...(out.cases || []).map((c) => `- **${c.name}** (\`${c.file}\`) : ${c.why}\n  \`\`\`\n  ${c.sketch}\n  \`\`\``),
  ].join("\n");
  summary(body);
  if (prNumber) await upsertComment(prNumber, MARKER, body);
}

main().catch((e) => { console.error(`Tests IA indisponible : ${e.message}`); process.exit(0); });
