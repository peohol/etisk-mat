import { z } from "zod";
import { Id, IsoDateTime } from "./common";
import { RecipeIngredient } from "./recipe";
import { RecipePresentationOverride } from "./recipeOverride";

/**
 * Append-only audit-logg for admin-redigeringer av publiserte oppskrifter (ADR 0132, slice 6 – speiler
 * audit-mønsteret i ADR 0122; utvidet med presentasjon i ADR 0152).
 *
 * «Umiddelbar»-sporet i redigeringsflaten lagrer den redigerte oppskriften i `recipe_overrides` (ÉN
 * rad per oppskrift, siste vinner). To hull mot visjonens «audit/provenans + angre»:
 *  1. Angre fantes ikke – admin kunne ikke rulle tilbake en redigering.
 *  2. Overskriving mistet historikk – forrige tilstand var borte.
 *
 * Denne loggen er det fullstendige hendelses-sporet ved siden av `recipe_overrides` (som forblir fasit
 * for «hva er den gjeldende redigeringen»). Hver rad bærer et SNAPSHOT av tilstanden hendelsen gjelder
 * (ingrediensliste + ev. presentasjon), pluss den FORRIGE tilstanden (for sporbar angre), slik at loggen
 * er lesbar og angre er reversibelt uten å slå opp den (kanskje slettede) overlegg-raden.
 */

/** `applied` = en redigering ble lagret/erstattet; `undone` = en redigering ble angret. */
export const RecipeOverrideAuditEvent = z.enum(["applied", "undone"]);
export type RecipeOverrideAuditEvent = z.infer<typeof RecipeOverrideAuditEvent>;

/** En uforanderlig audit-hendelse for et oppskrifts-overlegg (ADR 0132/0122/0152). */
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
  /** Snapshot: presentasjonen hendelsen resulterte i (ADR 0152). Utelatt = ingen presentasjonsoverstyring. */
  presentation: RecipePresentationOverride.optional(),
  /** Snapshot: presentasjonen før hendelsen (samme semantikk som `previousIngredients`). */
  previousPresentation: RecipePresentationOverride.optional(),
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
  presentation?: RecipePresentationOverride;
  previousPresentation?: RecipePresentationOverride;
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
    ...(snapshot.presentation ? { presentation: snapshot.presentation } : {}),
    ...(snapshot.previousPresentation
      ? { previousPresentation: snapshot.previousPresentation }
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

/** Stabil, nøkkel-sortert serialisering (for verdilikhet uavhengig av nøkkelrekkefølge). */
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value as Record<string, unknown>)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify((value as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

/** Er to ingredienslister verdilik (uavhengig av nøkkelrekkefølge)? Ren funksjon. */
export function recipeIngredientListsEqual(
  a: readonly RecipeIngredient[],
  b: readonly RecipeIngredient[],
): boolean {
  return stableStringify(a) === stableStringify(b);
}

/** Er to (valgfrie) presentasjonsoverlegg verdilik? Ren funksjon. */
export function presentationOverridesEqual(
  a: RecipePresentationOverride | undefined,
  b: RecipePresentationOverride | undefined,
): boolean {
  return stableStringify(a ?? null) === stableStringify(b ?? null);
}

/** Tilstanden angre gjenoppretter til: ingrediensliste + ev. presentasjon (`null` = slett overlegget). */
export interface OverrideRestoreState {
  ingredients: RecipeIngredient[];
  presentation?: RecipePresentationOverride;
}

/**
 * Avgjør DETERMINISTISK hva et «angre siste endring» skal gjøre, gitt audit-historikken (nyeste først)
 * og det GJELDENDE overlegget (`null` = intet overlegg). Ren funksjon.
 *
 * Angre er tilgjengelig KUN når:
 *  1. den nyeste hendelsen er en `applied`-redigering (ellers ingenting å angre – tom/allerede angret), OG
 *  2. den nyeste `applied`-snapshoten fortsatt matcher det gjeldende overlegget (staleness-vakt): en
 *     best-effort audit-skriving KAN ha feilet, eller overlegget kan ha blitt endret via en annen vei, så
 *     nyeste audit-rad kan beskrive en ELDRE redigering. Da ville angre rullet tilbake feil redigering –
 *     vi nekter i stedet (Codex P2 på #431).
 *
 * Returnerer `{ restoreTo }` der `restoreTo` er tilstanden å gjenopprette til, eller `null` for «slett
 * overlegget» (tilbake til bunt-versjonen). `null`-retur (ikke objekt) betyr «ingenting trygt å angre».
 */
export function planOverrideUndo(
  entriesNewestFirst: readonly RecipeOverrideAuditEntry[],
  currentOverride: {
    ingredients: readonly RecipeIngredient[];
    presentation?: RecipePresentationOverride;
  } | null,
): { restoreTo: OverrideRestoreState | null; undone: RecipeOverrideAuditEntry } | null {
  const latest = entriesNewestFirst[0];
  if (!latest || latest.event !== "applied") return null;
  if (!recipeIngredientListsEqual(currentOverride?.ingredients ?? [], latest.ingredients)) {
    return null;
  }
  if (!presentationOverridesEqual(currentOverride?.presentation, latest.presentation)) return null;
  const restoreTo: OverrideRestoreState | null = latest.previousIngredients
    ? {
        ingredients: latest.previousIngredients,
        ...(latest.previousPresentation ? { presentation: latest.previousPresentation } : {}),
      }
    : null;
  return { restoreTo, undone: latest };
}
