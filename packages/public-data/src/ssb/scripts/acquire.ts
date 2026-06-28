/**
 * Datainnhentingsskript for pris (SSB): henter LIVE fra SSBs godkjente PxWebApi (tabell 14700,
 * konsumprisindeks etter vare- og tjenestegruppe) og skriver en kontrollert, attribuert snapshot av
 * matvaregruppenes prisnivå/-utvikling for siste måned.
 *
 *   pnpm --filter @etisk-mat/public-data acquire-ssb-price [--dry-run]
 *
 * Kun strukturerte fakta fra én godkjent kilde (SSB, KUN price); ingen fri crawling (ADR 0051).
 * SSB-attribusjon kreves der pristall vises (NLOD/CC BY 4.0).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { fetchKpiFoodGroups } from "../api";
import { buildSsbPriceSnapshot } from "../buildSnapshot";

const SNAPSHOT_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "fixtures",
  "ssb-kpi-food-snapshot.json",
);

async function main(): Promise<number> {
  const dryRun = process.argv.includes("--dry-run");

  const { parsed, query } = await fetchKpiFoodGroups();
  console.log(
    `Hentet ${parsed.groups.length} varegrupper fra SSB (${parsed.tableTitle ?? "tabell 14700"}), ` +
      `måned ${parsed.period.code}, oppdatert ${parsed.updated}.`,
  );

  const snapshot = buildSsbPriceSnapshot(parsed, {
    retrievedAt: new Date().toISOString(),
    query,
  });

  console.log(
    `Bygde snapshot med ${snapshot.rows.length} rader (${snapshot._meta.indexBaseLabel}):`,
  );
  for (const row of snapshot.rows) {
    const yoy =
      row.yearlyChangePct === null
        ? "—"
        : `${row.yearlyChangePct > 0 ? "+" : ""}${row.yearlyChangePct} %`;
    console.log(
      `  ${row.groupCode.padEnd(8)} ${row.groupLabel.slice(0, 38).padEnd(38)} indeks ${row.index}  12 mnd ${yoy}`,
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

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    console.error("SSB-innhenting feilet:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
