import { z } from "zod";
import { IsoDateTime } from "./common";

/**
 * Admin-overlegg for å skjule eller slette en oppskrift (ADR 0085).
 *
 * Oppskriftene som vises i appen leses fra bundlet JSON (ADR 0070/0071), ikke fra en levende
 * oppskriftstabell, så «skjul/slett» kan ikke redigere en oppskriftsrad. I stedet lagres én
 * overleggspost per oppskrift som filtreres bort ved visning:
 *  - `hidden`: skjult, men reversibelt – kan gjenopprettes (overleggsposten fjernes).
 *  - `deleted`: permanent fjernet – kan ikke gjenopprettes fra flaten.
 *
 * Posten nøkles på oppskriftens `slug` (det URL-er og visninger bruker), som en tekst-referanse
 * uten hard fremmednøkkel – oppskriftene er ikke Supabase-rader (jf. ADR 0081).
 */
export const RecipeVisibilityState = z.enum(["hidden", "deleted"]);
export type RecipeVisibilityState = z.infer<typeof RecipeVisibilityState>;

export const RecipeAdminState = z.object({
  /** Oppskriftens slug (referanse til den bundlede oppskriften, ikke FK). Én post per oppskrift. */
  recipeSlug: z.string().min(1),
  state: RecipeVisibilityState,
  /** Hvem som tok handlingen (admin-identitet). Mangler på poster fra før #612. */
  reviewedBy: z.string().min(1).optional(),
  note: z.string().min(1).optional(),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type RecipeAdminState = z.infer<typeof RecipeAdminState>;

/** Det redaktøren kan gjøre med synligheten. `restore` angrer `hide`; en permanent sletting kan ikke angres. */
export const RecipeVisibilityAction = z.enum(["hide", "restore", "delete"]);
export type RecipeVisibilityAction = z.infer<typeof RecipeVisibilityAction>;

/**
 * Det redaktøren ber om. Å vise igjen gjelder skjulingen redaktøren så (`hiddenAt`), så en gammel side ikke opphever en
 * nyere skjuling.
 */
export type RecipeVisibilityRequest =
  { action: Exclude<RecipeVisibilityAction, "restore"> } | { action: "restore"; hiddenAt: string };

/**
 * Utfallet av en handling. `changed` er false når oppskriften alt var slik redaktøren ville ha den. Avslag: den er slettet
 * permanent (`deleted`), eller skjult på nytt siden redaktøren så den (`stale`).
 */
export const RecipeVisibilityChange = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), changed: z.boolean() }),
  z.object({ ok: z.literal(false), code: z.enum(["deleted", "stale"]) }),
]);
export type RecipeVisibilityChange = z.infer<typeof RecipeVisibilityChange>;

/** Én endring i synligheten (#612). Historikken skrives sammen med endringen og rettes aldri. */
export const RecipeVisibilityAuditEntry = z.object({
  id: z.string().min(1),
  recipeSlug: z.string().min(1),
  event: z.enum(["hidden", "restored", "deleted"]),
  reviewedBy: z.string().min(1).optional(),
  note: z.string().min(1).optional(),
  recordedAt: IsoDateTime,
});
export type RecipeVisibilityAuditEntry = z.infer<typeof RecipeVisibilityAuditEntry>;

/** Skjulte og slettede slugs utledet fra overleggene – brukt til å filtrere offentlige visninger. */
export interface RecipeVisibilityIndex {
  /** Når hver skjulte oppskrift ble skjult, per slug. */
  hidden: ReadonlyMap<string, string>;
  /** Borte for alle: slettet av redaktøren, eller tatt ut av bruk i oppskriftsfilene (ADR 20270102-vftf). */
  deleted: ReadonlySet<string>;
}

/** Bygger et oppslag fra overleggene og oppskriftene som er tatt ut av bruk. Ren funksjon. */
export function buildRecipeVisibilityIndex(
  states: readonly RecipeAdminState[],
  withdrawnSlugs: Iterable<string> = [],
): RecipeVisibilityIndex {
  const hidden = new Map<string, string>();
  const deleted = new Set<string>(withdrawnSlugs);
  for (const state of states) {
    if (state.state === "deleted") deleted.add(state.recipeSlug);
    else hidden.set(state.recipeSlug, state.updatedAt);
  }
  return { hidden, deleted };
}

/** Skal en oppskrift (på slug) vises offentlig? Den må verken være skjult eller slettet. */
export function isRecipeSlugVisible(slug: string, index: RecipeVisibilityIndex): boolean {
  return !index.hidden.has(slug) && !index.deleted.has(slug);
}
