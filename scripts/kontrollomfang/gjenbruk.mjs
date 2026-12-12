// Gjenbruk av allerede grønn full kontroll ved DEV-migrering (ADR 20261212-d125).
// Finner en vellykket CI-kjøring i DETTE repoet som har kontrollert nøyaktig samme kodeversjon
// (samme git-tre, altså identiske filer) med full lint/typecheck/test og databasejobb. Finnes den,
// trenger migreringen ikke kjøre de samme kontrollene på nytt. Ellers kjøres de som før.
//
// Skriver `gjenbrukt=true|false` til $GITHUB_OUTPUT. Feiler aldri: ved tvil kjøres kontrollene.

import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";

const repo = process.env.GITHUB_REPOSITORY;
const token = process.env.GITHUB_TOKEN;
const MAKS_KJØRINGER = 40;
const MAKS_ALDER_DØGN = 14;
const KONTROLLJOBB = "Lint, typecheck og test";

async function api(sti) {
  const svar = await fetch(`https://api.github.com/repos/${repo}/${sti}`, {
    headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json" },
  });
  if (!svar.ok) throw new Error(`GitHub svarte ${svar.status} på ${sti}`);
  return svar.json();
}

async function finnKontroll(tre) {
  const etter = new Date(Date.now() - MAKS_ALDER_DØGN * 86_400_000).toISOString().slice(0, 10);
  const { workflow_runs: kjøringer } = await api(
    `actions/workflows/ci.yml/runs?status=success&per_page=${MAKS_KJØRINGER}&created=${encodeURIComponent(`>=${etter}`)}`,
  );
  const merke = `tre=${tre} omfang=full`;
  for (const kjøring of kjøringer) {
    // Bare kjøringer fra grener i dette repoet (ikke forks).
    if (kjøring.head_repository?.full_name !== repo || kjøring.conclusion !== "success") continue;
    const { jobs } = await api(`actions/runs/${kjøring.id}/jobs?per_page=50`);
    const jobb = jobs.find((j) => j.name === KONTROLLJOBB && j.conclusion === "success");
    const database = jobs.find((j) => j.name.startsWith("Database") && j.conclusion === "success");
    if (!jobb || !database) continue;
    const merknader = await api(`check-runs/${jobb.id}/annotations?per_page=50`);
    if (merknader.some((m) => m.title === "Kontrollert kodeversjon" && m.message.trim() === merke))
      return kjøring;
  }
  return undefined;
}

let gjenbrukt = false;
let melding;
try {
  const tre = execFileSync("git", ["rev-parse", "HEAD^{tree}"], { encoding: "utf8" }).trim();
  const kjøring = await finnKontroll(tre);
  gjenbrukt = kjøring !== undefined;
  melding = gjenbrukt
    ? `Samme kodeversjon (tre ${tre.slice(0, 10)}) er allerede kontrollert grønt med full lint, typecheck, test og databasejobb: ${kjøring.html_url}. Kontrollene kjøres ikke på nytt.`
    : `Fant ingen grønn full kontroll av denne kodeversjonen (tre ${tre.slice(0, 10)}). Kontrollene kjøres her.`;
} catch (feil) {
  melding = `Kunne ikke slå opp tidligere kontroll (${feil instanceof Error ? feil.message : feil}). Kontrollene kjøres her.`;
}

console.log(melding);
if (process.env.GITHUB_OUTPUT)
  appendFileSync(process.env.GITHUB_OUTPUT, `gjenbrukt=${gjenbrukt}\n`);
if (process.env.GITHUB_STEP_SUMMARY)
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Forhåndskontroll\n\n${melding}\n`);
