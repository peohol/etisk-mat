// Guarded dev-seed for den kontrollerte Matvaretabellen-testimporten.
//
// Gjør det MULIG og TRYGT å seede de 5 testingrediensene til et SENERE Supabase **dev/test**-prosjekt,
// uten å faktisk kjøre mot live Supabase her. All skriving krever eksplisitt opt-in. Standard er
// dry-run (planlegg + skriv ut, men ikke skriv). Gjør ingen Matvaretabellen-API-kall, importerer ikke
// flere ingredienser, publiserer ingenting, endrer ingen scoringformler.
//
// Sikkerhetsbarrierer (skriving NEKTES med mindre alle er oppfylt):
//  - `ALLOW_DEV_SEED=true` må være satt (ellers dry-run).
//  - `NODE_ENV !== "production"`.
//  - `SUPABASE_URL` (eller `NEXT_PUBLIC_SUPABASE_URL`) og `SUPABASE_SERVICE_ROLE_KEY` må finnes.
//  - Matvaretabellen-`SourceRecord` må være `approved` + `full` + dekke `nutrition`.
//  - `SEED_DRY_RUN=true` eller `--dry-run` tvinger dry-run selv med opt-in.
//
// Logikken her er ren og testbar uten live Supabase (repo-byggeren er injiserbar). Se runbook:
// docs/runbooks/seed-matvaretabellen-dev.md.

import type { SourceRecord } from "@etisk-mat/domain";
import { createSupabaseServerClient } from "../supabase/client";
import { SupabaseSourceRecordRepository } from "../supabase/sourceRecordRepository";
import { SupabaseSourceSnapshotRepository } from "../supabase/sourceSnapshotRepository";
import { SupabaseEvidenceItemRepository } from "../supabase/evidenceItemRepository";
import { SupabaseIngredientRepository } from "../supabase/ingredientRepository";
import { SupabaseAttributeProvenanceRepository } from "../supabase/attributeProvenanceRepository";
import { SupabaseProvenanceRunRepository } from "../supabase/provenanceRunRepository";
import type { PersistMatvaretabellenResult } from "./matvaretabellen";
import {
  createFixtureIdToUuidMapper,
  prepareMatvaretabellenTestImport,
  seedMatvaretabellenTestImport,
  type MatvaretabellenSeedRepositories,
  type PreparedMatvaretabellenImport,
} from "./seedMatvaretabellenTestImport";

/** Miljøvariablene dev-seeden leser (subset av `process.env`). */
export interface DevSeedEnv {
  ALLOW_DEV_SEED?: string;
  NODE_ENV?: string;
  SUPABASE_URL?: string;
  NEXT_PUBLIC_SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SEED_DRY_RUN?: string;
}

export type DevSeedMode = "dry-run" | "write" | "blocked";

export interface DevSeedGuardInput {
  /** `--dry-run`-flagg (CLI). Tvinger dry-run. */
  dryRunFlag?: boolean;
  /** Er Matvaretabellen-kilden vi er i ferd med å skrive `approved`+`full`+`nutrition`? */
  sourceApproved: boolean;
}

export interface DevSeedDecision {
  mode: DevSeedMode;
  /** Hvorfor blokkert, eller hvorfor dry-run. */
  reasons: string[];
  /** Ikke-blokkerende advarsler (f.eks. URL ser ikke åpenbart ut som dev). */
  warnings: string[];
  /** Host fra Supabase-URL (for logging – ALDRI nøkkelen). */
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
 * Avgjør hvilken modus dev-seeden skal kjøre i ut fra miljø + flagg. Ren funksjon: ingen I/O.
 * Standard (uten `ALLOW_DEV_SEED=true`) er ALLTID dry-run. Skriving krever eksplisitt opt-in OG at
 * alle barrierer er oppfylt.
 */
export function evaluateDevSeedGuard(env: DevSeedEnv, input: DevSeedGuardInput): DevSeedDecision {
  const url = env.SUPABASE_URL ?? env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  const allow = env.ALLOW_DEV_SEED === "true";
  const seedDryRun = env.SEED_DRY_RUN === "true";
  const isProduction = env.NODE_ENV === "production";

  const warnings: string[] = [];
  const targetHost = safeHost(url);
  if (url !== undefined && !looksLikeDevTarget(url)) {
    warnings.push(
      "Supabase-URL ser ikke åpenbart ut som dev/test – kontrollér MANUELT at dette ikke er produksjon.",
    );
  }

  const wantsWrite = allow && input.dryRunFlag !== true && !seedDryRun;
  if (!wantsWrite) {
    const reasons: string[] = [];
    if (!allow) reasons.push('ALLOW_DEV_SEED er ikke "true" → dry-run (ingen skriving).');
    if (input.dryRunFlag === true) reasons.push("--dry-run angitt → dry-run.");
    if (seedDryRun) reasons.push("SEED_DRY_RUN=true → dry-run.");
    return { mode: "dry-run", reasons, warnings, targetHost };
  }

  // Skriving er forespurt: alle barrierer må passere.
  const blockers: string[] = [];
  if (isProduction) {
    blockers.push("NODE_ENV=production → skriving mot produksjon er ikke tillatt.");
  }
  if (!input.sourceApproved) {
    blockers.push(
      "Matvaretabellen-SourceRecord er ikke approved/full/nutrition → skriving nektet.",
    );
  }
  if (!url) {
    blockers.push("SUPABASE_URL / NEXT_PUBLIC_SUPABASE_URL mangler → kan ikke koble til.");
  }
  if (!serviceKey) {
    blockers.push("SUPABASE_SERVICE_ROLE_KEY mangler → kan ikke koble til.");
  }
  if (blockers.length > 0) {
    return { mode: "blocked", reasons: blockers, warnings, targetHost };
  }
  return {
    mode: "write",
    reasons: ["ALLOW_DEV_SEED=true og alle barrierer oppfylt → skriver til dev-Supabase."],
    warnings,
    targetHost,
  };
}

/** Antall rader seeden VIL skrive (uavhengig av modus). */
export interface SeedPlanCounts {
  sourceRecord: number;
  sourceSnapshots: number;
  provenanceRun: number;
  ingredients: number;
  evidence: number;
  attributeProvenance: number;
}

export function describeMatvaretabellenSeedPlan(
  prepared: PreparedMatvaretabellenImport,
): SeedPlanCounts {
  return {
    sourceRecord: 1,
    sourceSnapshots: prepared.sourceSnapshots.length,
    provenanceRun: 1,
    ingredients: prepared.importData.ingredients.length,
    evidence: prepared.importData.evidence.length,
    attributeProvenance: prepared.importData.attributeProvenance.length,
  };
}

/** Er kilden vi seeder faktisk godkjent for `nutrition` (approved + full)? */
export function isMatvaretabellenSourceApproved(record: SourceRecord): boolean {
  return (
    record.approvalStatus === "approved" &&
    record.allowedUse === "full" &&
    record.allowedForDimensions.includes("nutrition")
  );
}

/**
 * Bygger de 6 Supabase-repositoryene fra en service-role-klient (kun i write-modus). Klienten kobles
 * til SAMME target som guarden ble evaluert mot (den oppgitte `env`), ikke det `process.env`
 * tilfeldigvis peker på – ellers kunne guarden godkjent ett mål og skrivingen truffet et annet.
 */
export function buildSupabaseSeedRepositories(env: DevSeedEnv): MatvaretabellenSeedRepositories {
  const client = createSupabaseServerClient({
    url: env.SUPABASE_URL ?? env.NEXT_PUBLIC_SUPABASE_URL,
    serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY,
  });
  return {
    sourceRecords: SupabaseSourceRecordRepository.fromSupabaseClient(client),
    sourceSnapshots: SupabaseSourceSnapshotRepository.fromSupabaseClient(client),
    evidence: SupabaseEvidenceItemRepository.fromSupabaseClient(client),
    ingredients: SupabaseIngredientRepository.fromSupabaseClient(client),
    attributeProvenance: SupabaseAttributeProvenanceRepository.fromSupabaseClient(client),
    provenanceRuns: SupabaseProvenanceRunRepository.fromSupabaseClient(client),
  };
}

export interface DevSeedLogger {
  log(line: string): void;
}

const consoleLogger: DevSeedLogger = {
  log: (line) => console.log(line),
};

export interface RunDevSeedOptions {
  env: DevSeedEnv;
  /** `--dry-run`-flagg. */
  dryRun?: boolean;
  logger?: DevSeedLogger;
  /**
   * Injiserbar for test (default: ekte Supabase-repos fra service-role-klient). Mottar den GUARDEDE
   * `env`-en, slik at en custom builder kobler til samme target som guarden validerte.
   */
  buildRepositories?: (env: DevSeedEnv) => MatvaretabellenSeedRepositories;
}

export interface DevSeedRunResult {
  mode: DevSeedMode;
  wrote: boolean;
  plan: SeedPlanCounts;
  reasons: string[];
  warnings: string[];
  persist?: PersistMatvaretabellenResult;
}

/**
 * Kjører dev-seeden: planlegger (alltid), evaluerer barrierene, og skriver KUN i write-modus via de
 * injiserte/Supabase-repositoryene. Logger en tydelig oppsummering før/etter. Gjør ingen
 * Matvaretabellen-API-kall (kun lokal snapshot-fixture via `prepare…`/`seed…`).
 */
export async function runMatvaretabellenDevSeed(
  options: RunDevSeedOptions,
): Promise<DevSeedRunResult> {
  const logger = options.logger ?? consoleLogger;
  const mapId = createFixtureIdToUuidMapper();
  const prepared = prepareMatvaretabellenTestImport({ mapId });
  const plan = describeMatvaretabellenSeedPlan(prepared);
  const sourceApproved = isMatvaretabellenSourceApproved(prepared.sourceRecord);
  const decision = evaluateDevSeedGuard(options.env, {
    dryRunFlag: options.dryRun,
    sourceApproved,
  });

  logger.log("== Matvaretabellen dev-seed ==");
  logger.log(`Modus: ${decision.mode}`);
  if (decision.targetHost !== undefined) {
    logger.log(
      `Mål (Supabase host): ${decision.targetHost} — KONTROLLÉR at dette er et DEV/test-prosjekt.`,
    );
  }
  for (const warning of decision.warnings) logger.log(`Advarsel: ${warning}`);
  logger.log(
    `Plan (remappet til UUID): SourceRecord ${plan.sourceRecord}, SourceSnapshots ${plan.sourceSnapshots}, ` +
      `ProvenanceRun ${plan.provenanceRun}, Ingredients ${plan.ingredients}, EvidenceItems ${plan.evidence}, ` +
      `AttributeProvenance ${plan.attributeProvenance}.`,
  );
  logger.log(
    `Invarianter: status=needs_review (aldri published), isExampleData=false, kilde=${prepared.expectedSourceRecordId}.`,
  );

  if (decision.mode === "blocked") {
    logger.log("BLOKKERT – ingenting skrives:");
    for (const reason of decision.reasons) logger.log(`  - ${reason}`);
    return {
      mode: "blocked",
      wrote: false,
      plan,
      reasons: decision.reasons,
      warnings: decision.warnings,
    };
  }

  if (decision.mode === "dry-run") {
    for (const reason of decision.reasons) logger.log(`  - ${reason}`);
    logger.log(
      "DRY-RUN – ingenting skrives. Sett ALLOW_DEV_SEED=true (og pek på et DEV-prosjekt) for å skrive.",
    );
    return {
      mode: "dry-run",
      wrote: false,
      plan,
      reasons: decision.reasons,
      warnings: decision.warnings,
    };
  }

  // write-modus
  logger.log("SKRIVER til Supabase (dev) …");
  const repositories = (options.buildRepositories ?? buildSupabaseSeedRepositories)(options.env);
  const { persist } = await seedMatvaretabellenTestImport(repositories, { mapId });

  logger.log("Resultat per fase (entitet: created/updated/skipped av total):");
  for (const phase of persist.phases) {
    logger.log(
      `  - ${phase.entity}: ${phase.created}/${phase.updated}/${phase.skipped} av ${phase.total}`,
    );
  }
  logger.log(
    `Skrevet=${persist.wrote}. Ingredienser ${persist.ingredientCount}, EvidenceItem ${persist.evidenceCount}, ` +
      `AttributeProvenance ${persist.attributeProvenanceCount}.`,
  );
  for (const caveat of persist.caveats) logger.log(`  caveat: ${caveat}`);
  for (const error of persist.errors) logger.log(`  FEIL: ${error}`);

  return {
    mode: "write",
    wrote: persist.wrote,
    plan,
    reasons: decision.reasons,
    warnings: decision.warnings,
    persist,
  };
}

/**
 * Bygger en Markdown-oppsummering (for GitHub Actions Step Summary) av et dev-seed-resultat.
 * Inneholder INGEN secrets og ikke hele datasettet – kun modus, plan-tellinger, per-fase-resultat
 * (created/updated/skipped) og caveats/feil. Ren funksjon.
 */
export function formatDevSeedStepSummary(result: DevSeedRunResult): string {
  const lines: string[] = [
    "## Matvaretabellen dev-seed",
    "",
    `- **Modus:** \`${result.mode}\``,
    `- **Mål:** dev/test`,
    `- **Skrevet:** \`${result.wrote}\``,
    "- **Omfang:** kun **5 testingredienser** – ingen fullimport, ingen produksjonsdata, " +
      "ingenting publiseres (`needs_review`).",
    "",
    "### Plan (antall rader)",
    "| Entitet | Antall |",
    "| --- | ---: |",
    `| SourceRecord | ${result.plan.sourceRecord} |`,
    `| SourceSnapshot | ${result.plan.sourceSnapshots} |`,
    `| ProvenanceRun | ${result.plan.provenanceRun} |`,
    `| Ingredient | ${result.plan.ingredients} |`,
    `| EvidenceItem | ${result.plan.evidence} |`,
    `| AttributeProvenance | ${result.plan.attributeProvenance} |`,
  ];

  if (result.persist !== undefined) {
    lines.push("", "### Resultat per fase", "| Entitet | created | updated | skipped | total |");
    lines.push("| --- | ---: | ---: | ---: | ---: |");
    for (const phase of result.persist.phases) {
      lines.push(
        `| ${phase.entity} | ${phase.created} | ${phase.updated} | ${phase.skipped} | ${phase.total} |`,
      );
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
  const caveats = result.persist?.caveats ?? [];
  if (caveats.length > 0) {
    lines.push("", "### Caveats");
    for (const caveat of caveats) lines.push(`- ${caveat}`);
  }
  const errors = result.persist?.errors ?? [];
  if (errors.length > 0) {
    lines.push("", "### Feil");
    for (const error of errors) lines.push(`- ❌ ${error}`);
  }

  lines.push("");
  return lines.join("\n");
}
