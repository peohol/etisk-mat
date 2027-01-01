/**
 * Guardet NULLSTILLING av OPPSKRIFTS-katalogen i Supabase (produksjonsklargjøring Fase 2,
 * `docs/plans/produksjonsklargjoring.md`). Sletter KUN oppskrifts-data – hele ingrediens-korpuset
 * (ingredienser, bevis, kilder, Matvaretabellen-snapshots, ingrediens-skårer, provenans) beholdes
 * urørt som grunnlag for kalibreringsløpet (Fase 3).
 *
 * `reset:dev-corpus` duger IKKE til dette: den truncater også `ingredients` + hele
 * kilde-/beviskorpuset. Dette skriptet er den kirurgiske søsteren.
 *
 * Gjenbruker NØYAKTIG samme barrierer som dev-migreringen (`evaluateMigrationGuard`): standard er
 * dry-run; faktisk sletting krever `MIGRATE_DRY_RUN=false` + `MIGRATE_ALLOW=true` +
 * `MIGRATE_CONFIRM_TARGET=DEV` + ikke produksjon + Supabase-env. Krysssjekker at
 * Postgres-tilkoblingen peker på SAMME prosjekt som SUPABASE_URL. Secrets logges aldri.
 * Idempotent: alle setningene er rene DELETE/UPDATE som er no-op på tomme tabeller.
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

/**
 * Slette-/rydde-setningene, i rekkefølge. KUN oppskrifts-siden:
 *  - `recipes` cascader `recipe_ingredients`, `recipe_steps` og `user_ratings` (FK on delete cascade).
 *    `recipe_ingredients.ingredient_id` peker på `ingredients` UTEN cascade – sletting av oppskrifter
 *    kan aldri fjerne en ingrediens.
 *  - skårer/bilder/favoritter er polymorfe (subject_type/entity_type/kind) og filtreres til 'recipe'.
 *  - overleggene/pipeline-tilstanden (admin-state + historikk, overrides + audit, review-beslutninger,
 *    innsendinger, review-resolusjoner + audit) er oppskrifts-/kandidat-skopet og tømmes helt.
 *  - handlelistene beholdes per bruker, men de planlagte rettene peker på slettede oppskrifter og
 *    nullstilles til tom liste (avkryssede ingredienser beholdes – ingrediensene finnes fortsatt).
 * BEHOLDES: ingredients, ingredient_evidence/-aliases, evidence_items, source_records/-snapshots,
 * attribute_provenance(+joins), provenance_runs/agent_steps/agent_outputs (revisjonsspor),
 * ingredient-skårer, welfare-/gap-/borrow-/admin-evidence-lagene, user_preferences, favoritter for
 * ingredienser.
 */
export const RESET_RECIPE_CATALOG_STATEMENTS: readonly string[] = [
  "delete from scores where subject_type = 'recipe'",
  "delete from entity_images where entity_type = 'recipe'",
  "delete from favorites where kind = 'recipe'",
  // user_ratings er oppskrifts-skopet, men FK-en mot recipes ble bevisst droppet (frakoblet
  // overlegg) – cascade tar den IKKE, så den slettes eksplisitt.
  "delete from user_ratings",
  "delete from recipes",
  "delete from recipe_admin_state",
  "delete from recipe_visibility_audit",
  "delete from recipe_overrides",
  "delete from recipe_override_audit",
  "delete from recipe_review_decisions",
  "delete from recipe_submissions",
  "delete from review_resolutions",
  "delete from review_resolution_audit",
  "update shopping_lists set planned_recipes = '[]'::jsonb where planned_recipes <> '[]'::jsonb",
];

/**
 * Kjører nullstillingen i ÉN transaksjon mot en eksisterende pool/klient. Delt av CLI-en og
 * pg-integrasjonstesten. Returnerer antall berørte rader per setning (for rapportering).
 */
export async function runResetRecipeCatalog(
  pool: InstanceType<typeof Pool>,
): Promise<{ statement: string; rowCount: number }[]> {
  const results: { statement: string; rowCount: number }[] = [];
  const client = await pool.connect();
  try {
    await client.query("begin");
    for (const statement of RESET_RECIPE_CATALOG_STATEMENTS) {
      const result = await client.query(statement);
      results.push({ statement, rowCount: result.rowCount ?? 0 });
    }
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
  return results;
}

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

  out("## Nullstilling av oppskrifts-katalogen (ingredienser beholdes)");
  out("");
  out(`- **Modus:** \`${decision.mode}\``);
  if (decision.targetHost !== undefined) {
    out(
      `- **Mål (Supabase host):** \`${decision.targetHost}\` — KONTROLLÉR at dette er riktig prosjekt.`,
    );
  }
  out("- **Setninger som kjøres (én transaksjon):**");
  for (const statement of RESET_RECIPE_CATALOG_STATEMENTS) out(`  - \`${statement}\``);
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

  // write-modus: trenger en ekte Postgres-tilkobling (mengde-DELETE via PostgREST er upraktisk/utrygt).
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
    out(`NULLSTILLER oppskrifts-katalogen via ${connection.source} …`);
    const results = await runResetRecipeCatalog(pool);
    for (const { statement, rowCount } of results) {
      out(`  ✓ ${statement} → ${rowCount} rad(er)`);
    }
    const ingredientCount = await pool.query<{ count: number }>(
      "select count(*)::int as count from ingredients",
    );
    out(
      `✓ Oppskrifts-katalogen er tømt. Ingredienser beholdt: ${ingredientCount.rows[0]?.count ?? 0}.`,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    out(`**FEIL:** ${message}`);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
  flushSummary();
}

// Kjør kun som CLI (ikke ved import fra testen).
if (process.argv[1]?.includes("resetRecipeCatalog")) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
