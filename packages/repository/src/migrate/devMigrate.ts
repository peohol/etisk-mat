// Guarded manuell kjøring av Supabase-migrasjonene mot et SENERE **dev/test**-prosjekt.
//
// Gjør det MULIG og TRYGT å kjøre repoets SQL-migrasjoner (supabase/migrations/*.sql) mot et eget
// Supabase **dev/test**-prosjekt – uten å faktisk koble til live Supabase her. All faktisk migrering
// krever eksplisitt opt-in. Standard er dry-run (planlegg + skriv ut hvilke filer som VILLE kjørt,
// men ikke kjør). Kaller ALDRI Matvaretabellen-API-et, seeder ingenting, endrer ingen domeneskjemaer.
//
// Sikkerhetsbarrierer (faktisk migrering NEKTES med mindre ALLE er oppfylt):
//  - `MIGRATE_DRY_RUN=false` (standard, uten denne, er dry-run).
//  - `MIGRATE_ALLOW=true` (eksplisitt opt-in).
//  - `MIGRATE_CONFIRM_TARGET=DEV` (bekrefter dev/test-mål).
//  - `NODE_ENV !== "production"`.
//  - `SUPABASE_URL` (eller `NEXT_PUBLIC_SUPABASE_URL`) og `SUPABASE_SERVICE_ROLE_KEY` må finnes.
//
// Selve DDL-en kjøres via en Postgres-tilkobling (SUPABASE_DB_URL/DATABASE_URL), ikke via PostgREST:
// service-role-nøkkelen kan ikke kjøre DDL over HTTP (se packages/repository/src/testing/postgres.ts).
// Guard-/plan-/summary-logikken her er ren og testbar uten live Supabase (executor er injiserbar).
// Se runbook: docs/runbooks/migrate-supabase-development.md.

import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Miljøvariablene migreringen leser (subset av `process.env`). */
export interface MigrateEnv {
  /** Workflow-input `confirm_target`. Må være "DEV" for faktisk migrering. */
  MIGRATE_CONFIRM_TARGET?: string;
  /** Workflow-input `dry_run` som streng ("true"/"false"). Alt annet enn "false" → dry-run. */
  MIGRATE_DRY_RUN?: string;
  /** Workflow-input `allow_migrate` som streng. Må være "true" for faktisk migrering. */
  MIGRATE_ALLOW?: string;
  SUPABASE_URL?: string;
  NEXT_PUBLIC_SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  NODE_ENV?: string;
  /** Postgres connection string (URI) for FAKTISK migrering. Logges aldri. */
  SUPABASE_DB_URL?: string;
  /** Fallback connection string (samme konvensjon som CI-importtesten). Logges aldri. */
  DATABASE_URL?: string;
}

export type MigrateMode = "dry-run" | "write" | "blocked";

export interface MigrationGuardDecision {
  mode: MigrateMode;
  /** Hvorfor blokkert, eller hvorfor dry-run. */
  reasons: string[];
  /** Ikke-blokkerende advarsler (f.eks. URL ser ikke åpenbart ut som dev). */
  warnings: string[];
  /** Host fra Supabase-URL (for logging – ALDRI nøkkelen/connection-stringen). */
  targetHost?: string;
}

/** Trygt uttrekk av host fra en URL (uten å kaste, uten å avsløre nøkkel). */
function safeHost(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url).host;
  } catch {
    return undefined;
  }
}

/** Ser URL-en åpenbart ut som et dev/test/lokalt prosjekt? (Soft sjekk – kun for advarsel.) */
function looksLikeDevTarget(url: string): boolean {
  return /(localhost|127\.0\.0\.1|::1|\bdev\b|dev[-.]|test|staging|local)/i.test(url);
}

/**
 * Avgjør hvilken modus migreringen skal kjøre i ut fra miljø. Ren funksjon: ingen I/O.
 * Standard (uten eksplisitt opt-in) er ALLTID dry-run. Faktisk migrering krever at ALLE barrierer
 * er oppfylt. Speiler nøyaktig de samme guards som workflowen dokumenterer.
 */
export function evaluateMigrationGuard(env: MigrateEnv): MigrationGuardDecision {
  const url = env.SUPABASE_URL ?? env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  const confirmTarget = env.MIGRATE_CONFIRM_TARGET?.trim();
  // Default dry-run: kun den eksplisitte strengen "false" slår av dry-run.
  const dryRun = env.MIGRATE_DRY_RUN !== "false";
  const allow = env.MIGRATE_ALLOW === "true";
  const isProduction = env.NODE_ENV === "production";

  const warnings: string[] = [];
  const targetHost = safeHost(url);
  if (url !== undefined && !looksLikeDevTarget(url)) {
    warnings.push(
      "Supabase-URL ser ikke åpenbart ut som dev/test – kontrollér MANUELT at dette ikke er produksjon.",
    );
  }

  const wantsWrite = !dryRun && allow;
  if (!wantsWrite) {
    const reasons: string[] = [];
    if (dryRun) reasons.push('dry_run er ikke "false" → dry-run (ingen migrering).');
    if (!allow) reasons.push('allow_migrate er ikke "true" → dry-run (ingen migrering).');
    return { mode: "dry-run", reasons, warnings, targetHost };
  }

  // Faktisk migrering er forespurt: alle barrierer må passere.
  const blockers: string[] = [];
  if (confirmTarget !== "DEV") {
    blockers.push('confirm_target er ikke "DEV" → skriv DEV for å bekrefte dev/test-mål.');
  }
  if (isProduction) {
    blockers.push("NODE_ENV=production → migrering mot produksjon er ikke tillatt.");
  }
  if (!url) {
    blockers.push("SUPABASE_URL / NEXT_PUBLIC_SUPABASE_URL mangler → kan ikke bekrefte mål.");
  }
  if (!serviceKey) {
    blockers.push("SUPABASE_SERVICE_ROLE_KEY mangler → kreves som environment-secret.");
  }
  if (blockers.length > 0) {
    return { mode: "blocked", reasons: blockers, warnings, targetHost };
  }
  return {
    mode: "write",
    reasons: [
      "Alle barrierer oppfylt (confirm_target=DEV, dry_run=false, allow_migrate=true) → migrerer dev-Supabase.",
    ],
    warnings,
    targetHost,
  };
}

// packages/repository/src/migrate -> repo-rot er fire nivåer opp (samme som testing/postgres.ts).
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../../../..");

/** Standardkatalog for migrasjonene (supabase/migrations i repo-rota). */
export function defaultMigrationsDir(): string {
  return path.join(REPO_ROOT, "supabase", "migrations");
}

/** Deterministisk, leksikografisk sortering. Tidsstemplede filnavn gir riktig kjørerekkefølge. */
export function sortMigrationFiles(files: readonly string[]): string[] {
  return [...files].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** Leser `*.sql` i katalogen og returnerer basenavn i deterministisk rekkefølge. */
export function listMigrationFiles(dir: string = defaultMigrationsDir()): string[] {
  const files = readdirSync(dir).filter((file) => file.endsWith(".sql"));
  return sortMigrationFiles(files);
}

export interface MigrationConnection {
  connectionString?: string;
  /** Hvilken env-variabel tilkoblingen kom fra (for logging – ALDRI selve verdien). */
  source?: string;
  /** Tydelig feilmelding hvis ingen tilkobling finnes. */
  error?: string;
}

/**
 * Finner en Postgres connection string for FAKTISK migrering. Service-role-nøkkelen kan ikke kjøre
 * DDL via PostgREST, så vi trenger en ekte Postgres-URI. Returnerer en tydelig feil hvis den mangler.
 */
export function resolveMigrationConnection(env: MigrateEnv): MigrationConnection {
  if (env.SUPABASE_DB_URL)
    return { connectionString: env.SUPABASE_DB_URL, source: "SUPABASE_DB_URL" };
  if (env.DATABASE_URL) return { connectionString: env.DATABASE_URL, source: "DATABASE_URL" };
  return {
    error:
      "Postgres-tilkobling mangler: sett SUPABASE_DB_URL (eller DATABASE_URL) til dev-prosjektets " +
      "connection string (URI). Service-role-nøkkelen kan IKKE kjøre DDL via PostgREST.",
  };
}

/** Trekker ut Supabase-prosjekt-ref fra en `*.supabase.(co|com|net)`-host (valgfri `db.`-prefiks). */
function projectRefFromSupabaseHost(host: string): string | undefined {
  const ref = /^(?:db\.)?([a-z0-9]+)\.supabase\.(?:co|com|net)$/i.exec(host)?.[1];
  return ref ? ref.toLowerCase() : undefined;
}

/** Prosjekt-ref fra SUPABASE_URL (API-URL). */
function projectRefFromUrl(url: string): string | undefined {
  try {
    return projectRefFromSupabaseHost(new URL(url).hostname);
  } catch {
    return undefined;
  }
}

/** Prosjekt-ref fra en Postgres connection string: direkte host eller pooler-brukernavn. */
function projectRefFromConnectionString(connectionString: string): string | undefined {
  let parsed: URL;
  try {
    parsed = new URL(connectionString);
  } catch {
    return undefined;
  }
  // Pooler-tilkobling: brukernavn på formen "postgres.<ref>".
  const poolerRef = /^postgres\.([a-z0-9]+)$/i.exec(decodeURIComponent(parsed.username))?.[1];
  if (poolerRef) return poolerRef.toLowerCase();
  // Direkte tilkobling: host "db.<ref>.supabase.co".
  return projectRefFromSupabaseHost(parsed.hostname);
}

export interface TargetConsistency {
  ok: boolean;
  /** Blokkerende grunn (tilkoblingen peker på et annet prosjekt enn SUPABASE_URL). */
  reason?: string;
  /** Ikke-blokkerende advarsel (kunne ikke bekreftes). */
  warning?: string;
}

/**
 * Krysssjekker at Postgres-tilkoblingen peker på SAMME Supabase-prosjekt som SUPABASE_URL – det målet
 * `confirm_target` og loggingen gjelder. Hindrer at en feilkonfigurert/forvekslet `SUPABASE_DB_URL`
 * migrerer FEIL database mens den bekreftede/loggede hosten kommer fra SUPABASE_URL (defense-in-depth,
 * samme prinsipp som dev-seedens "skriv til samme target guarden validerte"). Avviker refene → blokkér.
 * Kan ikke alltid avgjøres (localhost/self-hosted/custom domene) – da advarer vi i stedet for å blokkere.
 */
export function checkMigrationTargetConsistency(
  supabaseUrl: string | undefined,
  connectionString: string,
): TargetConsistency {
  const urlRef = supabaseUrl ? projectRefFromUrl(supabaseUrl) : undefined;
  const dbRef = projectRefFromConnectionString(connectionString);
  if (urlRef && dbRef) {
    if (urlRef === dbRef) return { ok: true };
    return {
      ok: false,
      reason:
        `Postgres-tilkoblingen peker på et ANNET Supabase-prosjekt (ref «${dbRef}») enn SUPABASE_URL ` +
        `(ref «${urlRef}») – avbryter for å unngå migrering mot feil database (mulig secret-forveksling).`,
    };
  }
  if (urlRef && !dbRef) {
    return {
      ok: true,
      warning:
        "Kunne ikke utlede prosjekt-ref fra Postgres-tilkoblingen for å bekrefte at den matcher " +
        "SUPABASE_URL – kontrollér MANUELT at begge peker på samme DEV-database.",
    };
  }
  return { ok: true };
}

export interface MigrateLogger {
  log(line: string): void;
}

const consoleLogger: MigrateLogger = {
  log: (line) => console.log(line),
};

export interface ExecuteMigrationsArgs {
  connectionString: string;
  dir: string;
  /** Basenavn i kjørerekkefølge. */
  files: string[];
  logger: MigrateLogger;
}

export interface ExecuteMigrationsResult {
  /** Filer som faktisk ble kjørt (i rekkefølge), før en ev. feil. */
  appliedFiles: string[];
  /** Tydelig feilmelding (med filnavn) hvis en migrasjon feilet. Stopper ved første feil. */
  error?: string;
}

/** Injiserbar SQL-kjører (default: `pg`-basert; lazy-importert kun ved faktisk migrering). */
export type ExecuteMigrations = (args: ExecuteMigrationsArgs) => Promise<ExecuteMigrationsResult>;

export interface RunMigrationsOptions {
  env: MigrateEnv;
  logger?: MigrateLogger;
  /** Overstyrbar for test. Default: supabase/migrations i repo-rota. */
  migrationsDir?: string;
  /** Overstyrbar for test. Default: les `*.sql` fra `migrationsDir`. */
  listFiles?: (dir: string) => string[];
  /** Overstyrbar for test. Default: `pg`-basert kjører (lazy import, kun i write-modus). */
  executeMigrations?: ExecuteMigrations;
}

export interface MigrateRunResult {
  mode: MigrateMode;
  /** True kun hvis write-modus OG alle planlagte filer ble kjørt uten feil. */
  wrote: boolean;
  /** Basenavn på alle migrasjoner som VILLE/skulle kjørt, i rekkefølge. */
  plannedFiles: string[];
  /** Basenavn som faktisk ble kjørt (kun write-modus). */
  appliedFiles: string[];
  reasons: string[];
  warnings: string[];
  errors: string[];
  targetHost?: string;
}

/**
 * Kjører migreringen: planlegger (alltid), evaluerer barrierene, og kjører KUN i write-modus via den
 * injiserte/`pg`-baserte executoren. Logger en tydelig oppsummering. Stopper ved første SQL-feil.
 * Gjør ingen Matvaretabellen-API-kall og seeder ingenting.
 */
export async function runSupabaseDevMigrations(
  options: RunMigrationsOptions,
): Promise<MigrateRunResult> {
  const logger = options.logger ?? consoleLogger;
  const dir = options.migrationsDir ?? defaultMigrationsDir();
  const listFiles = options.listFiles ?? listMigrationFiles;
  const plannedFiles = listFiles(dir);
  const decision = evaluateMigrationGuard(options.env);

  logger.log("== Supabase dev-migrering ==");
  logger.log(`Modus: ${decision.mode}`);
  if (decision.targetHost !== undefined) {
    logger.log(
      `Mål (Supabase host): ${decision.targetHost} — KONTROLLÉR at dette er et DEV/test-prosjekt.`,
    );
  }
  for (const warning of decision.warnings) logger.log(`Advarsel: ${warning}`);
  logger.log(`Migrasjonsfiler funnet: ${plannedFiles.length}`);
  for (const file of plannedFiles) logger.log(`  - ${file}`);
  logger.log("Etter VELLYKKET migrering kan Matvaretabellen dev-seed kjøres (først som dry-run).");

  const base = {
    plannedFiles,
    appliedFiles: [] as string[],
    reasons: decision.reasons,
    warnings: decision.warnings,
    targetHost: decision.targetHost,
  };

  if (decision.mode === "blocked") {
    logger.log("BLOKKERT – ingen migrering kjøres:");
    for (const reason of decision.reasons) logger.log(`  - ${reason}`);
    return { mode: "blocked", wrote: false, errors: [], ...base };
  }

  if (decision.mode === "dry-run") {
    for (const reason of decision.reasons) logger.log(`  - ${reason}`);
    logger.log(
      "DRY-RUN – ingen migrering kjøres. Sett dry_run=false + allow_migrate=true + confirm_target=DEV for å kjøre.",
    );
    return { mode: "dry-run", wrote: false, errors: [], ...base };
  }

  // write-modus: trenger en ekte Postgres-tilkobling (DDL kan ikke kjøres via PostgREST).
  const connection = resolveMigrationConnection(options.env);
  if (connection.error) {
    logger.log(`FEIL: ${connection.error}`);
    return { mode: "write", wrote: false, errors: [connection.error], ...base };
  }

  // Defense-in-depth: tilkoblingen MÅ peke på samme prosjekt som confirm_target/loggingen gjelder
  // (SUPABASE_URL). Ellers kunne en feilkonfigurert/forvekslet SUPABASE_DB_URL migrert FEIL database.
  const url = options.env.SUPABASE_URL ?? options.env.NEXT_PUBLIC_SUPABASE_URL;
  const consistency = checkMigrationTargetConsistency(url, connection.connectionString as string);
  const warnings = consistency.warning
    ? [...decision.warnings, consistency.warning]
    : decision.warnings;
  if (consistency.warning) logger.log(`Advarsel: ${consistency.warning}`);
  if (!consistency.ok) {
    const reason = consistency.reason as string;
    logger.log(`FEIL: ${reason}`);
    return {
      mode: "write",
      wrote: false,
      plannedFiles,
      appliedFiles: [],
      reasons: decision.reasons,
      warnings,
      errors: [reason],
      targetHost: decision.targetHost,
    };
  }

  logger.log(`MIGRERER mot Supabase (dev) via ${connection.source} …`);
  const execute =
    options.executeMigrations ?? (await import("./migratePgExecutor")).executeMigrationsWithPg;
  const { appliedFiles, error } = await execute({
    connectionString: connection.connectionString as string,
    dir,
    files: plannedFiles,
    logger,
  });

  const errors = error ? [error] : [];
  if (error) logger.log(`FEIL: ${error}`);
  const wrote = errors.length === 0 && appliedFiles.length === plannedFiles.length;
  logger.log(
    `Kjørt ${appliedFiles.length} av ${plannedFiles.length} migrasjoner. Resultat: ${wrote ? "OK" : "FEIL"}.`,
  );

  return {
    mode: "write",
    wrote,
    plannedFiles,
    appliedFiles,
    reasons: decision.reasons,
    warnings,
    errors,
    targetHost: decision.targetHost,
  };
}

/**
 * Bygger en Markdown-oppsummering (for GitHub Actions Step Summary) av en migreringskjøring.
 * Inneholder INGEN secrets/connection-string – kun modus, mål (host), filliste, status og neste steg.
 * Ren funksjon.
 */
export function formatMigrationStepSummary(result: MigrateRunResult): string {
  const status =
    result.mode === "write"
      ? result.wrote
        ? "✅ migrering fullført"
        : "❌ migrering feilet"
      : result.mode === "blocked"
        ? "⛔ blokkert (ingen migrering)"
        : "ℹ️ dry-run (ingenting kjørt)";

  const target = result.targetHost ? `development (\`${result.targetHost}\`)` : "development";

  const lines: string[] = [
    "## Supabase dev-migrering",
    "",
    `- **Modus:** \`${result.mode}\``,
    `- **Mål:** ${target}`,
    `- **Migrasjonsfiler funnet:** ${result.plannedFiles.length}`,
    `- **Status:** ${status}`,
    "",
    "### Planlagte migrasjoner (kjørerekkefølge)",
  ];

  if (result.plannedFiles.length === 0) {
    lines.push("_Ingen `.sql`-filer funnet i `supabase/migrations/`._");
  } else {
    result.plannedFiles.forEach((file, index) => lines.push(`${index + 1}. \`${file}\``));
  }

  if (result.mode === "write") {
    lines.push("", "### Kjørte migrasjoner");
    if (result.appliedFiles.length === 0) {
      lines.push("_Ingen migrasjoner ble kjørt._");
    } else {
      for (const file of result.appliedFiles) lines.push(`- \`${file}\``);
    }
  }

  if (result.reasons.length > 0) {
    lines.push("", "### Begrunnelse");
    for (const reason of result.reasons) lines.push(`- ${reason}`);
  }
  if (result.warnings.length > 0) {
    lines.push("", "### Advarsler");
    for (const warning of result.warnings) lines.push(`- ⚠️ ${warning}`);
  }
  if (result.errors.length > 0) {
    lines.push("", "### Feil");
    for (const error of result.errors) lines.push(`- ❌ ${error}`);
  }

  lines.push(
    "",
    "### Neste steg",
    "Kun etter **vellykket** migrering: kjør **Matvaretabellen dev-seed**-workflowen i **dry-run** " +
      "før eventuell faktisk seeding.",
    "",
  );
  return lines.join("\n");
}
