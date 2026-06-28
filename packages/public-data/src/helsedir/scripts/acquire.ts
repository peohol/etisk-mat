/**
 * Innhentingsskript for Helsedirektoratets Innholdstjeneste (scoring_methodology).
 *
 *   pnpm --filter @etisk-mat/public-data acquire-helsedir [--dry-run]
 *   pnpm --filter @etisk-mat/public-data acquire-helsedir --path "<ressurs>"   (ad-hoc røyktest)
 *
 * Uten abonnementsnøkkel (HELSEDIR_SUBSCRIPTION_KEY) gjør skriptet INGEN nettverkskall: det forklarer
 * nøyaktig hva repo-eier må gjøre for å åpne kilden, og avslutter rent. Med nøkkel:
 *
 *   • DEFAULT: henter det kuraterte utvalget normative kostråd-/ernæringsdokumenter (curated.ts) fra
 *     Innholdstjenesten og skriver en validert, attribuert, hashet metodikk-snapshot
 *     (fixtures/helsedir-methodology-snapshot.json) – det sporbare grunnlaget for helseskåren.
 *   • --path <ressurs>: gjør ÉN ad-hoc henting (røyktest) og skriver ut topp-nøklene i svaret.
 *
 * Fabrikkerer ALDRI data. NLOD-krav: oppgi Helsedirektoratet som kilde, ikke fremstå som/på vegne av
 * dem, ikke endre det faglige innholdet, hold deg innenfor loven. Mapping kostråd → vekting i en
 * helse-skåringsformel er et eget steg (ADR 0077).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  fetchInnhold,
  readSubscriptionKey,
  MissingHelsedirKeyError,
  HELSEDIR_KEY_ENV,
} from "../api";
import { HELSEDIR_CURATED_DOCUMENTS } from "../curated";
import {
  buildHelsedirMethodologySnapshot,
  toHelsedirDocument,
  type RawHelsedirEntry,
} from "../buildSnapshot";
import type { HelsedirContentType, HelsedirDocument } from "../rawSchema";

const SNAPSHOT_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "fixtures",
  "helsedir-methodology-snapshot.json",
);

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

function keyMissingMessage(): string {
  return [
    "BLOKKERT: Helsedirektoratets API krever en abonnementsnøkkel (Azure API Management).",
    "",
    "Slik åpner du kilden (engangsoppsett, repo-eier):",
    "  1. Gå til https://utvikler.helsedirektoratet.no og registrer en bruker.",
    "  2. Abonner på «Innholdstjenesten» og kopier abonnementsnøkkelen (subscription key).",
    `  3. Sett ${HELSEDIR_KEY_ENV}=<nøkkel> i .env lokalt (gitignored) og som GitHub-secret i miljøet.`,
    "     Nøkkelen er en hemmelighet og skal ALDRI committes.",
    "",
    "Kjør skriptet på nytt når nøkkelen er på plass. Ingen data er hentet.",
  ].join("\n");
}

/** Ad-hoc røyktest: ett kall mot --path, skriv ut topp-nøklene. */
async function smokeTest(path: string): Promise<number> {
  const data = await fetchInnhold({ path });
  const keys =
    data !== null && typeof data === "object" ? Object.keys(data as Record<string, unknown>) : [];
  console.log(
    `OK: hentet «${path}» fra Innholdstjenesten. Topp-nøkler: ${keys.join(", ") || "(ingen)"}`,
  );
  console.log("Mapping til metodisk grunnlag (helseskår) er et eget steg – se ADR 0077.");
  return 0;
}

/** Henter alle kuraterte dokumenter fra én innholdstype-liste, slått opp på id. */
async function fetchContentType(
  contentType: HelsedirContentType,
): Promise<Map<string, RawHelsedirEntry>> {
  const data = await fetchInnhold({ path: contentType });
  if (!Array.isArray(data)) {
    throw new Error(`Uventet svar for «${contentType}»: forventet en liste, fikk ${typeof data}.`);
  }
  const byId = new Map<string, RawHelsedirEntry>();
  for (const entry of data as RawHelsedirEntry[]) {
    if (entry && typeof entry === "object" && typeof entry.id === "string") {
      byId.set(entry.id, entry);
    }
  }
  return byId;
}

/** Bygger metodikk-snapshoten fra det kuraterte utvalget (default-handlingen). */
async function acquireMethodologySnapshot(dryRun: boolean): Promise<number> {
  const contentTypes = [...new Set(HELSEDIR_CURATED_DOCUMENTS.map((d) => d.contentType))];
  const lists = new Map<HelsedirContentType, Map<string, RawHelsedirEntry>>();
  for (const contentType of contentTypes) {
    lists.set(contentType, await fetchContentType(contentType));
    console.log(`Hentet listen «${contentType}» fra Innholdstjenesten.`);
  }

  const documents: HelsedirDocument[] = [];
  const missing: string[] = [];
  for (const curated of HELSEDIR_CURATED_DOCUMENTS) {
    const entry = lists.get(curated.contentType)?.get(curated.id);
    if (entry === undefined) {
      missing.push(`${curated.id} (${curated.contentType})`);
      continue;
    }
    documents.push(toHelsedirDocument(entry, curated.contentType));
  }
  if (missing.length > 0) {
    throw new Error(
      `Fant ikke ${missing.length} kuratert(e) dokument(er) i API-et – avbryter uten å skrive ` +
        `(en id kan ha endret seg; sjekk curated.ts mot kilden):\n  ${missing.join("\n  ")}`,
    );
  }

  const snapshot = buildHelsedirMethodologySnapshot(documents, {
    retrievedAt: new Date().toISOString(),
  });
  console.log(`\nBygde metodikk-snapshot med ${snapshot.documents.length} dokumenter:`);
  for (const doc of snapshot.documents) {
    console.log(
      `  [${doc.contentType}] ${doc.title.slice(0, 70)}${doc.title.length > 70 ? "…" : ""}`,
    );
  }
  console.log(`Hash: ${snapshot._meta.snapshotHash}`);

  if (dryRun) {
    console.log("TØRRKJØRING – ingenting skrevet.");
    return 0;
  }
  mkdirSync(dirname(SNAPSHOT_PATH), { recursive: true });
  writeFileSync(SNAPSHOT_PATH, `${JSON.stringify(snapshot, null, 2)}\n`, "utf8");
  console.log(`Skrev ${SNAPSHOT_PATH}. Husk å committe fixtures/.`);
  return 0;
}

async function main(): Promise<number> {
  if (readSubscriptionKey() === undefined) {
    console.log(keyMissingMessage());
    return 0;
  }

  const path = arg("path");
  const dryRun = process.argv.includes("--dry-run");

  try {
    return path !== undefined ? await smokeTest(path) : await acquireMethodologySnapshot(dryRun);
  } catch (error: unknown) {
    if (error instanceof MissingHelsedirKeyError) {
      console.error(error.message);
      return 1;
    }
    throw error;
  }
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    console.error("Helsedir-innhenting feilet:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
