// Agent "notes de version" : à partir des PR fusionnées depuis le dernier tag,
// rédige deux versions : une pour l'équipe produit (sans jargon), une technique.
import { writeFileSync } from "node:fs";
import { sh, callModel, parseJson, summary } from "./lib.mjs";

async function main() {
  // Depuis le tag précédent, ou les 30 derniers commits s'il n'y a pas encore de tag.
  let range = "-30";
  try { range = `${sh("git describe --tags --abbrev=0 HEAD^ 2>/dev/null")}..HEAD`; } catch {}
  const log = sh(`git log ${range} --no-merges --pretty=format:"- %s (%h)"`);
  if (!log) { summary("Notes de version : aucun commit."); return; }

  const out = parseJson((await callModel({
    model: process.env.AI_NOTES_MODEL || "claude-haiku-5-5",
    system: `Tu rédiges des notes de version en français à partir d'une liste de commits.
Regroupe par thème, ignore les commits purement techniques dans la version produit.
N'invente aucune fonctionnalité absente des commits.
Réponds en JSON : {"produit": "markdown", "technique": "markdown", "risques": ["..."]}`,
    user: log,
    mock: { produit: "- mock", technique: log, risques: [] },
  })).text);

  const md = `## Nouveautés\n${out.produit}\n\n## Détail technique\n${out.technique}\n` +
    (out.risques?.length ? `\n## Points à surveiller après déploiement\n${out.risques.map((r) => `- ${r}`).join("\n")}\n` : "");
  writeFileSync("RELEASE_NOTES.md", md);
  summary(md);
}

main().catch((e) => { console.error(`Notes IA indisponibles : ${e.message}`); process.exit(0); });
