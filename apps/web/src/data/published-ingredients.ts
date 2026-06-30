// Ingrediens-katalogen = ingrediensene som faktisk brukes i de PUBLISERTE oppskriftene
// (ADR 0070/0071-oppfølging). Bygges fra pipeline-køens publiserte oppskrifter og slås opp i
// Matvaretabellen-korpuset (+ ev. pipeline-utkast), slik at "Ingredienser"-modulen, "Hva kan jeg
// lage"-kurven og søket ALLTID er i perfekt samsvar med oppskriftene: ingen testingredienser som
// ikke finnes i en publisert oppskrift, og hver ny oppskrift drar automatisk med seg ingrediensene
// sine når den genererte køen committes (`pnpm --filter @etisk-mat/web sync:recipes`).
//
// Lettvekts-avhengigheter med vilje (kun korpus-data + den bunlede køen, ingen skåring), slik at
// søkesiden og favoritt-laget kan dele katalogen uten å dra inn skåringskoden.
//
// ADR 0142 (Steg 2 – del C): katalogen leser BEVISST fortsatt det statiske bundlet. Den eksporteres
// som en SYNKRON modul-konstant (`publishedIngredients`) som søk/handleliste/«hva kan jeg lage» bruker
// synkront; å gjøre den live/async ville rippet sync→async gjennom de flatene uten reell gevinst, siden
// katalogen er avledet REFERANSEDATA over korpuset (alle linje-ingredienser er allerede seedet) og
// bundlet speiler DB-korpuset. «Brukes i»-listen på ingredienssiden er derimot live
// (`recipesUsingIngredient(await publishedRecipeViews())`). Fanges av del D når bundlet pensjoneres.

import type { Ingredient, IngredientCategory } from "@etisk-mat/domain";
import { IngredientCategory as IngredientCategoryEnum } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { loadStaticPipelineData } from "@/data/published-recipes";
import { SEED_BORROW_EXPANSION, type BorrowExpansion } from "@/data/ingredient-data-borrow";
import { loadActiveBorrowExpansion } from "@/lib/supabase/ingredient-data-borrow";

/** Matvaretabellen-korpuset (id → ingrediens) – kildebelagte ingredienser med næringsdata. */
const corpusIngredientById = new Map<string, Ingredient>(
  matvaretabellenImport.ingredients.map((ingredient) => [ingredient.id, ingredient]),
);

/** Visningsrekkefølge for kategorier = domene-enumets rekkefølge (delt av alle ingrediensvisninger). */
export const INGREDIENT_CATEGORY_ORDER: readonly IngredientCategory[] =
  IngredientCategoryEnum.options;

function categoryRank(category: IngredientCategory): number {
  const index = INGREDIENT_CATEGORY_ORDER.indexOf(category);
  return index === -1 ? INGREDIENT_CATEGORY_ORDER.length : index;
}

/**
 * Distinkte ingredienser i de publiserte oppskriftene, sortert på kategori (domene-rekkefølge) og
 * deretter navn. En ingrediens-id slås opp i Matvaretabellen-korpuset, ellers i de publiserte
 * utkast-ingrediensene fra pipelinen (ingredienser uten Matvaretabellen-motpart, f.eks. «vann»).
 * Ider som ikke kan slås opp utelates her, men fanges av `published-ingredients.test.ts` slik at en
 * publisert oppskrift aldri kan referere en ingrediens katalogen ikke kjenner.
 */
/** Eksportert for test: bygger katalogen med en gitt datalån-utvidelse (seed eller DB∪seed). */
export function buildPublishedIngredients(borrowExpansion: BorrowExpansion): Ingredient[] {
  const data = loadStaticPipelineData();
  const draftById = new Map(data.ingredientDrafts.map((draft) => [draft.id, draft]));
  const byId = new Map<string, Ingredient>();
  for (const recipe of data.recipes) {
    for (const line of recipe.ingredients) {
      if (byId.has(line.ingredientId)) continue;
      const resolved =
        corpusIngredientById.get(line.ingredientId) ?? draftById.get(line.ingredientId);
      // Deklarativt datalån (ADR 0130/0131): sett lånt tetthet på låntakere uten egen (limesaft,
      // kajenne…), så ingredienssiden viser riktig tetthet/gram – konsistent med oppskriftsskåringen.
      if (resolved) byId.set(line.ingredientId, borrowExpansion.applyBorrowedDensity(resolved));
    }
  }
  // Inkluder utlånere fra datalån (ADR 0130/0131) i katalogen, så «lånt fra X»-lenken på ingredienssiden
  // ALLTID har en gyldig side (sporbarhet) – selv om utlåneren ikke brukes direkte i en oppskrift.
  for (const lenderId of borrowExpansion.lenderIds) {
    if (byId.has(lenderId)) continue;
    const lender = corpusIngredientById.get(lenderId);
    if (lender) byId.set(lenderId, lender);
  }
  return [...byId.values()].sort((a, b) => {
    const byCategory = categoryRank(a.category) - categoryRank(b.category);
    return byCategory !== 0 ? byCategory : a.canonicalName.localeCompare(b.canonicalName, "nb");
  });
}

/**
 * Ingrediens-katalogen for web-appen (kun ingredienser brukt i publiserte oppskrifter + datalån-
 * utlånere). STATISK seed-variant for synkrone konsumenter (søk, handleliste, pantry). De per-
 * forespørsel (DB∪seed) variantene under brukes av ingrediens-sidene så admin-innlagte lån slår ut.
 */
export const publishedIngredients: Ingredient[] = buildPublishedIngredients(SEED_BORROW_EXPANSION);

/** Slår opp en katalog-ingrediens på slug (synkron, seed). */
export function publishedIngredientBySlug(slug: string): Ingredient | undefined {
  return publishedIngredients.find((ingredient) => ingredient.slug === slug);
}

// Per-forespørsel katalog (DB∪seed), memoisert på datalån-signaturen (rute-trygt, jf. recipe-data 4b).
const publishedIngredientsCache = new Map<string, Ingredient[]>();
const PUBLISHED_INGREDIENTS_CACHE_MAX = 8;

/**
 * Ingrediens-katalogen for én forespørsel med aktive datalån (DB∪seed): lånt tetthet på låntakere og
 * DB-utlånere tatt med (så «lånt fra X»-lenken alltid har en side). Rask sti (statisk seed-katalog) når
 * ingen DB-lån finnes.
 */
export async function loadPublishedIngredients(): Promise<Ingredient[]> {
  const expansion = await loadActiveBorrowExpansion();
  if (expansion === SEED_BORROW_EXPANSION) return publishedIngredients;
  const cached = publishedIngredientsCache.get(expansion.signature);
  if (cached) return cached;
  const built = buildPublishedIngredients(expansion);
  if (publishedIngredientsCache.size >= PUBLISHED_INGREDIENTS_CACHE_MAX) {
    const oldest = publishedIngredientsCache.keys().next().value;
    if (oldest !== undefined) publishedIngredientsCache.delete(oldest);
  }
  publishedIngredientsCache.set(expansion.signature, built);
  return built;
}

/** Slår opp en katalog-ingrediens på slug for én forespørsel (DB∪seed). */
export async function loadPublishedIngredientBySlug(slug: string): Promise<Ingredient | undefined> {
  return (await loadPublishedIngredients()).find((ingredient) => ingredient.slug === slug);
}

/** En kanonisk ingrediens som admin kan velge i `choose_match` (id + lesbart navn). */
export interface CanonicalIngredientOption {
  id: string;
  name: string;
}

/**
 * Hele det kanoniske ingrediens-korpuset (Matvaretabellen + publiserte pipeline-utkast) som id/navn-par,
 * sortert på navn. Brukes som autocomplete-forslag (`<datalist>`) når admin retter en USIKKER match i
 * review-flaten (ADR 0117/0118) – ikke-begrensende: admin kan fortsatt taste en hvilken som helst id.
 */
function buildCanonicalIngredientOptions(): CanonicalIngredientOption[] {
  const byId = new Map<string, string>();
  for (const ingredient of matvaretabellenImport.ingredients) {
    byId.set(ingredient.id, ingredient.canonicalName);
  }
  for (const draft of loadStaticPipelineData().ingredientDrafts) {
    if (!byId.has(draft.id)) byId.set(draft.id, draft.canonicalName);
  }
  return [...byId.entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "nb"));
}

/** Det kanoniske ingrediens-korpuset (id/navn) for `choose_match`-autocomplete. */
export const canonicalIngredientOptions: CanonicalIngredientOption[] =
  buildCanonicalIngredientOptions();

/** Kjente kanoniske id-er (for rask validering). */
const canonicalIngredientIdSet = new Set(canonicalIngredientOptions.map((option) => option.id));

/** ENTYDIG navn (lowercase) → id. Tvetydige navn (samme navn på flere id-er) utelates (kan ikke mappes trygt). */
const canonicalIngredientIdByName = (() => {
  const count = new Map<string, number>();
  const idByName = new Map<string, string>();
  for (const option of canonicalIngredientOptions) {
    const key = option.name.toLowerCase();
    count.set(key, (count.get(key) ?? 0) + 1);
    idByName.set(key, option.id);
  }
  for (const [key, n] of count) if (n > 1) idByName.delete(key);
  return idByName;
})();

/**
 * Løser admins `choose_match`-input til en kanonisk ingrediens-id, eller `undefined` hvis det ikke kan
 * løses trygt (ADR 0117/0118). Siden «Velg match»-feltet nå er navne-søk (`<datalist>`), kan nettleseren
 * poste et tastet NAVN i stedet for id-en hvis admin ikke valgte et forslag – da ville linjen blitt
 * re-nøklet til en ukjent id (Codex P2). Rekkefølge:
 *  1. Kjent id → bruk som den er.
 *  2. Entydig ingrediensnavn → map til id-en.
 *  3. Bevisst id-innliming (`ing-…`) som web-korpuset ikke kjenner → tillat (apply-laget tåler ukjent id).
 *  4. Ellers (tastet navn/typo uten treff) → `undefined` (avvises av server-handlingen).
 */
export function resolveCanonicalIngredientId(input: string): string | undefined {
  const trimmed = input.trim();
  if (trimmed.length === 0) return undefined;
  if (canonicalIngredientIdSet.has(trimmed)) return trimmed;
  const byName = canonicalIngredientIdByName.get(trimmed.toLowerCase());
  if (byName !== undefined) return byName;
  return /^ing-[a-z0-9-]+$/i.test(trimmed) ? trimmed : undefined;
}
