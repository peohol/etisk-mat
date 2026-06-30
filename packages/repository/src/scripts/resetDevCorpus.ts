/**
 * Guardet NULLSTILLING av korpus-tabellene i et Supabase **dev/test**-prosjekt (ADR 0133-oppfølging).
 *
 * Tømmer oppskrifts-/ingrediens-/bevis-/kilde-/provenance-tabellene slik at `seed:published-corpus`
 * kan kjøre på tom grunn (etter at en tidligere, eldre seeding etterlot data som kolliderer på slug).
 * Kjøres via direkte Postgres-tilkobling (SUPABASE_DB_URL) – TRUNCATE kan ikke kjøres via PostgREST.
 *
 * Gjenbruker NØYAKTIG samme barrierer som dev-migreringen (`evaluateMigrationGuard`): standard er
 * dry-run; faktisk sletting krever `MIGRATE_DRY_RUN=false` + `MIGRATE_ALLOW=true` +
 * `MIGRATE_CONFIRM_TARGET=DEV` + ikke produksjon + Supabase-env. Krysssjekker dessuten at
 * Postgres-tilkoblingen peker på SAMME prosjekt som SUPABASE_URL (defense-in-depth). Secrets logges
 * aldri. ALDRI produksjon.
 *
 * Frakoblede overlegg (user_ratings/ingredient_substitutions/ingredient_data_borrows) har ingen hard
 * FK til recipes/ingredients (FK-ene ble bevisst droppet) og berøres derfor IKKE av cascade.
 */
import { appendFileSync } from "node:fs";
import pg from "pg";
import {
  checkMigrationTargetConsistency,
  evaluateMigrationGuard,
  resolveMigrationConnection,
  type MigrateEnv,
} from "../migrate/devMigrate";
import { stripSslModeFromConnectionString } from "../migrate/migratePgExecutor";

const { Pool } = pg;

// Korpus-tabellene som nullstilles. CASCADE håndterer FK-avhengige tabeller (recipe_ingredients,
// recipe_steps, ingredient_evidence/-aliases, scores, attribute/provenance-join-tabeller).
const CORPUS_TABLES = [
  "recipes",
  "ingredients",
  "evidence_items",
  "source_snapshots",
  "source_records",
  "provenance_runs",
  "attribute_provenance",
  "scores",
];

const lines: string[] = [];
function out(line: string): void {
  console.log(line);
  lines.push(line);
}

function flushSummary(): void {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) appendFileSync(summaryPath, `${lines.join("\n")}\n`);
}

async function main(): Promise<void> {
  const env = process.env as MigrateEnv;
  const decision = evaluateMigrationGuard(env);

  out("## DEV-korpus nullstilling");
  out("");
  out(`- **Modus:** \`${decision.mode}\``);
  if (decision.targetHost !== undefined) {
    out(`- **Mål (Supabase host):** \`${decision.targetHost}\` — KONTROLLÉR at dette er DEV/test.`);
  }
  out(`- **Tabeller som tømmes (CASCADE):** ${CORPUS_TABLES.join(", ")}`);
  for (const warning of decision.warnings) out(`- ⚠️ ${warning}`);

  if (decision.mode === "blocked") {
    out("");
    out("**BLOKKERT – ingenting slettes:**");
    for (const reason of decision.reasons) out(`- ${reason}`);
    flushSummary();
    process.exitCode = 1;
    return;
  }

  if (decision.mode === "dry-run") {
    out("");
    for (const reason of decision.reasons) out(`- ${reason}`);
    out(
      "DRY-RUN – ingenting slettes. Sett dry_run=false + allow=true + confirm_target=DEV for å nullstille.",
    );
    flushSummary();
    return;
  }

  // write-modus: trenger en ekte Postgres-tilkobling (TRUNCATE kan ikke kjøres via PostgREST).
  const connection = resolveMigrationConnection(env);
  if (connection.error) {
    out("");
    out(`**FEIL:** ${connection.error}`);
    flushSummary();
    process.exitCode = 1;
    return;
  }
  const url = env.SUPABASE_URL ?? env.NEXT_PUBLIC_SUPABASE_URL;
  const consistency = checkMigrationTargetConsistency(url, connection.connectionString as string);
  if (consistency.warning) out(`- ⚠️ ${consistency.warning}`);
  if (!consistency.ok) {
    out("");
    out(`**FEIL:** ${consistency.reason as string}`);
    flushSummary();
    process.exitCode = 1;
    return;
  }

  const connectionString = connection.connectionString as string;
  const requiresSsl = !/localhost|127\.0\.0\.1|::1/.test(connectionString);
  const pool = new Pool({
    connectionString: stripSslModeFromConnectionString(connectionString),
    max: 1,
    ssl: requiresSsl ? { rejectUnauthorized: false } : undefined,
  });
  try {
    out("");
    out(`NULLSTILLER korpus-tabellene via ${connection.source} …`);
    await pool.query(`truncate table ${CORPUS_TABLES.join(", ")} restart identity cascade`);
    out("✓ Korpus-tabellene er tømt (RESTART IDENTITY CASCADE).");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    out(`**FEIL:** ${message}`);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
  flushSummary();
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
