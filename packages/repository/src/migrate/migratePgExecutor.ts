// `pg`-basert SQL-kjører for den guardede dev-migreringen. Holdes adskilt fra guard-/plan-logikken
// (devMigrate.ts) slik at enhetstestene kan teste planleggingen uten å laste `pg`. Importeres lazy,
// kun når en FAKTISK migrering skal kjøres (write-modus). Ingen secrets/connection-string logges.
//
// Kjører hver migrasjonsfil i sortert rekkefølge med simple-query-protokollen (flere statements per
// fil støttes), og STOPPER ved første SQL-feil. Migrasjonene er skrevet idempotent
// (`create ... if not exists` / `create or replace`), så en ny kjøring er trygg.

import { readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import type { ExecuteMigrations } from "./devMigrate";

const { Pool } = pg;

/**
 * Fjerner `sslmode` (og en ev. `ssl`) fra connection-stringen. Nyere `pg`/`pg-connection-string`
 * tolker `sslmode=require` som `verify-full`, som avviser Supabase-poolerens sertifikatkjede med
 * «self-signed certificate in certificate chain» – og den parsede sslmode-en overstyrer `ssl`-opsjonen
 * vi setter på Pool-en. Vi styrer derfor SSL eksplisitt under (via `ssl`-opsjonen) og lar ikke
 * connection-stringen diktere verifiseringsnivået. Ugyldig URL returneres uendret (pg gir tydelig feil).
 */
export function stripSslModeFromConnectionString(connectionString: string): string {
  try {
    const url = new URL(connectionString);
    url.searchParams.delete("sslmode");
    url.searchParams.delete("ssl");
    return url.toString();
  } catch {
    return connectionString;
  }
}

export const executeMigrationsWithPg: ExecuteMigrations = async ({
  connectionString,
  dir,
  files,
  logger,
}) => {
  const appliedFiles: string[] = [];
  // Supabase krever SSL. Lokale/CI-databaser (localhost) gjør det ikke. rejectUnauthorized=false
  // aksepterer Supabase sin managed sertifikatkjede (vanlig for pooler-tilkoblinger). Vi fjerner
  // `sslmode` fra stringen slik at vår `ssl`-opsjon faktisk gjelder (se stripSslModeFromConnectionString).
  const requiresSsl = !/localhost|127\.0\.0\.1|::1/.test(connectionString);
  const pool = new Pool({
    connectionString: stripSslModeFromConnectionString(connectionString),
    max: 1,
    ssl: requiresSsl ? { rejectUnauthorized: false } : undefined,
  });

  try {
    for (const file of files) {
      const sql = readFileSync(path.join(dir, file), "utf8");
      logger.log(`  → kjører ${file}`);
      try {
        await pool.query(sql);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { appliedFiles, error: `${file}: ${message}` };
      }
      appliedFiles.push(file);
      logger.log(`    ✓ ${file}`);
    }
    return { appliedFiles };
  } finally {
    await pool.end();
  }
};
