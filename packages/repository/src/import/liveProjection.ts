// Sikkerhetsvakt + repository-bygger for admin-handlingen «gjør en publisert oppskrift synlig i
// katalogen» (ADR 0172).
//
// Handlingen projiserer ÉN publisert oppskrift til den live Supabase-katalogen (via
// `projectPublishedRecipe`). Den ARVER de samme vaktene som dev-seedene (`evaluateDevSeedGuard`): den
// samme funksjonen avgjør om skriving er tillatt, med de samme kravene til Supabase-URL + service-role-
// nøkkel. Forskjellen fra CLI-seeden er hvordan «ikke produksjon» håndheves i web-runtime (se under).

import { evaluateDevSeedGuard } from "./devSeed";
import { SupabaseSourceRecordRepository } from "../supabase/sourceRecordRepository";
import { SupabaseSourceSnapshotRepository } from "../supabase/sourceSnapshotRepository";
import { SupabaseEvidenceItemRepository } from "../supabase/evidenceItemRepository";
import { SupabaseIngredientRepository } from "../supabase/ingredientRepository";
import { SupabaseAttributeProvenanceRepository } from "../supabase/attributeProvenanceRepository";
import { SupabaseProvenanceRunRepository } from "../supabase/provenanceRunRepository";
import { SupabaseRecipeRepository } from "../supabase/recipeRepository";
import type { SupabaseClient } from "../supabase/client";
import type { PublishedCorpusSeedRepositories } from "./publishedCorpusSeed";

/** Miljøvariablene «gjør synlig»-vakten leser (subset av `process.env`). */
export interface LiveProjectionEnv {
  SUPABASE_URL?: string;
  NEXT_PUBLIC_SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  /**
   * Eksplisitt opt-in (repo-eier setter den KUN i ikke-produksjons-miljøer, f.eks. Vercel Preview).
   * Speiler `ALLOW_DEV_SEED`-opt-in-en til dev-seedene: uten den skriver handlingen aldri, så en
   * feilkonfigurert deploy kan ikke projisere.
   */
  ALLOW_LIVE_PROJECTION?: string;
  /** Kill-switch: `"true"` blokkerer handlingen uansett (nødstopp). */
  DISABLE_LIVE_PROJECTION?: string;
}

export type LiveProjectionMode = "write" | "blocked";

export interface LiveProjectionDecision {
  mode: LiveProjectionMode;
  /** Hvorfor blokkert (eller hvorfor skriving tillates). */
  reasons: string[];
  /** Ikke-blokkerende advarsler (arvet fra dev-seed-vakten). */
  warnings: string[];
  /** Host fra Supabase-URL (for logging – ALDRI nøkkelen). */
  targetHost?: string;
}

/**
 * Avgjør om «gjør synlig»-handlingen har lov til å skrive. ARVER dev-seed-vakten
 * (`evaluateDevSeedGuard`): vår opt-in `ALLOW_LIVE_PROJECTION` mappes til dens `ALLOW_DEV_SEED`, og de
 * samme kravene til Supabase-URL + service-role-nøkkel gjelder.
 *
 * Produksjonsvern i web-runtime: dev-seed-vakten blokkerer `NODE_ENV=production`. Det fungerer for
 * CLI-seeden (kjøres i CI der NODE_ENV ikke er production), men Next TVINGER `NODE_ENV=production` på
 * ALLE deploys (også Vercel Preview), så den sjekken ville blokkert handlingen overalt utenom lokal
 * `next dev` – og den sier uansett ingenting om Supabase-MÅLET. Vi sender derfor bevisst IKKE Next sin
 * `NODE_ENV` inn i vakten. Produksjonsvernet er i stedet den eksplisitte opt-in-en, som repo-eier
 * scoper til ikke-produksjons-miljøer (det finnes i dag kun ett Supabase-dev/test-prosjekt, ADR 0047).
 * Se ADR 0172.
 */
export function evaluateLiveProjectionGuard(env: LiveProjectionEnv): LiveProjectionDecision {
  if (env.DISABLE_LIVE_PROJECTION === "true") {
    return {
      mode: "blocked",
      reasons: ["«Gjør synlig» er midlertidig slått av i dette miljøet (DISABLE_LIVE_PROJECTION)."],
      warnings: [],
    };
  }

  const decision = evaluateDevSeedGuard(
    {
      SUPABASE_URL: env.SUPABASE_URL,
      NEXT_PUBLIC_SUPABASE_URL: env.NEXT_PUBLIC_SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY,
      // Vår opt-in mappes til dev-seed-vaktens opt-in. NODE_ENV utelates bevisst (se doc over).
      ALLOW_DEV_SEED: env.ALLOW_LIVE_PROJECTION,
    },
    // Matvaretabellen-kilden (FK-grunnlaget) er alltid approved/full/nutrition i korpuset.
    { sourceApproved: true },
  );

  return {
    mode: decision.mode === "write" ? "write" : "blocked",
    reasons: decision.reasons,
    warnings: decision.warnings,
    ...(decision.targetHost !== undefined ? { targetHost: decision.targetHost } : {}),
  };
}

/**
 * Bygger de 7 Supabase-repositoryene `projectPublishedRecipe` trenger fra en ferdig service-role-klient
 * (web-appen har allerede en via `createSupabaseAdminClient`). Samme sett som eksempel-/korpus-seedene.
 */
export function buildPublishedCorpusRepositoriesFromClient(
  client: SupabaseClient,
): PublishedCorpusSeedRepositories {
  return {
    sourceRecords: SupabaseSourceRecordRepository.fromSupabaseClient(client),
    sourceSnapshots: SupabaseSourceSnapshotRepository.fromSupabaseClient(client),
    evidence: SupabaseEvidenceItemRepository.fromSupabaseClient(client),
    ingredients: SupabaseIngredientRepository.fromSupabaseClient(client),
    attributeProvenance: SupabaseAttributeProvenanceRepository.fromSupabaseClient(client),
    provenanceRuns: SupabaseProvenanceRunRepository.fromSupabaseClient(client),
    recipes: SupabaseRecipeRepository.fromSupabaseClient(client),
  };
}
