import { describe, expect, it, vi } from "vitest";
import {
  checkMigrationTargetConsistency,
  defaultMigrationsDir,
  evaluateMigrationGuard,
  formatMigrationStepSummary,
  listMigrationFiles,
  resolveMigrationConnection,
  runSupabaseDevMigrations,
  sortMigrationFiles,
  type ExecuteMigrations,
  type MigrateEnv,
} from "./devMigrate";

/**
 * Et komplett, gyldig write-miljø: SUPABASE_URL og SUPABASE_DB_URL peker på SAMME dev-prosjekt
 * (ref `devtestproject1234`, host inneholder "test" → ser tydelig ut som dev/test).
 */
const DEV_REF = "devtestproject1234";
const WRITE_ENV: MigrateEnv = {
  MIGRATE_DRY_RUN: "false",
  MIGRATE_ALLOW: "true",
  MIGRATE_CONFIRM_TARGET: "DEV",
  NODE_ENV: "development",
  SUPABASE_URL: `https://${DEV_REF}.supabase.co`,
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key",
  SUPABASE_DB_URL: `postgresql://postgres:pwd@db.${DEV_REF}.supabase.co:5432/postgres?sslmode=require`,
};

/** Executor som feiler hvis den kalles (verifiserer at write-fasen IKKE nås). */
const throwingExecutor: ExecuteMigrations = () => {
  throw new Error("executeMigrations skal ikke kalles i dry-run/blocked/uten tilkobling");
};

const FAKE_FILES = ["20260607120000_a.sql", "20260607130000_b.sql"];
const fakeListFiles = (): string[] => [...FAKE_FILES];

describe("evaluateMigrationGuard", () => {
  it("dry-run er default (tomt miljø) – ingen migrering", () => {
    const decision = evaluateMigrationGuard({});
    expect(decision.mode).toBe("dry-run");
    expect(decision.reasons.some((r) => r.includes("dry_run"))).toBe(true);
  });

  it("dry_run=false + allow_migrate=true + confirm_target=DEV + env → write", () => {
    expect(evaluateMigrationGuard(WRITE_ENV).mode).toBe("write");
  });

  it("allow_migrate=false blokkerer write (faller tilbake til dry-run)", () => {
    const decision = evaluateMigrationGuard({ ...WRITE_ENV, MIGRATE_ALLOW: "false" });
    expect(decision.mode).toBe("dry-run");
    expect(decision.mode).not.toBe("write");
    expect(decision.reasons.some((r) => r.includes("allow_migrate"))).toBe(true);
  });

  it("manglende confirm_target blokkerer write", () => {
    const { MIGRATE_CONFIRM_TARGET: _omit, ...withoutConfirm } = WRITE_ENV;
    const decision = evaluateMigrationGuard(withoutConfirm);
    expect(decision.mode).toBe("blocked");
    expect(decision.reasons.some((r) => r.includes("confirm_target"))).toBe(true);
  });

  it("feil confirm_target (ikke DEV) blokkerer write", () => {
    const decision = evaluateMigrationGuard({ ...WRITE_ENV, MIGRATE_CONFIRM_TARGET: "prod" });
    expect(decision.mode).toBe("blocked");
    expect(decision.reasons.some((r) => r.includes("confirm_target"))).toBe(true);
  });

  it("NODE_ENV=production blokkerer write", () => {
    const decision = evaluateMigrationGuard({ ...WRITE_ENV, NODE_ENV: "production" });
    expect(decision.mode).toBe("blocked");
    expect(decision.reasons.some((r) => r.includes("production"))).toBe(true);
  });

  it("manglende SUPABASE_URL blokkerer write med tydelig feil", () => {
    const { SUPABASE_URL: _omit, ...withoutUrl } = WRITE_ENV;
    const decision = evaluateMigrationGuard(withoutUrl);
    expect(decision.mode).toBe("blocked");
    expect(decision.reasons.some((r) => r.includes("SUPABASE_URL"))).toBe(true);
  });

  it("manglende SUPABASE_SERVICE_ROLE_KEY blokkerer write med tydelig feil", () => {
    const { SUPABASE_SERVICE_ROLE_KEY: _omit, ...withoutKey } = WRITE_ENV;
    const decision = evaluateMigrationGuard(withoutKey);
    expect(decision.mode).toBe("blocked");
    expect(decision.reasons.some((r) => r.includes("SUPABASE_SERVICE_ROLE_KEY"))).toBe(true);
  });

  it("advarer når URL ikke åpenbart er dev/test (men blokkerer ikke)", () => {
    const decision = evaluateMigrationGuard({
      ...WRITE_ENV,
      SUPABASE_URL: "https://abcdefgh.supabase.co",
    });
    expect(decision.mode).toBe("write");
    expect(decision.warnings.length).toBeGreaterThan(0);
    expect(decision.targetHost).toBe("abcdefgh.supabase.co");
  });
});

describe("listMigrationFiles / sortMigrationFiles", () => {
  it("lister repoets faktiske migrasjoner som sorterte .sql-filer", () => {
    const files = listMigrationFiles();
    expect(files.length).toBeGreaterThan(0);
    expect(files.every((f) => f.endsWith(".sql"))).toBe(true);
    expect(files).toEqual([...files].sort());
  });

  it("sorterer deterministisk uavhengig av input-rekkefølge", () => {
    const scrambled = ["20260607130000_b.sql", "20260607120000_a.sql", "20260607190000_z.sql"];
    const expected = ["20260607120000_a.sql", "20260607130000_b.sql", "20260607190000_z.sql"];
    expect(sortMigrationFiles(scrambled)).toEqual(expected);
    // Idempotent og uavhengig av input-permutasjon.
    expect(sortMigrationFiles([...scrambled].reverse())).toEqual(expected);
    expect(sortMigrationFiles(expected)).toEqual(expected);
  });

  it("defaultMigrationsDir peker på supabase/migrations", () => {
    expect(defaultMigrationsDir().replace(/\\/g, "/")).toMatch(/supabase\/migrations$/);
  });
});

describe("resolveMigrationConnection", () => {
  it("bruker SUPABASE_DB_URL når satt", () => {
    const result = resolveMigrationConnection({ SUPABASE_DB_URL: "postgres://x" });
    expect(result.connectionString).toBe("postgres://x");
    expect(result.source).toBe("SUPABASE_DB_URL");
    expect(result.error).toBeUndefined();
  });

  it("faller tilbake til DATABASE_URL", () => {
    const result = resolveMigrationConnection({ DATABASE_URL: "postgres://y" });
    expect(result.connectionString).toBe("postgres://y");
    expect(result.source).toBe("DATABASE_URL");
  });

  it("manglende env-vars gir tydelig feil (ingen tilkobling)", () => {
    const result = resolveMigrationConnection({});
    expect(result.connectionString).toBeUndefined();
    expect(result.error).toMatch(/SUPABASE_DB_URL/);
  });
});

describe("checkMigrationTargetConsistency", () => {
  it("samme prosjekt-ref (direkte host) → ok, ingen advarsel", () => {
    const result = checkMigrationTargetConsistency(
      `https://${DEV_REF}.supabase.co`,
      `postgresql://postgres:pwd@db.${DEV_REF}.supabase.co:5432/postgres`,
    );
    expect(result.ok).toBe(true);
    expect(result.warning).toBeUndefined();
  });

  it("samme prosjekt-ref (pooler-brukernavn) → ok", () => {
    const result = checkMigrationTargetConsistency(
      `https://${DEV_REF}.supabase.co`,
      `postgresql://postgres.${DEV_REF}:pwd@aws-0-eu-north-1.pooler.supabase.com:6543/postgres`,
    );
    expect(result.ok).toBe(true);
  });

  it("ulik prosjekt-ref → blokkerer (peker på FEIL database)", () => {
    const result = checkMigrationTargetConsistency(
      `https://${DEV_REF}.supabase.co`,
      "postgresql://postgres:pwd@db.someotherproject99.supabase.co:5432/postgres",
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/ANNET Supabase-prosjekt/);
    expect(result.reason).toContain("someotherproject99");
  });

  it("ukjent DB-host men kjent SUPABASE_URL → advarsel, ikke blokkering", () => {
    const result = checkMigrationTargetConsistency(
      `https://${DEV_REF}.supabase.co`,
      "postgres://postgres:postgres@localhost:5432/etisk_mat_test",
    );
    expect(result.ok).toBe(true);
    expect(result.warning).toBeDefined();
  });

  it("localhost begge veier → ok, ingen advarsel (ingenting å sammenligne)", () => {
    const result = checkMigrationTargetConsistency(
      undefined,
      "postgres://postgres:postgres@localhost:5432/etisk_mat_test",
    );
    expect(result.ok).toBe(true);
    expect(result.warning).toBeUndefined();
  });
});

describe("runSupabaseDevMigrations", () => {
  it("dry-run som standard: kjører ingenting, kaller ikke executor", async () => {
    const result = await runSupabaseDevMigrations({
      env: {},
      logger: { log: () => {} },
      listFiles: fakeListFiles,
      executeMigrations: throwingExecutor,
    });
    expect(result.mode).toBe("dry-run");
    expect(result.wrote).toBe(false);
    expect(result.appliedFiles).toEqual([]);
    expect(result.plannedFiles).toEqual(FAKE_FILES);
  });

  it("blokkerer i production uten å kalle executor", async () => {
    const result = await runSupabaseDevMigrations({
      env: { ...WRITE_ENV, NODE_ENV: "production" },
      logger: { log: () => {} },
      listFiles: fakeListFiles,
      executeMigrations: throwingExecutor,
    });
    expect(result.mode).toBe("blocked");
    expect(result.wrote).toBe(false);
  });

  it("write-modus uten DB-tilkobling: tydelig feil, kaller ikke executor", async () => {
    const { SUPABASE_DB_URL: _omit, ...noDbUrl } = WRITE_ENV;
    const result = await runSupabaseDevMigrations({
      env: noDbUrl,
      logger: { log: () => {} },
      listFiles: fakeListFiles,
      executeMigrations: throwingExecutor,
    });
    expect(result.mode).toBe("write");
    expect(result.wrote).toBe(false);
    expect(result.errors.some((e) => e.includes("SUPABASE_DB_URL"))).toBe(true);
  });

  it("write-modus blokkerer når DB-tilkoblingen peker på et ANNET prosjekt enn SUPABASE_URL", async () => {
    const result = await runSupabaseDevMigrations({
      env: {
        ...WRITE_ENV,
        SUPABASE_DB_URL:
          "postgresql://postgres:pwd@db.someotherproject99.supabase.co:5432/postgres",
      },
      logger: { log: () => {} },
      listFiles: fakeListFiles,
      executeMigrations: throwingExecutor,
    });
    expect(result.mode).toBe("write");
    expect(result.wrote).toBe(false);
    expect(result.appliedFiles).toEqual([]);
    expect(result.errors.some((e) => e.includes("ANNET Supabase-prosjekt"))).toBe(true);
  });

  it("write-modus kjører alle planlagte filer i sortert rekkefølge via injisert executor", async () => {
    const executeMigrations = vi.fn<ExecuteMigrations>(async ({ files }) => ({
      appliedFiles: files,
    }));
    const result = await runSupabaseDevMigrations({
      env: WRITE_ENV,
      logger: { log: () => {} },
      listFiles: fakeListFiles,
      executeMigrations,
    });
    expect(result.mode).toBe("write");
    expect(result.wrote).toBe(true);
    expect(result.appliedFiles).toEqual(FAKE_FILES);
    expect(executeMigrations).toHaveBeenCalledTimes(1);
    expect(executeMigrations.mock.calls[0]?.[0].files).toEqual(FAKE_FILES);
    expect(executeMigrations.mock.calls[0]?.[0].connectionString).toBe(WRITE_ENV.SUPABASE_DB_URL);
  });

  it("write-modus stopper og rapporterer ved SQL-feil (wrote=false)", async () => {
    const executeMigrations: ExecuteMigrations = async ({ files }) => ({
      appliedFiles: files.slice(0, 1),
      error: `${files[1]}: syntax error`,
    });
    const result = await runSupabaseDevMigrations({
      env: WRITE_ENV,
      logger: { log: () => {} },
      listFiles: fakeListFiles,
      executeMigrations,
    });
    expect(result.mode).toBe("write");
    expect(result.wrote).toBe(false);
    expect(result.appliedFiles).toEqual(FAKE_FILES.slice(0, 1));
    expect(result.errors.some((e) => e.includes("syntax error"))).toBe(true);
  });
});

describe("formatMigrationStepSummary", () => {
  it("dry-run: viser modus, mål, antall, fil-liste og neste steg (seed dry-run)", async () => {
    const result = await runSupabaseDevMigrations({
      env: { SUPABASE_URL: "https://dev-project.supabase.co" },
      logger: { log: () => {} },
      listFiles: fakeListFiles,
      executeMigrations: throwingExecutor,
    });
    const summary = formatMigrationStepSummary(result);
    expect(summary).toContain("## Supabase dev-migrering");
    expect(summary).toContain("`dry-run`");
    expect(summary).toContain("development");
    expect(summary).toContain("**Migrasjonsfiler funnet:** 2");
    expect(summary).toContain("`20260607120000_a.sql`");
    expect(summary).toContain("Matvaretabellen dev-seed");
    expect(summary).toContain("dry-run");
    // Ingen "Kjørte migrasjoner"-seksjon i dry-run.
    expect(summary).not.toContain("### Kjørte migrasjoner");
  });

  it("write: inkluderer kjørte migrasjoner og fullført-status", async () => {
    const result = await runSupabaseDevMigrations({
      env: WRITE_ENV,
      logger: { log: () => {} },
      listFiles: fakeListFiles,
      executeMigrations: async ({ files }) => ({ appliedFiles: files }),
    });
    const summary = formatMigrationStepSummary(result);
    expect(summary).toContain("`write`");
    expect(summary).toContain("### Kjørte migrasjoner");
    expect(summary).toContain("✅ migrering fullført");
  });
});
