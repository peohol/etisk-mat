import {
  gapDimensionKey,
  hasUndecidedServings,
  type IngredientGapDimension,
  type Recipe,
  type ServingsOrigin,
} from "@etisk-mat/domain";

/*
 * Ren, testbar kjerne for hull-deteksjonen (Fase 5). Ingen server-/data-avhengigheter, så den kan
 * enhetstestes; server-aggregatoren (`ingredient-gaps.ts`) mater den med dekningssignaler beregnet fra
 * de samme kildene som ingredienssiden.
 */

/** Dekningssignaler per ingrediens (samme betingelser som ingredienssidens kort). */
export interface IngredientDimensionCoverage {
  hasNutrition: boolean;
  hasEnvironment: boolean;
  /** Er dyrevelferd relevant (animalsk)? Kun da kan den mangle. */
  welfareApplicable: boolean;
  hasWelfare: boolean;
  hasPrice: boolean;
}

/** Hvilke dimensjoner mangler, gitt dekningssignalene. Fast, forutsigbar rekkefølge. */
export function missingGapDimensions(
  coverage: IngredientDimensionCoverage,
): IngredientGapDimension[] {
  const missing: IngredientGapDimension[] = [];
  if (!coverage.hasNutrition) missing.push("nutrition");
  if (!coverage.hasEnvironment) missing.push("environment");
  if (coverage.welfareApplicable && !coverage.hasWelfare) missing.push("welfare");
  if (!coverage.hasPrice) missing.push("price");
  return missing;
}

/** Minste form av et ingredienshull som de rene hjelperne under trenger. */
export interface GapLike {
  ingredientId: string;
  name: string;
  missing: IngredientGapDimension[];
}

/**
 * Fjerner hull som er avklart som «ikke aktuelt» og godkjent av kontrollen (ADR 0178/0190). Et slikt
 * hull er ikke lenger arbeid for noen, så det skal verken vises som mangel eller stoppe publisering.
 * Ingredienser uten gjenværende hull faller ut. Ren funksjon.
 */
export function withoutClosedGaps<T extends GapLike>(
  gaps: readonly T[],
  closedKeys: ReadonlySet<string>,
): T[] {
  const open: T[] = [];
  for (const gap of gaps) {
    const missing = gap.missing.filter(
      (dimension) => !closedKeys.has(gapDimensionKey(gap.ingredientId, dimension)),
    );
    if (missing.length > 0) open.push({ ...gap, missing });
  }
  return open;
}

/**
 * Datahullene som gjelder i én oppskrift, når den kan bruke mer av en avklart ingrediens enn avklaringen dekker
 * (#938). `closedHere` er avklaringene som gjelder i oppskriften. Navnet sier hvorfor et slikt hull er åpent. Ren
 * funksjon.
 */
export function recipeDataGapsWithClosed(
  ingredientIds: readonly string[],
  gaps: readonly GapLike[],
  closedKeys: ReadonlySet<string>,
  closedHere: ReadonlySet<string>,
  unresolvedWeight: Parameters<typeof recipeOpenDataGaps>[2],
): RecipeDataGap[] {
  return recipeOpenDataGaps(
    ingredientIds,
    withoutClosedGaps(gaps, closedHere),
    unresolvedWeight,
  ).map((gap) =>
    closedKeys.has(gapDimensionKey(gap.ingredientId ?? "", gap.dimension))
      ? { ...gap, name: `${gap.name} (mer enn 1 ss i oppskriften)` }
      : gap,
  );
}

/**
 * Hva som mangler for at en oppskrift er publiseringsklar: et ingredienshull (næring, klima, dyrevelferd,
 * pris) eller `weight` – en linje der mengden ikke kan regnes om til gram (ukjent vekt per stykk eller
 * tetthet). Bevisst mengdeløse linjer («etter smak», ADR 0184) teller ikke. `servings` er et antall
 * porsjoner som ikke står i kilden (#674).
 */
export type RecipeReadinessDimension = IngredientGapDimension | "weight" | "servings";

/** Ett åpent datahull i en bestemt oppskrift. */
export interface RecipeDataGap {
  /** Mangler for hull som gjelder hele oppskriften (`servings`). */
  ingredientId?: string;
  name: string;
  dimension: RecipeReadinessDimension;
}

/**
 * De åpne datahullene for ingrediensene i én oppskrift (ADR 0190): en oppskrift er publiseringsklar
 * først når lista er tom. Hver ingrediens og hvert område tas med én gang, i oppskriftens rekkefølge.
 * `unresolvedWeight` er linjene (ingrediens-id, navn) uten beregnbar masse; de gir `weight`. Ren funksjon.
 */
export function recipeOpenDataGaps(
  ingredientIds: readonly string[],
  openGaps: readonly GapLike[],
  unresolvedWeight: readonly { ingredientId: string; name: string }[] = [],
): RecipeDataGap[] {
  const byId = new Map(openGaps.map((gap) => [gap.ingredientId, gap] as const));
  const seen = new Set<string>();
  const result: RecipeDataGap[] = [];
  for (const ingredientId of ingredientIds) {
    if (seen.has(ingredientId)) continue;
    seen.add(ingredientId);
    const gap = byId.get(ingredientId);
    if (!gap) continue;
    for (const dimension of gap.missing) {
      result.push({ ingredientId, name: gap.name, dimension });
    }
  }
  const seenWeight = new Set<string>();
  for (const line of unresolvedWeight) {
    if (seenWeight.has(line.ingredientId)) continue;
    seenWeight.add(line.ingredientId);
    result.push({ ingredientId: line.ingredientId, name: line.name, dimension: "weight" });
  }
  return result;
}

/**
 * Fjerner velferdshullene skåringen alt har tatt høyde for (#756). Bare hull som aldri kan fylles med et
 * kildedyr (`isLasting`) slipper gjennom: andre skal fylles før oppskriften vises. Hullet står
 * fortsatt i hulloversikten, så en ny kilde erstatter den lånte skåren. Ren funksjon.
 */
export function withoutHandledWelfareGaps(
  gaps: readonly RecipeDataGap[],
  handledIds: ReadonlySet<string>,
  isLasting: (ingredientId: string) => boolean,
): RecipeDataGap[] {
  return gaps.filter(
    ({ dimension, ingredientId }) =>
      dimension !== "welfare" ||
      ingredientId === undefined ||
      !handledIds.has(ingredientId) ||
      !isLasting(ingredientId),
  );
}

/** Hullet når porsjonen ikke er vurdert, eller antallet er et anslag ingen har kontrollert (#674). Ren funksjon. */
export function servingsDataGap(
  recipe: Pick<Recipe, "servings" | "portions"> & ServingsOrigin,
): RecipeDataGap[] {
  const isUndecided = hasUndecidedServings(recipe);
  return isUndecided || recipe.portions?.review?.servings !== recipe.servings
    ? [
        {
          name: isUndecided
            ? `ikke ett bestemt antall i kilden (anslag: ${recipe.servings})`
            : `porsjonen er ikke vurdert (${recipe.servings})`,
          dimension: "servings",
        },
      ]
    : [];
}

/** Venter oppskriften på at porsjonene blir vurdert og kontrollert? Det fylles ikke fra en datakilde. */
export function hasServingsGap(gaps: readonly RecipeDataGap[]): boolean {
  return gaps.some((gap) => gap.dimension === "servings");
}

/** Åpne datahull i en oppskrift, gruppert per område (for en kort, lesbar oppsummering). */
export interface RecipeDataGapGroup {
  dimension: RecipeReadinessDimension;
  names: string[];
}

/** Grupperer oppskriftens åpne datahull per område, i fast rekkefølge. Ren funksjon. */
export function groupRecipeDataGaps(gaps: readonly RecipeDataGap[]): RecipeDataGapGroup[] {
  const order: RecipeReadinessDimension[] = [
    "environment",
    "nutrition",
    "welfare",
    "price",
    "weight",
    "servings",
  ];
  return order
    .map((dimension) => ({
      dimension,
      names: gaps.filter((gap) => gap.dimension === dimension).map((gap) => gap.name),
    }))
    .filter((group) => group.names.length > 0);
}
