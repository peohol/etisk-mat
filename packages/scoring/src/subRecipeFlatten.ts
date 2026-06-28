import { RecipeIngredient, type Ingredient, type Recipe } from "@etisk-mat/domain";
import { resolveIngredientMassGrams, resolveRecipeMassLines } from "./mass";

/**
 * Underoppskrift-utflating (ADR 0120). Bygger en «effektiv» flat oppskrift der hver linje som refererer
 * en UNDEROPPSKRIFT (`subRecipeId`) er byttet ut med underoppskriftens egne ingredienslinjer, masse-
 * skalert til den mengden av underoppskriften foreldreretten bruker. De fire oppskriftsskårerne
 * (helse/miljø/dyrevelferd-etikk/pris/næring) deler grunnlaget `resolveRecipeMassLines`, så når de
 * kjøres på den effektive oppskriften beregnes foreldrerettens skår fra underoppskriftens FAKTISKE
 * råvarer (massevektet, CLAUDE.md-prinsipp 8) – aldri fra underoppskriftens ferdige skår.
 *
 * Dette laget henter ingen data og endrer ingen database; det leser kun domeneobjektene kalleren
 * oppgir, og kaster aldri. Manglende masse holder aldri retten tilbake: en linje som ikke kan flates ut
 * beholdes uflatet (faller tilbake til plassholderingrediensen) med en forklarende caveat.
 */

/** Maks rekursjonsdybde for nøstede underoppskrifter (hard backstop mot patologiske kjeder). */
export const MAX_SUBRECIPE_DEPTH = 5;

/** Strukturert spor for én utflatet underoppskrift-linje (forklarbarhet/provenance). */
export interface SubRecipeExpansion {
  /** `ingredientId` på foreldrelinjen som ble flatet ut (visnings-/plassholderidentiteten). */
  parentLineIngredientId: string;
  /** Underoppskriften som ble flatet inn. */
  subRecipeId: string;
  /** Foreldrelinjens løste masse i gram (mengden av underoppskriften foreldreretten bruker). */
  parentLineGrams: number;
  /** Underoppskriftens totale LØSTE masse i gram (summen av dens masse-løste linjer). */
  subTotalGrams: number;
  /** `parentLineGrams / subTotalGrams`. */
  scaleFactor: number;
  /** Antall masse-løste gram-linjer som ble injisert. */
  injectedLineCount: number;
  /** Antall uløste sentinel-linjer som ble injisert (bevarer dekningsnevneren). */
  unresolvedLineCount: number;
}

export interface EffectiveRecipeResult {
  /**
   * Oppskriften med underoppskrift-linjer erstattet av masse-skalerte gram-linjer (+ uløste sentinel-
   * linjer). Når ingen linje refererer en underoppskrift, er dette SAMME objekt som `recipe` (referanse-
   * likhet), så oppførselen er identisk for vanlige oppskrifter.
   */
  effectiveRecipe: Recipe;
  /**
   * Per linje i `effectiveRecipe.ingredients`: indeksen til linjen i den OPPRINNELIGE `recipe.ingredients`
   * som produserte den. Vanlige linjer mapper til sin egen indeks; injiserte underoppskrift-linjer mapper
   * alle til foreldrelinjens indeks. Lar en kaller aggregere per-flat-linje-resultater tilbake til
   * per-original-linje (f.eks. for å bevare per-linje-bidrag i visningen, ADR 0120).
   */
  lineOrigins: number[];
  /** Spor per utflatet underoppskrift-linje. Tom når ingenting ble flatet ut. */
  expansions: SubRecipeExpansion[];
  /** Forklarende caveats (mangler/sykler/dybde/degradering). Tom når alt gikk rent. */
  caveats: string[];
}

export interface FlattenContext {
  /** Oppslag for underoppskrifter (id → Recipe). */
  recipesById: ReadonlyMap<string, Recipe>;
  /** Oppslag for ingrediensdata (id → Ingredient), brukt til masseresolusjon. */
  ingredientsById: ReadonlyMap<string, Ingredient>;
}

/** Løser én linjes masse i gram, eller undefined når den ikke kan fastsettes. */
function resolveLineGrams(
  line: RecipeIngredient,
  ingredientsById: ReadonlyMap<string, Ingredient>,
): number | undefined {
  const ingredient = ingredientsById.get(line.ingredientId);
  if (ingredient) {
    const result = resolveIngredientMassGrams(line, ingredient);
    return result.ok ? result.grams : undefined;
  }
  // Plassholderingrediensen finnes ikke i korpuset: rene gram-linjer kan likevel løses direkte.
  if (line.canonicalUnit === "g" && line.canonicalQuantity !== undefined)
    return line.canonicalQuantity;
  return undefined;
}

interface FlattenedLines {
  ingredients: RecipeIngredient[];
  /** Per produsert linje: indeksen i `recipe.ingredients` (denne oppskriften) som ga den. */
  origins: number[];
  expansions: SubRecipeExpansion[];
  caveats: string[];
  /** True hvis en utflatet underoppskrift (eller noe nøstet i den) var eksempeldata. */
  exampleData: boolean;
}

function flattenLines(
  recipe: Recipe,
  ctx: FlattenContext,
  visited: ReadonlySet<string>,
  depth: number,
): FlattenedLines {
  const ingredients: RecipeIngredient[] = [];
  const origins: number[] = [];
  const expansions: SubRecipeExpansion[] = [];
  const caveats: string[] = [];
  let exampleData = recipe.isExampleData;

  for (const [lineIndex, line] of recipe.ingredients.entries()) {
    const subId = line.subRecipeId;
    if (subId === undefined) {
      ingredients.push(line);
      origins.push(lineIndex);
      continue;
    }

    const keepUnflattened = (why: string): void => {
      caveats.push(
        `Underoppskrift «${subId}» kunne ikke flates ut (${why}); linjen «${line.ingredientId}» beholdes uflatet.`,
      );
      ingredients.push(line);
      origins.push(lineIndex);
    };

    if (subId === recipe.id || visited.has(subId)) {
      keepUnflattened("sirkulær referanse oppdaget");
      continue;
    }
    if (depth >= MAX_SUBRECIPE_DEPTH) {
      keepUnflattened(`maks rekursjonsdybde (${MAX_SUBRECIPE_DEPTH}) nådd`);
      continue;
    }
    const sub = ctx.recipesById.get(subId);
    if (!sub) {
      keepUnflattened("oppskriften finnes ikke i oppslaget");
      continue;
    }

    // Flat ut underoppskriften FØRST (rekursivt), så nøstede underoppskrifter blir vanlige linjer.
    const subFlat = flattenLines(sub, ctx, new Set([...visited, recipe.id]), depth + 1);
    const effectiveSub: Recipe = { ...sub, ingredients: subFlat.ingredients };
    const subMass = resolveRecipeMassLines(effectiveSub, ctx.ingredientsById);
    const subTotalGrams = subMass.totalResolvedMassGrams;
    const parentLineGrams = resolveLineGrams(line, ctx.ingredientsById);

    if (parentLineGrams === undefined || parentLineGrams <= 0 || subTotalGrams <= 0) {
      const why =
        parentLineGrams === undefined || parentLineGrams <= 0
          ? "foreldrelinjen mangler løsbar masse"
          : "underoppskriften fikk ingen løsbar masse";
      // Ta med nøstede spor/caveats som ble oppdaget under, selv om denne linjen ikke kunne skaleres.
      expansions.push(...subFlat.expansions);
      caveats.push(...subFlat.caveats);
      keepUnflattened(why);
      continue;
    }

    const scaleFactor = parentLineGrams / subTotalGrams;

    // Injiser én masse-skalert gram-linje per LØST underoppskrift-linje.
    for (const resolved of subMass.resolvedMassLines) {
      const grams = resolved.grams * scaleFactor;
      ingredients.push(
        RecipeIngredient.parse({
          ingredientId: resolved.ingredientId,
          displayQuantity: grams,
          displayUnit: "g",
          canonicalQuantity: grams,
          canonicalUnit: "g",
        }),
      );
      origins.push(lineIndex);
    }
    // Bevar dekningshullet: injiser en uløst sentinel-linje per ULØST underoppskrift-linje, så den
    // teller i den effektive oppskriftens dekningsnevner uten å bidra med masse (ADR 0120, steg 5).
    for (const unresolved of subMass.unresolvedMassLines) {
      ingredients.push(
        RecipeIngredient.parse({
          ingredientId: unresolved.ingredientId,
          unspecifiedQuantity: true,
        }),
      );
      origins.push(lineIndex);
    }

    expansions.push(...subFlat.expansions, {
      parentLineIngredientId: line.ingredientId,
      subRecipeId: subId,
      parentLineGrams,
      subTotalGrams,
      scaleFactor,
      injectedLineCount: subMass.resolvedMassLines.length,
      unresolvedLineCount: subMass.unresolvedMassLines.length,
    });
    caveats.push(...subFlat.caveats);
    exampleData = exampleData || sub.isExampleData || subFlat.exampleData;
  }

  return { ingredients, origins, expansions, caveats, exampleData };
}

/**
 * Bygger den effektive (flate) oppskriften for skåring. Underoppskrift-linjer (`subRecipeId`) erstattes
 * av underoppskriftens egne, masse-skalerte ingredienslinjer. Når ingen linje refererer en under-
 * oppskrift, returneres SAMME `recipe`-objekt uendret (referanse-likhet) – full bakoverkompatibilitet.
 *
 * `isExampleData` forplanter seg: er en utflatet underoppskrift eksempeldata, blir den effektive
 * oppskriften (og dermed rettens skår) eksempeldata. Resultatet er et beregningsobjekt og persisteres
 * aldri; det re-valideres derfor ikke mot hele `Recipe`-skjemaet (injiserte linjer valideres enkeltvis).
 */
export function buildEffectiveRecipe(recipe: Recipe, ctx: FlattenContext): EffectiveRecipeResult {
  if (!recipe.ingredients.some((line) => line.subRecipeId !== undefined)) {
    return {
      effectiveRecipe: recipe,
      lineOrigins: recipe.ingredients.map((_, index) => index),
      expansions: [],
      caveats: [],
    };
  }
  const flat = flattenLines(recipe, ctx, new Set<string>(), 0);
  const effectiveRecipe: Recipe = {
    ...recipe,
    ingredients: flat.ingredients,
    isExampleData: flat.exampleData,
  };
  return {
    effectiveRecipe,
    lineOrigins: flat.origins,
    expansions: flat.expansions,
    caveats: flat.caveats,
  };
}
