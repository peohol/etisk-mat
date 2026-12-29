// Testhjelpere for å kjøre repository-laget mot en EPHEMERAL Postgres (samme type
// service-container som migrasjons-CI bruker). Ingen live Supabase, ingen secrets, ingen
// nettverkskall mot eksterne API-er – kun en lokal/CI-Postgres via standard `pg`-klient.
//
// Hvorfor `pg` (superuser) og ikke `@supabase/supabase-js`?
//  - Supabase-klienten snakker HTTP mot PostgREST, ikke direkte mot Postgres. Den bare
//    Postgres-tjeneste-containeren (uten PostgREST/GoTrue/JWT) kan derfor ikke nås av den.
//  - Migrasjonene aktiverer RLS uten policyer; kun en rolle som omgår RLS (service_role har
//    BYPASSRLS i ekte Supabase) får tilgang. En `postgres`-superbruker omgår RLS og
//    EXECUTE-grants på samme måte, og speiler dermed service-role-oppførselen server-side.
//  - De tynne HTTP-adapterne (`createSupabase*Store`) er allerede enhetstestet med fakes.
//    Her verifiserer vi repository-klassene + RPC-SQL-en + skjemaet/constraints mot ekte Postgres.
//
// Se ADR 0025 og docs/source-policy/reviews/matvaretabellen.md.

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import type { Pool as PgPool } from "pg";

const { Pool, types } = pg;

export type { PgPool };

// packages/repository/src/testing -> repo-rot er fire nivåer opp.
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../../../..");
const SUPABASE_DIR = path.join(REPO_ROOT, "supabase");

// Postgres returnerer timestamptz/timestamp som tekst ("2026-06-08 00:00:00+00"). Domeneskjemaene
// forventer ISO 8601 (T-separator, offset/Z), så vi normaliserer ved lesing slik at round-trip
// gjennom repository-lagets `from*Row(...)` validerer mot Zod.
const OID_TIMESTAMPTZ = 1184;
const OID_TIMESTAMP = 1114;
const OID_DATE = 1082;
let typeParsersConfigured = false;
function configureTypeParsers(): void {
  if (typeParsersConfigured) return;
  types.setTypeParser(OID_TIMESTAMPTZ, (value) => new Date(value).toISOString());
  // timestamp uten tz finnes ikke i skjemaet vårt, men tolkes trygt som UTC hvis det dukker opp.
  types.setTypeParser(OID_TIMESTAMP, (value) => new Date(`${value}Z`).toISOString());
  // `date` beholdes som "YYYY-MM-DD" (unngå tidssone-skift fra default Date-parsing).
  types.setTypeParser(OID_DATE, (value) => value);
  typeParsersConfigured = true;
}

/**
 * Tidsgrense for testene som skriver hele korpuset (#783). Romslig med vilje: den skal bare stoppe en test
 * som henger, ikke en som går sakte fordi CI-maskinen er treg eller korpuset har vokst.
 */
export const PG_WRITE_TIMEOUT_MS = 90_000;

/**
 * Oppretter en Pool mot den oppgitte connection-stringen (DATABASE_URL i CI). Basen kastes etter testen,
 * så en skriving venter ikke på at disken er ferdig (`synchronous_commit`), som er tregest på CI.
 */
export function createPgPool(connectionString: string): PgPool {
  configureTypeParsers();
  return new Pool({ connectionString, max: 4, options: "-c synchronous_commit=off" });
}

/**
 * Kjører `prepare.sql` (roller + extensions) og deretter ALLE migrasjonene i sortert rekkefølge –
 * samme harness som migrasjons-CI, men via `pg`. Idempotent (`create ... if not exists` /
 * `create or replace`), så den kan kjøres flere ganger mot samme database.
 */
export async function applyMigrations(pool: PgPool): Promise<void> {
  const prepareSql = readFileSync(path.join(SUPABASE_DIR, "test", "prepare.sql"), "utf8");
  await pool.query(prepareSql);

  const migrationsDir = path.join(SUPABASE_DIR, "migrations");
  const files = readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const sql = readFileSync(path.join(migrationsDir, file), "utf8");
    await pool.query(sql);
  }
}

// Alle datatabeller migrasjonene oppretter. CASCADE håndterer FK-rekkefølge.
const DATA_TABLES = [
  "attribute_provenance_sources",
  "attribute_provenance_evidence",
  "attribute_provenance",
  "provenance_run_evidence",
  "provenance_run_sources",
  "agent_outputs",
  "agent_steps",
  "ingredient_aliases",
  "ingredient_evidence",
  "ingredients",
  "recipe_ingredients",
  "recipes",
  "scores",
  "evidence_items",
  "source_snapshots",
  "source_records",
  "provenance_runs",
];

/** Tømmer alle datatabeller (for testisolasjon mellom kjøringer). */
export async function truncateAll(pool: PgPool): Promise<void> {
  await pool.query(`truncate table ${DATA_TABLES.join(", ")} restart identity cascade`);
}

/** Antall rader i en tabell (cast til int slik at bigint ikke kommer tilbake som streng). */
export async function countRows(pool: PgPool, table: string): Promise<number> {
  const result = await pool.query<{ count: number }>(`select count(*)::int as count from ${table}`);
  return result.rows[0]?.count ?? 0;
}
