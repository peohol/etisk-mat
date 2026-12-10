import { z } from "zod";
import { Id } from "./common";
import { INGREDIENT_CATEGORY_LABELS_NB, IngredientCategory } from "./ingredient";
import type { Ingredient } from "./ingredient";

/**
 * Admin-redigerbar MATVAREKATEGORI for ingrediensoversikten.
 *
 * Bakgrunn og hvorfor et eget lag: `IngredientCategory` (14-verdis enum) er en SEMANTISK kategori som
 * driver deterministisk skåring (dyrevelferd/etikk/helse-matgruppe – se `packages/scoring`). Den kan
 * derfor IKKE gjøres fritt redigerbar av en innholdsredaktør uten å endre skårene (prinsipp 9). Denne
 * modellen er et RENT PRESENTASJONSLAG: admin kan gi nytt navn, ny rekkefølge, opprette og slette
 * kategorier, og styre hvilke ingredienser som vises under hvilken kategori i oversikten – uten å røre
 * den semantiske kategorien eller noe deterministisk tall. Speiler «DB vinner, seed som fallback»
 * (ADR 0130/0131/0152): når databasen har kategorier brukes de; ellers faller vi tilbake til
 * standardsettet utledet fra enum-en.
 *
 * `semanticKey` binder en kategori til en semantisk grovkategori og gir STANDARDPLASSERINGEN for
 * ingredienser i den grovkategorien (så en ny ingrediens havner et fornuftig sted uten manuell
 * plassering). Kun de 14 seed-kategoriene har `semanticKey`; admin-opprettede kategorier har den ikke
 * (ingredienser havner der kun via eksplisitt plassering eller fremtidig agent-plassering).
 *
 * `isProtected` er sann for KUN «Annet» – fallback-kategorien som aldri kan slettes.
 */
export const FoodCategory = z.object({
  id: Id,
  /** Visningsnavn på norsk bokmål. */
  name: z.string().min(1),
  /** Sorteringsrekkefølge i oversikten (lav først). Styres av innholdsfortegnelsen. */
  sortOrder: z.number().int(),
  /**
   * Fritekst-instruks til agenter om hvilke ingredienser som skal / ikke skal plasseres i denne
   * kategorien. Brukes av fremtidige pipeline-kjøringer til å plassere nyopprettede ingredienser.
   */
  agentInstructions: z.string().optional(),
  /** Semantisk grovkategori som gir standardplassering. Kun på de 14 seed-kategoriene. */
  semanticKey: IngredientCategory.optional(),
  /** Sann kun for «Annet» (fallback-kategorien som ikke kan slettes). */
  isProtected: z.boolean(),
});
export type FoodCategory = z.infer<typeof FoodCategory>;

/**
 * Eksplisitt plassering av ÉN ingrediens i ÉN matvarekategori (admin dro den dit). Overstyrer
 * standardplasseringen (via `semanticKey`). Nøklet på ingrediens-id-en slik den vises i oversikten
 * (korpus-/utkast-id på fixture-form, f.eks. `ing-mvt-melk`, eller DB-id) – samme id-rom som
 * visningsoverlegget (ADR 0152).
 */
export const IngredientCategoryPlacement = z.object({
  ingredientId: Id,
  foodCategoryId: Id,
});
export type IngredientCategoryPlacement = z.infer<typeof IngredientCategoryPlacement>;

/**
 * Standardsettet av matvarekategorier, utledet fra `IngredientCategory`-enum-en. Brukes som fallback
 * når databasen ikke har kategorier ennå (lokal dev/CI, eller før migrasjonen er kjørt), slik at
 * oversikten alltid rendrer. Migrasjonen seeder de SAMME kategoriene (samme `semanticKey`, navn og
 * rekkefølge), så oppførselen er identisk med og uten database. Id-en er lik `semanticKey` i
 * fallback-settet (i databasen er den en UUID – oppløsning bruker `semanticKey`, ikke id).
 */
export function defaultFoodCategories(): FoodCategory[] {
  return IngredientCategory.options.map((key, index) => ({
    id: key,
    name: INGREDIENT_CATEGORY_LABELS_NB[key],
    sortOrder: index,
    semanticKey: key,
    isProtected: key === "annet",
  }));
}

/** Bygger et raskt oppslag (ingrediens-id → kategori-id) fra en liste plasseringer. */
export function indexCategoryPlacements(
  placements: readonly IngredientCategoryPlacement[],
): Map<string, string> {
  const byIngredient = new Map<string, string>();
  for (const placement of placements)
    byIngredient.set(placement.ingredientId, placement.foodCategoryId);
  return byIngredient;
}

/** Finner fallback-kategorien («Annet»): den beskyttede, ellers den siste i rekkefølgen. */
function fallbackCategory(categories: readonly FoodCategory[]): FoodCategory | undefined {
  return categories.find((category) => category.isProtected) ?? categories[categories.length - 1];
}

/**
 * Avgjør hvilken matvarekategori en ingrediens hører hjemme i, i denne prioriteten:
 *   1. Eksplisitt plassering (admin dro den dit) – hvis kategorien fortsatt finnes.
 *   2. Standardplassering via `semanticKey` = ingrediensens semantiske grovkategori.
 *   3. Fallback: «Annet» (den beskyttede kategorien).
 * Ren og deterministisk. Returnerer alltid en id så lenge `categories` ikke er tom.
 */
export function resolveIngredientCategoryId(
  ingredient: Pick<Ingredient, "id" | "category">,
  placements: ReadonlyMap<string, string>,
  categories: readonly FoodCategory[],
): string {
  const explicit = placements.get(ingredient.id);
  if (explicit !== undefined && categories.some((category) => category.id === explicit)) {
    return explicit;
  }
  const bySemantic = categories.find((category) => category.semanticKey === ingredient.category);
  if (bySemantic) return bySemantic.id;
  const fallback = fallbackCategory(categories);
  return fallback ? fallback.id : ingredient.category;
}

/** Én kategori med de ingrediensene (av vilkårlig visningstype `T`) som hører hjemme i den. */
export interface FoodCategoryGroup<T> {
  category: FoodCategory;
  items: T[];
}

/**
 * Grupperer ingredienser (av vilkårlig visningstype `T`) i matvarekategorier, i kategorienes
 * `sortOrder`. Hver gruppes elementer sorteres med `compare` (typisk alfabetisk – rekkefølgen innad i
 * en kategori er IKKE redigerbar). Tomme kategorier tas med (kalleren bestemmer om de skal vises).
 * Ren funksjon (ingen I/O), så den kan testes isolert og gjenbrukes på server og klient.
 */
export function groupByFoodCategory<T>(
  items: readonly T[],
  getId: (item: T) => string,
  getSemanticCategory: (item: T) => IngredientCategory,
  placements: ReadonlyMap<string, string>,
  categories: readonly FoodCategory[],
  compare: (a: T, b: T) => number,
): FoodCategoryGroup<T>[] {
  const ordered = [...categories].sort((a, b) => a.sortOrder - b.sortOrder);
  const fallbackId = fallbackCategory(ordered)?.id;
  const byCategory = new Map<string, T[]>();
  for (const category of ordered) byCategory.set(category.id, []);
  for (const item of items) {
    const categoryId = resolveIngredientCategoryId(
      { id: getId(item), category: getSemanticCategory(item) },
      placements,
      categories,
    );
    // Alltid en bøtte som faktisk rendres: oppløst kategori, ellers fallback («Annet»). Aldri en
    // fremmed id (som ville droppet elementet fra utdata). Tom `ordered` → ingenting å gruppere i.
    const bucket =
      byCategory.get(categoryId) ?? (fallbackId ? byCategory.get(fallbackId) : undefined);
    if (bucket) bucket.push(item);
  }
  return ordered.map((category) => ({
    category,
    items: [...(byCategory.get(category.id) ?? [])].sort(compare),
  }));
}
