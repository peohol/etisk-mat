import { IngredientReviewDecision, type IngredientReviewDecisionType } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { loadPipelineAdminData, type PipelineIngredientDraftView } from "./pipeline-admin";

/**
 * Datalag for admin-ingrediens-reviewkøen (byggekloss 2, ADR 0059/0062/0066).
 *
 * «Supabase som fasit, filer som innboks»: pipeline-utkastene (create_new) leses fra fil-køen, mens
 * admins beslutninger bor i Supabase. Her ligger de RENE, testbare hjelperne – selve Supabase-
 * skrivingen skjer i server-actionsene, og fil-/Supabase-innlesingen i page-/lib-laget.
 */

export interface CanonicalIngredientOption {
  id: string;
  canonicalName: string;
  category: string;
}

export interface CanonicalCategoryGroup {
  category: string;
  ingredients: CanonicalIngredientOption[];
}

/** Grupperer kanoniske ingredienser etter kategori, sortert (kategori + navn) – ren funksjon. */
export function groupCanonicalByCategory(
  ingredients: readonly CanonicalIngredientOption[],
): CanonicalCategoryGroup[] {
  const byCategory = new Map<string, CanonicalIngredientOption[]>();
  for (const ingredient of ingredients) {
    const list = byCategory.get(ingredient.category) ?? [];
    list.push(ingredient);
    byCategory.set(ingredient.category, list);
  }
  return [...byCategory.entries()]
    .map(([category, list]) => ({
      category,
      ingredients: [...list].sort((a, b) => a.canonicalName.localeCompare(b.canonicalName, "nb")),
    }))
    .sort((a, b) => a.category.localeCompare(b.category, "nb"));
}

/**
 * Match-målene admin kan slå et utkast sammen med: hele det kanoniske korpuset (Matvaretabellen-
 * importen), gruppert etter kategori. Bygges fra den delte importen – deterministisk.
 */
export function canonicalIngredientsByCategory(): CanonicalCategoryGroup[] {
  return groupCanonicalByCategory(
    matvaretabellenImport.ingredients.map((ingredient) => ({
      id: ingredient.id,
      canonicalName: ingredient.canonicalName,
      category: ingredient.category,
    })),
  );
}

/** Et utkast som er ferdig vurdert, med admins beslutning. */
export interface ReviewedDraftView extends PipelineIngredientDraftView {
  decision: IngredientReviewDecision;
}

/** Hvor lenge en ferdig vurdering vises i «Ferdig vurdert» (angrefristen) før den anses konklusiv. */
export const DECIDED_VISIBLE_MS = 24 * 60 * 60 * 1000;

/**
 * Deler utkastene i «venter på review» og «vurdert» basert på beslutningene – ren funksjon.
 *
 * Angrefrist (ADR 0152): når `now` oppgis, vises en ferdig vurdering i `decided` KUN i 24 timer etter
 * beslutningen (`updatedAt`). Da kan admin angre eller justere; etterpå anses vurderingen som
 * konklusiv og forsvinner fra listen (uten dette ville «Ferdig vurdert» vokst uten grense).
 * Beslutningen selv består – utkastet blir ALDRI pending igjen av at fristen løper ut.
 */
export function splitReviewQueue(
  drafts: readonly PipelineIngredientDraftView[],
  decisions: readonly IngredientReviewDecision[],
  now?: string,
): { pending: PipelineIngredientDraftView[]; decided: ReviewedDraftView[] } {
  const byIngredient = new Map(decisions.map((decision) => [decision.ingredientId, decision]));
  const cutoff = now !== undefined ? Date.parse(now) - DECIDED_VISIBLE_MS : undefined;
  const pending: PipelineIngredientDraftView[] = [];
  const decided: ReviewedDraftView[] = [];
  for (const draft of drafts) {
    const decision = byIngredient.get(draft.id);
    if (!decision) {
      pending.push(draft);
      continue;
    }
    if (cutoff !== undefined) {
      const decidedAt = Date.parse(decision.updatedAt);
      // Uparsbar dato behandles som fersk (vis den – ærligst når klokken ikke kan avgjøre).
      if (Number.isFinite(decidedAt) && decidedAt < cutoff) continue;
    }
    decided.push({ ...draft, decision });
  }
  return { pending, decided };
}

/**
 * Behold match-id-en KUN når beslutningen faktisk er `matched_existing`. Match-nedtrekket deler skjema
 * med «godkjenn som ny»/«avvis», så et tidligere valgt (stale) nedtrekksvalg ville ellers blitt sendt
 * med og fått Zod til å avvise en ikke-match-beslutning med match (Codex P2, PR #160).
 */
export function matchIdForDecision(
  decision: IngredientReviewDecisionType,
  rawMatchId: string,
): string {
  return decision === "matched_existing" ? rawMatchId : "";
}

export interface IngredientReviewDecisionInput {
  ingredientId: string;
  decision: IngredientReviewDecisionType;
  matchedIngredientId?: string;
  notes?: string;
}

/**
 * Bygger og VALIDERER en `IngredientReviewDecision` fra admin-input. Tomme strenger (skjema-felt som
 * ikke ble fylt ut) tolkes som «ikke oppgitt». Kaster (ZodError) ved ugyldig kombinasjon – f.eks.
 * `matched_existing` uten match, eller en match satt på en ikke-match-beslutning.
 */
export function buildIngredientReviewDecision(
  input: IngredientReviewDecisionInput,
  opts: { id: string; now: string; reviewedBy?: string },
): IngredientReviewDecision {
  const matchedIngredientId = input.matchedIngredientId?.trim() || undefined;
  const notes = input.notes?.trim() || undefined;
  const reviewedBy = opts.reviewedBy?.trim() || undefined;
  return IngredientReviewDecision.parse({
    id: opts.id,
    ingredientId: input.ingredientId,
    decision: input.decision,
    ...(matchedIngredientId ? { matchedIngredientId } : {}),
    ...(notes ? { notes } : {}),
    ...(reviewedBy ? { reviewedBy } : {}),
    createdAt: opts.now,
    updatedAt: opts.now,
  });
}

export { loadPipelineAdminData };
export type { PipelineIngredientDraftView };
