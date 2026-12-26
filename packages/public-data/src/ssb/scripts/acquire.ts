/**
 * Datainnhentingsskript for prisindeksen (SSB): henter LIVE fra SSBs godkjente PxWebApi (tabell 14700,
 * konsumprisindeks etter vare- og tjenestegruppe) og skriver en kontrollert, attribuert snapshot av indeksen
 * per matvaregruppe og måned.
 *
 *   pnpm --filter @etisk-mat/public-data acquire-ssb-price [--dry-run]
 *
 * Er tallene de samme som i den committede snapshoten, skrives ingenting. SSB publiserer en ny måned rundt
 * den 10.; se docs/runbooks/offentlig-data-innhenting.md. Kun strukturerte fakta fra én godkjent kilde
 * (SSB, KUN price); ingen fri crawling (ADR 0051).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { fetchPriceIndex } from "../api";
import { buildSsbPriceIndexSnapshot } from "../buildSnapshot";
import { SsbPriceIndexSnapshot } from "../rawSchema";

const SNAPSHOT_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "fixtures",
  "ssb-price-index-snapshot.json",
);

/** Hashen i den committede snapshoten, eller null når den mangler eller ikke er gyldig. */
function committedHash(): string | null {
  if (!existsSync(SNAPSHOT_PATH)) return null;
  const parsed = SsbPriceIndexSnapshot.safeParse(JSON.parse(readFileSync(SNAPSHOT_PATH, "utf8")));
  return parsed.success ? parsed.data._meta.snapshotHash : null;
}

/** JSON med én varegruppe per linje, så en ny måned er lett å lese i en diff. */
function serialize({ _meta, months, rows }: SsbPriceIndexSnapshot): string {
  const lines = rows.map((row) => `    ${JSON.stringify(row)}`).join(",\n");
  return `{\n  "_meta": ${JSON.stringify(_meta)},\n  "months": ${JSON.stringify(months)},\n  "rows": [\n${lines}\n  ]\n}\n`;
}

async function main(): Promise<number> {
  const dryRun = process.argv.includes("--dry-run");

  const { parsed, query } = await fetchPriceIndex();
  const snapshot = buildSsbPriceIndexSnapshot(parsed, {
    retrievedAt: new Date().toISOString(),
    query,
  });
  const { months, rows, _meta } = snapshot;
  console.log(
    `Hentet ${rows.length} varegrupper fra SSB (${_meta.tableTitle}), ` +
      `${months[0]}–${months.at(-1)}, oppdatert ${_meta.sourceUpdated}.`,
  );

  if (_meta.snapshotHash === committedHash()) {
    console.log("UENDRET – SSB har ikke nye tall. Ingenting skrevet.");
    return 0;
  }
  if (dryRun) {
    console.log("TØRRKJØRING – nye tall finnes, ingenting skrevet.");
    return 0;
  }

  mkdirSync(dirname(SNAPSHOT_PATH), { recursive: true });
  writeFileSync(SNAPSHOT_PATH, serialize(snapshot), "utf8");
  console.log(`NYE TALL – skrev ${SNAPSHOT_PATH}. Husk å committe den.`);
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
