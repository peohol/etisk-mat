// Ingrediens-katalogen nettsiden viser (#608): ÉN liste for oversikten, ingredienssiden, søket og
// favorittene, med samme id, navn og kategori overalt. Den består av
//  1. ingrediensene i publiserte oppskrifter og i oppskrifter til vurdering, og ingrediensene de låner tall
//     fra (hullene måles på samme liste uten rene vektutlånere, se `loadGapCatalogueIngredients`), og
//  2. øvrige ingredienser i databasen, f.eks. en ny ingrediens som nettopp er godkjent.
//
// Nye ingredienser fra pipelinen (utkast) følger beslutningen i køen for nye ingredienser (ADR 0180):
//  - uavgjort: bare i køen, ikke her,
//  - godkjent som ny: full ingrediens på fil-id-en sin fra godkjenningen, også før oppskriften er publisert,
//  - samme som en eksisterende: målet vises (gammel lenke sendes dit),
//  - avvist: vises ikke.
// Slettede ingredienser (ADR 0167) er alltid utelatt.
import { cache } from "react";
import {
  applyIngredientDisplayOverride,
  type Ingredient,
  type IngredientReviewDecision,
} from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { SupabaseIngredientRepository } from "@etisk-mat/repository";
import { resolveIngredientStorageId } from "@/data/ingredient-id-bridge";
import { getLiveIngredients } from "@/data/live-ingredients";
import {
  applyDisplayOverridesToCatalogue,
  loadRecipeCatalogueIngredients,
} from "@/data/published-ingredients";
import { loadPipelineReference } from "@/data/published-recipes";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { loadDeletedIngredientKeys } from "@/lib/supabase/ingredient-admin-state";
import { loadActiveBorrowExpansion } from "@/lib/supabase/ingredient-data-borrow";
import { loadActiveDisplayOverrides } from "@/lib/supabase/ingredient-display-override";
import { loadIngredientReviewDecisions } from "@/lib/supabase/ingredient-review";

const corpusById = new Map<string, Ingredient>(
  matvaretabellenImport.ingredients.map((ingredient) => [ingredient.id, ingredient]),
);
const draftById = new Map<string, Ingredient>(
  loadPipelineReference().ingredientDrafts.map((draft) => [draft.id, draft]),
);

/**
 * Finnes ingrediensen i korpuset eller blant utkastene? Da ligger tallene og fyllingene på fil-id-en, og
 * den vises på samme måte enten den er i bruk eller ikke. Ellers finnes den bare i databasen.
 */
export function isKnownIngredient(ingredientId: string): boolean {
  return knownIngredient(ingredientId) !== undefined;
}

/** Den importerte ingrediensen (korpus eller utkast), uten redaktørens overlegg. */
export function knownIngredient(ingredientId: string): Ingredient | undefined {
  return corpusById.get(ingredientId) ?? draftById.get(ingredientId);
}

/**
 * Slår sammen katalogen og databasens øvrige ingredienser etter reglene øverst. Ren funksjon.
 * `resolveKnown` gir den kildebelagte ingrediensen for en kjent id (foran databaseraden).
 */
export function mergeIngredientCatalogue(input: {
  catalogue: readonly Ingredient[];
  databaseIngredients: readonly Ingredient[];
  decisions: readonly IngredientReviewDecision[];
  resolveKnown: (ingredientId: string) => Ingredient | undefined;
  isCorpusIngredient: (ingredientId: string) => boolean;
}): Ingredient[] {
  const byId = new Map(input.catalogue.map((ingredient) => [ingredient.id, ingredient]));
  const slugs = new Set(input.catalogue.map((ingredient) => ingredient.slug));
  const approvedNew = new Set(
    input.decisions
      .filter((decision) => decision.decision === "approved_new")
      .map((decision) => decision.ingredientId),
  );
  for (const row of input.databaseIngredients) {
    const undecidedDraft =
      row.status === "draft" && !input.isCorpusIngredient(row.id) && !approvedNew.has(row.id);
    if (undecidedDraft || byId.has(row.id)) continue;
    const ingredient = input.resolveKnown(row.id) ?? row;
    // Slug-en er lenken: to ingredienser kan ikke dele den, og katalogen vinner.
    if (slugs.has(ingredient.slug)) continue;
    byId.set(ingredient.id, ingredient);
    slugs.add(ingredient.slug);
  }
  return [...byId.values()];
}

/** Katalogen for denne forespørselen, sortert på kategori og navn. Uten databasen: bare del 1. */
export const loadIngredientCatalogue = cache(async (): Promise<Ingredient[]> => {
  const [catalogue, live, decisions, overrides, borrowExpansion] = await Promise.all([
    loadRecipeCatalogueIngredients(),
    getLiveIngredients(),
    loadIngredientReviewDecisions(),
    loadActiveDisplayOverrides(),
    loadActiveBorrowExpansion(),
  ]);
  const merged = mergeIngredientCatalogue({
    catalogue,
    databaseIngredients: live.status === "ok" ? live.items.map((item) => item.ingredient) : [],
    decisions,
    isCorpusIngredient: (id) => corpusById.has(id),
    resolveKnown: (id) => {
      const known = knownIngredient(id);
      return known && borrowExpansion.applyBorrowedDensity(known);
    },
  });
  return applyDisplayOverridesToCatalogue(merged, overrides);
});

/** Ingrediensen på en slug i katalogen, eller undefined. */
export async function loadCatalogueIngredientBySlug(slug: string): Promise<Ingredient | undefined> {
  return (await loadIngredientCatalogue()).find((ingredient) => ingredient.slug === slug);
}

/**
 * Ingrediensen et utkast er slått sammen med (`matched_existing`), når `slug` er utkastets gamle lenke.
 * Undefined når slugen ikke er et sammenslått utkast.
 */
export async function loadMergedIngredientTarget(slug: string): Promise<Ingredient | undefined> {
  const draft = [...draftById.values()].find((candidate) => candidate.slug === slug);
  if (!draft) return undefined;
  const decision = (await loadIngredientReviewDecisions()).find(
    (candidate) => candidate.ingredientId === draft.id,
  );
  if (decision?.decision !== "matched_existing") return undefined;
  return (await loadIngredientCatalogue()).find(
    (ingredient) => ingredient.id === decision.matchedIngredientId,
  );
}

/** Databaseraden til en ingrediens som ikke (lenger) finnes i korpuset eller blant utkastene. */
async function loadDatabaseIngredient(ingredientId: string): Promise<Ingredient | null> {
  const client = createSupabaseAdminClient();
  if (!client) return null;
  try {
    return await SupabaseIngredientRepository.fromSupabaseClient(client).findById(
      resolveIngredientStorageId(ingredientId),
    );
  } catch {
    return null;
  }
}

/** Slettede ingredienser med navnet de hadde, for «Angre sletting» i admin. */
export async function loadDeletedIngredients(): Promise<{ id: string; name: string }[]> {
  const [deleted, overrides] = await Promise.all([
    loadDeletedIngredientKeys(),
    loadActiveDisplayOverrides(),
  ]);
  const ingredients = await Promise.all(
    [...deleted].map(async (id) => {
      const known = knownIngredient(id) ?? (await loadDatabaseIngredient(id));
      const name = known && applyIngredientDisplayOverride(known, overrides.get(id)).canonicalName;
      return { id, name: name ?? id };
    }),
  );
  return ingredients.sort((a, b) => a.name.localeCompare(b.name, "nb"));
}

/** Navn på en ingrediens slik det vises nå, med det importerte navnet som reserve. */
export async function loadIngredientNames(): Promise<(ingredientId: string) => string> {
  const [catalogue, overrides] = await Promise.all([
    loadIngredientCatalogue(),
    loadActiveDisplayOverrides(),
  ]);
  const byId = new Map(catalogue.map((ingredient) => [ingredient.id, ingredient]));
  return (id) => {
    const known = knownIngredient(id);
    const ingredient =
      byId.get(id) ?? (known && applyIngredientDisplayOverride(known, overrides.get(id)));
    return ingredient?.canonicalName ?? id;
  };
}
