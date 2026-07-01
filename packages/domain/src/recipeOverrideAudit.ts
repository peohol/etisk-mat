import { z } from "zod";
import { Id, IsoDateTime } from "./common";
import { RecipeIngredient } from "./recipe";

/**
 * Append-only audit-logg for admin-redigeringer av publiserte oppskrifter (ADR 0132, slice 6 – speiler
 * audit-mønsteret i ADR 0122).
 *
 * «Umiddelbar»-sporet i redigeringsflaten lagrer den redigerte ingredienslista i `recipe_overrides` (ÉN
 * rad per oppskrift, siste vinner). To hull mot visjonens «audit/provenans + angre»:
 *  1. Angre fantes ikke – admin kunne ikke rulle tilbake en redigering.
 *  2. Overskriving mistet historikk – forrige ingrediensliste var borte.
 *
 * Denne loggen er det fullstendige hendelses-sporet ved siden av `recipe_overrides` (som forblir fasit
 * for «hva er den gjeldende lista»). Hver rad bærer et SNAPSHOT av ingredienslista hendelsen gjelder,
 * pluss den FORRIGE lista (for sporbar angre), slik at loggen er lesbar og angre er reversibelt uten å
 * slå opp den (kanskje slettede) overlegg-raden.
 */

/** `applied` = en redigering ble lagret/erstattet; `undone` = en redigering ble angret. */
export const RecipeOverrideAuditEvent = z.enum(["applied", "undone"]);
export type RecipeOverrideAuditEvent = z.infer<typeof RecipeOverrideAuditEvent>;

/** En uforanderlig audit-hendelse for et oppskrifts-overlegg (ADR 0132/0122). */
export const RecipeOverrideAuditEntry = z.object({
  /** Audit-radens egen id (UUID i produksjon). */
  id: Id,
  /** Oppskriftens visnings-/fixture-id (samme nøkkel som `recipe_overrides.recipe_id`). */
  recipeId: Id,
  event: RecipeOverrideAuditEvent,
  /** Snapshot: ingredienslista hendelsen RESULTERTE i (applied) eller som ble angret (undone). */
  ingredients: z.array(RecipeIngredient).min(1),
  /**
   * Snapshot: ingredienslista FØR en `applied`-redigering (for angre) / lista angre gjenopprettet til
   * (undone). Utelatt betyr «ingen overlegg fra før» – dvs. bunt-versjonen (angre ⇒ slett overlegget).
   */
  previousIngredients: z.array(RecipeIngredient).min(1).optional(),
  /** Best-effort aktør (innlogget admin-e-post), for provenans. */
  updatedBy: z.string().min(1).optional(),
  /** Når hendelsen ble registrert. */
  recordedAt: IsoDateTime,
});
export type RecipeOverrideAuditEntry = z.infer<typeof RecipeOverrideAuditEntry>;

/** Snapshotet en audit-hendelse bygges fra. */
export interface RecipeOverrideAuditSnapshot {
  recipeId: string;
  ingredients: RecipeIngredient[];
  previousIngredients?: RecipeIngredient[];
  updatedBy?: string;
}

/**
 * Bygger en validert `RecipeOverrideAuditEntry` fra et snapshot og en hendelse. Tomt/blankt `updatedBy`
 * utelates (samme mønster som `buildReviewAuditEntry`). Kaster `ZodError` ved ugyldig input. Ren funksjon.
 */
export function buildRecipeOverrideAuditEntry(
  snapshot: RecipeOverrideAuditSnapshot,
  event: RecipeOverrideAuditEvent,
  opts: { id: string; now: string },
): RecipeOverrideAuditEntry {
  const updatedBy = snapshot.updatedBy?.trim() || undefined;
  return RecipeOverrideAuditEntry.parse({
    id: opts.id,
    recipeId: snapshot.recipeId,
    event,
    ingredients: snapshot.ingredients,
    ...(snapshot.previousIngredients && snapshot.previousIngredients.length > 0
      ? { previousIngredients: snapshot.previousIngredients }
      : {}),
    ...(updatedBy ? { updatedBy } : {}),
    recordedAt: opts.now,
  });
}

/**
 * Audit-hendelsene for ÉN oppskrift, NYESTE først. Ren funksjon (sorterer en kopi). Sorterer på PARSET
 * instant (ikke leksikografisk – `IsoDateTime` tillater offset), med streng-fallback for stabilitet.
 */
export function overrideAuditEntriesForRecipe(
  entries: readonly RecipeOverrideAuditEntry[],
  recipeId: string,
): RecipeOverrideAuditEntry[] {
  return entries
    .filter((entry) => entry.recipeId === recipeId)
    .slice()
    .sort((a, b) => {
      const delta = Date.parse(b.recordedAt) - Date.parse(a.recordedAt);
      return delta !== 0 ? delta : b.recordedAt.localeCompare(a.recordedAt);
    });
}

/**
 * Avgjør DETERMINISTISK hva et «angre siste endring» skal gjøre, gitt audit-historikken (nyeste først).
 * Angre er tilgjengelig KUN når den nyeste hendelsen er en `applied`-redigering (ellers er det ingenting
 * å angre – enten tom historikk eller allerede angret). Ren funksjon.
 *
 * Returnerer `{ restoreTo }` der `restoreTo` er lista å gjenopprette overlegget til, eller `null` for
 * «slett overlegget» (tilbake til bunt-versjonen). `null`-retur (ikke objekt) betyr «ingenting å angre».
 */
export function planOverrideUndo(
  entriesNewestFirst: readonly RecipeOverrideAuditEntry[],
): { restoreTo: RecipeIngredient[] | null; undone: RecipeOverrideAuditEntry } | null {
  const latest = entriesNewestFirst[0];
  if (!latest || latest.event !== "applied") return null;
  return { restoreTo: latest.previousIngredients ?? null, undone: latest };
}
