import {
  Recipe,
  type RecipeIngredient,
  type RecipeStep,
  type SourceMetadata,
} from "@etisk-mat/domain";

/** Rad i `recipes`-tabellen (snake_case). Kilden er normalisert til source_snapshot_id. */
export interface RecipeRow {
  id: string;
  /** Stabil ekstern/fixture-identitet (ADR 0144). NULL for rader uten kjent fixture-id. */
  external_id: string | null;
  title: string;
  slug: string;
  description: string | null;
  servings: number;
  /** Kilden oppgir ikke antall porsjoner, så `servings` er et anslag (#674). */
  servings_not_in_source: boolean;
  /** Anslaget er godkjent og kan vises merket. */
  servings_estimate_approved: boolean;
  /** Kildens intervall av porsjoner («6–8»). Begge NULL når kilden ikke oppgir et. */
  servings_min: number | null;
  servings_max: number | null;
  steps: string[];
  source_snapshot_id: string;
  status: string;
  is_example_data: boolean;
  tags: string[];
  provenance_run_id: string | null;
  /** Visningsfelter (ADR 0136) – brukes av web-visningen (kort + matlagingsmodus). */
  total_time_minutes: number | null;
  equipment: string[];
  preparation_steps: string[];
  cooking_steps: string[];
  /** Strukturerte steg (RecipeStep[], jsonb) – NULL når de ikke er generert. */
  structured_steps: RecipeStep[] | null;
  created_at: string;
  updated_at: string;
}

/** Én linje i `recipe_ingredients` (uten recipe_id/position – disse styres av lagringen). */
export interface RecipeIngredientRow {
  ingredient_id: string;
  /**
   * Visningsmengde + enhet. Begge NULL betyr uspesifisert mengde (ADR 0054) – domenets
   * `unspecifiedQuantity`-markør har ingen egen kolonne, den utledes av NULL ved lesing.
   */
  display_quantity: number | null;
  /** Nedre verdi når kilden oppgir et intervall (#616). NULL = ikke et intervall. Bare visning. */
  display_quantity_min: number | null;
  display_unit: string | null;
  /** Kanonisk masse (g/ml). Nullable for telte `stk`-linjer uten standardvekt (ADR 0029). */
  canonical_quantity: number | null;
  canonical_unit: string | null;
  note: string | null;
  /** Seksjon i ingredienslisten («Tomatsaus»), ADR 0054. */
  section: string | null;
  optional: boolean;
  /** Underoppskrift-referanse (ADR 0120): peker på en `recipes`-rad når linjen er en sammensatt rett. */
  sub_recipe_id: string | null;
  /** Telt delenhet («fedd»/«skive»/«båt», ADR 0123). NULL = ikke en delenhet-linje. */
  counted_unit: string | null;
  /** Form/tilstand («finhakket»/«revet», ADR 0099). NULL = ingen form angitt. */
  form: string | null;
  /** Hvor mye av den oppgitte vekten som spises (#868), i (0, 1]. NULL = ikke avgjort på linjen. */
  edible_fraction: number | null;
  /** Matvaren i Matvaretabellen andelen er hentet fra. */
  edible_fraction_food_id: string | null;
  /** Strekkoden til butikkvaren andelen uten væske er hentet fra (#910). */
  edible_fraction_ean: string | null;
  /** Linjens rolle i en panering (#869). NULL = ikke panering, eller ikke avgjort. */
  coating_role: string | null;
  /** Feltene beregningen leser, men som ikke har egen kolonne (#924). NULL = ingen av dem. */
  line_details: LineDetails | null;
}

/**
 * Feltene på en linje som lagres samlet i `line_details`, så nettstedet regner som oppskriftsfilene (#924):
 * kildens ordlyd kan si at vekten er med væske, eller at stykkene er store.
 */
const LINE_DETAIL_FIELDS = [
  "condition",
  "cookingWater",
  "isGarnish",
  "measuredAs",
  "sourceLines",
  "unspecifiedAccepted",
  "weightWithLiquid",
] as const satisfies readonly (keyof RecipeIngredient)[];
type LineDetails = Pick<RecipeIngredient, (typeof LINE_DETAIL_FIELDS)[number]>;

/** Bare de kjente feltene, både når linjen lagres og når den leses. */
function lineDetails(line: LineDetails): LineDetails {
  return Object.fromEntries(
    LINE_DETAIL_FIELDS.flatMap((field) =>
      line[field] === undefined ? [] : [[field, line[field]]],
    ),
  );
}

/** En oppskriftsrad sammen med dens (ordnede) linjer. */
export interface StoredRecipe {
  row: RecipeRow;
  lines: RecipeIngredientRow[];
}

/** Lagringsuavhengig port for `recipes` + `recipe_ingredients` (oppskriften som aggregat). */
export interface RecipeRowStore {
  insert(row: RecipeRow, lines: RecipeIngredientRow[]): Promise<void>;
  upsert(row: RecipeRow, lines: RecipeIngredientRow[]): Promise<void>;
  selectById(id: string): Promise<StoredRecipe | null>;
  selectAll(): Promise<StoredRecipe[]>;
  deleteById(id: string): Promise<boolean>;
}

/** Mapper en oppskriftsingrediens (domene) til en linjerad. */
export function toRecipeIngredientRow(ingredient: RecipeIngredient): RecipeIngredientRow {
  const details = lineDetails(ingredient);
  return {
    ingredient_id: ingredient.ingredientId,
    display_quantity: ingredient.displayQuantity ?? null,
    display_quantity_min: ingredient.displayQuantityMin ?? null,
    display_unit: ingredient.displayUnit ?? null,
    canonical_quantity: ingredient.canonicalQuantity ?? null,
    canonical_unit: ingredient.canonicalUnit ?? null,
    note: ingredient.note ?? null,
    section: ingredient.section ?? null,
    optional: ingredient.optional,
    sub_recipe_id: ingredient.subRecipeId ?? null,
    counted_unit: ingredient.countedUnit ?? null,
    form: ingredient.form ?? null,
    edible_fraction: ingredient.edibleWeight?.fraction ?? null,
    edible_fraction_food_id: ingredient.edibleWeight?.foodId ?? null,
    edible_fraction_ean: ingredient.edibleWeight?.productEan ?? null,
    coating_role: ingredient.coating?.role ?? null,
    line_details: Object.keys(details).length > 0 ? details : null,
  };
}

/**
 * Mapper en validert Recipe til en databaserad. Kilden lagres ikke her (kun
 * source_snapshot_id), og scores lagres IKKE i denne fasen (håndteres via scores-tabellen
 * i en senere fase). Linjene mappes separat med `toRecipeIngredientRow`.
 */
export function toRecipeRow(recipe: Recipe): RecipeRow {
  return {
    id: recipe.id,
    external_id: recipe.externalId ?? null,
    title: recipe.title,
    slug: recipe.slug,
    description: recipe.description ?? null,
    servings: recipe.servings,
    servings_not_in_source: recipe.servingsNotInSource === true,
    servings_estimate_approved: recipe.servingsEstimateApproved === true,
    servings_min: recipe.servingsRange?.min ?? null,
    servings_max: recipe.servingsRange?.max ?? null,
    steps: recipe.steps,
    source_snapshot_id: recipe.source.id,
    status: recipe.status,
    is_example_data: recipe.isExampleData,
    tags: recipe.tags,
    provenance_run_id: recipe.provenanceRunId ?? null,
    total_time_minutes: recipe.totalTimeMinutes ?? null,
    equipment: recipe.equipment,
    preparation_steps: recipe.preparationSteps,
    cooking_steps: recipe.cookingSteps,
    structured_steps: recipe.structuredSteps ?? null,
    created_at: recipe.createdAt,
    updated_at: recipe.updatedAt,
  };
}

/**
 * Mapper en oppskriftsrad + ordnede linjer + oppløst kilde tilbake til en validert Recipe.
 * `scores` settes til [] – oppskriftsskårer persisteres ikke i denne fasen.
 */
export function fromRecipeRow(
  row: RecipeRow,
  lines: RecipeIngredientRow[],
  source: SourceMetadata,
): Recipe {
  return Recipe.parse({
    id: row.id,
    ...(row.external_id !== null ? { externalId: row.external_id } : {}),
    title: row.title,
    slug: row.slug,
    description: row.description ?? undefined,
    servings: row.servings,
    ...(row.servings_not_in_source ? { servingsNotInSource: true } : {}),
    ...(row.servings_estimate_approved ? { servingsEstimateApproved: true } : {}),
    ...(row.servings_min != null && row.servings_max != null
      ? { servingsRange: { min: row.servings_min, max: row.servings_max } }
      : {}),
    steps: row.steps,
    ingredients: lines.map((line) => ({
      ...lineDetails(line.line_details ?? {}),
      ingredientId: line.ingredient_id,
      // NULL mengde+enhet i DB betyr uspesifisert mengde (ADR 0054).
      ...(line.display_quantity !== null && line.display_unit !== null
        ? { displayQuantity: line.display_quantity, displayUnit: line.display_unit }
        : { unspecifiedQuantity: true }),
      displayQuantityMin: line.display_quantity_min ?? undefined,
      canonicalQuantity: line.canonical_quantity ?? undefined,
      canonicalUnit: line.canonical_unit ?? undefined,
      note: line.note ?? undefined,
      section: line.section ?? undefined,
      optional: line.optional,
      subRecipeId: line.sub_recipe_id ?? undefined,
      countedUnit: line.counted_unit ?? undefined,
      form: line.form ?? undefined,
      ...(line.coating_role != null ? { coating: { role: line.coating_role } } : {}),
      ...(line.edible_fraction != null
        ? {
            edibleWeight: {
              fraction: line.edible_fraction,
              foodId: line.edible_fraction_food_id ?? undefined,
              productEan: line.edible_fraction_ean ?? undefined,
            },
          }
        : {}),
    })),
    source,
    scores: [],
    tags: row.tags,
    provenanceRunId: row.provenance_run_id ?? undefined,
    totalTimeMinutes: row.total_time_minutes ?? undefined,
    equipment: row.equipment,
    preparationSteps: row.preparation_steps,
    cookingSteps: row.cooking_steps,
    ...(row.structured_steps !== null ? { structuredSteps: row.structured_steps } : {}),
    status: row.status,
    isExampleData: row.is_example_data,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}
