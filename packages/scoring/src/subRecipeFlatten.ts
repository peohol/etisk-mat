import {
  isCoatingRole,
  isEatenWithPeel,
  lineEdibleWeight,
  RecipeIngredient,
  variantOfLine,
  withoutCoating,
  type Ingredient,
  type Recipe,
} from "@etisk-mat/domain";
import {
  resolveIngredientMassGrams,
  resolveRecipeMassLines,
  weightFactUsed,
  withCoatingShares,
  type RecipeMassLines,
  type UnresolvedMassLine,
} from "./mass";
import { isNegligibleMassLine } from "./massCoverage";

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
 *
 * Vekten av et volum («2 ss pico de gallo») regnes ut fra underoppskriften selv når plassholderen ikke
 * har noen tetthet (#758): vekten av linjene som er oppgitt i volum, delt på volumet av dem.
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
  /**
   * Linjer som ikke ble flatet ut fordi noe INNE I underoppskriften mangler vekt (#748), per indeks i
   * `recipe.ingredients`. Vekten må på plass der, ikke på linjen i foreldreretten.
   */
  missingWithinSubRecipe: ReadonlyMap<number, UnresolvedMassLine[]>;
}

export interface FlattenContext {
  /** Oppslag for underoppskrifter (id → Recipe). */
  recipesById: ReadonlyMap<string, Recipe>;
  /** Oppslag for ingrediensdata (id → Ingredient), brukt til masseresolusjon. */
  ingredientsById: ReadonlyMap<string, Ingredient>;
}

/**
 * Ingrediensene skårene bygger på: linjer koblet til en kjent underoppskrift gir råvarene i den, ikke
 * plassholderen. Uten duplikater, i oppskriftens rekkefølge.
 */
export function ingredientIdsWithSubRecipes(
  recipe: Recipe,
  recipesById: ReadonlyMap<string, Recipe>,
): string[] {
  return [
    ...new Set(linesWithSubRecipes(recipe, recipesById).map(({ ingredientId }) => ingredientId)),
  ];
}

/**
 * Linjene i en rett, slik de står i oppskriften eller underoppskriften de kommer fra, uavhengig av mengde.
 * En linje som fortsatt har `subRecipeId`, peker på en underoppskrift som ikke finnes, så innholdet er ukjent.
 */
export function linesWithSubRecipes(
  recipe: Recipe,
  recipesById: ReadonlyMap<string, Recipe>,
): RecipeIngredient[] {
  const seen = new Set<string>();
  const visit = (current: Recipe): RecipeIngredient[] => {
    if (seen.has(current.id)) return [];
    seen.add(current.id);
    return current.ingredients.flatMap((line) => {
      const sub = line.subRecipeId === undefined ? undefined : recipesById.get(line.subRecipeId);
      return sub === undefined ? [line] : visit(sub);
    });
  };
  return visit(recipe);
}

/**
 * Vektfaktaene om ingrediensene som gram i oppskriften bygger på, også inne i underoppskrifter. Uten
 * duplikater. Brukes til å si fra når et slikt tall er lånt fra en lignende matvare (#723).
 */
export function weightFactsUsed(
  recipe: Recipe,
  { recipesById, ingredientsById }: FlattenContext,
): { ingredientId: string; fact: NonNullable<ReturnType<typeof weightFactUsed>> }[] {
  const used = new Map<string, ReturnType<typeof weightFactsUsed>[number]>();
  for (const line of linesWithSubRecipes(recipe, recipesById)) {
    const { ingredientId } = line;
    const ingredient = ingredientsById.get(ingredientId);
    const fact = ingredient && weightFactUsed(line, ingredient);
    if (fact !== undefined) used.set(`${ingredientId}|${fact}`, { ingredientId, fact });
  }
  return [...used.values()];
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

/**
 * Minste andel av underoppskriftens vekt som må være oppgitt i volum, for at de linjene kan stå for
 * tettheten til hele retten. Resten (et fedd hvitløk, en klype salt) endrer den lite.
 */
export const MIN_VOLUME_BASED_SHARE = 0.8;

/**
 * Vekten per milliliter av en ferdig underoppskrift, regnet ut av linjene som har både volum og vekt.
 * `undefined` når en linje mangler vekt, eller når for lite av retten er oppgitt i volum.
 */
function subRecipeDensity(
  ingredients: readonly RecipeIngredient[],
  { resolvedMassLines, unresolvedMassLines, totalResolvedMassGrams }: RecipeMassLines,
): number | undefined {
  if (!unresolvedMassLines.every(isNegligibleMassLine)) return undefined;
  let grams = 0;
  let milliliters = 0;
  for (const resolved of resolvedMassLines) {
    const line = ingredients[resolved.lineIndex];
    if (line?.canonicalUnit !== "ml" || line.canonicalQuantity === undefined) continue;
    grams += resolved.grams;
    milliliters += line.canonicalQuantity;
  }
  if (milliliters <= 0 || grams < MIN_VOLUME_BASED_SHARE * totalResolvedMassGrams) return undefined;
  return grams / milliliters;
}

const scaled = (quantity: number, factor: number | undefined): number | undefined =>
  factor === undefined ? undefined : quantity * factor;

interface FlattenedLines {
  ingredients: RecipeIngredient[];
  /** Per produsert linje: indeksen i `recipe.ingredients` (denne oppskriften) som ga den. */
  origins: number[];
  expansions: SubRecipeExpansion[];
  caveats: string[];
  missingWithinSubRecipe: Map<number, UnresolvedMassLine[]>;
  /** True hvis en utflatet underoppskrift (eller noe nøstet i den) var eksempeldata. */
  exampleData: boolean;
}

function flattenLines(
  source: Recipe,
  ctx: FlattenContext,
  visited: ReadonlySet<string>,
  depth: number,
): FlattenedLines {
  // Paneringen regnes ut i oppskriften den står i, før linjene blandes med andre (#869).
  const recipe = withCoatingShares(source, ctx.ingredientsById);
  const ingredients: RecipeIngredient[] = [];
  const origins: number[] = [];
  const expansions: SubRecipeExpansion[] = [];
  const caveats: string[] = [];
  const missingWithinSubRecipe = new Map<number, UnresolvedMassLine[]>();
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
    const gramsBySubLine = new Map(subMass.resolvedMassLines.map((l) => [l.lineIndex, l.grams]));
    const ownGrams = resolveLineGrams(line, ctx.ingredientsById);
    const parentLineGrams =
      ownGrams ??
      (line.canonicalUnit === "ml" && line.canonicalQuantity !== undefined
        ? scaled(line.canonicalQuantity, subRecipeDensity(effectiveSub.ingredients, subMass))
        : undefined);

    if (parentLineGrams === undefined || parentLineGrams <= 0 || subTotalGrams <= 0) {
      const why =
        parentLineGrams === undefined || parentLineGrams <= 0
          ? "foreldrelinjen mangler løsbar masse"
          : "underoppskriften fikk ingen løsbar masse";
      const missing = subMass.unresolvedMassLines.filter((item) => !isNegligibleMassLine(item));
      if (missing.length > 0) missingWithinSubRecipe.set(lineIndex, missing);
      // Ta med nøstede spor/caveats som ble oppdaget under, selv om denne linjen ikke kunne skaleres.
      expansions.push(...subFlat.expansions);
      caveats.push(...subFlat.caveats);
      keepUnflattened(why);
      continue;
    }

    const scaleFactor = parentLineGrams / subTotalGrams;
    let injectedLineCount = 0;
    let unresolvedLineCount = 0;

    effectiveSub.ingredients.forEach((source, subIndex) => {
      // Maten som er panert her, er ikke panert i foreldreretten (#869).
      const subLine = isCoatingRole(source.coating?.role) ? source : withoutCoating(source);
      const subGrams = gramsBySubLine.get(subIndex);
      if (subLine.cookingWater?.use === "poured_off") return;
      if (subGrams !== undefined) {
        // Løst linje: injiser én masse-skalert gram-linje.
        // En vekt med bein eller skall beholdes slik den er oppgitt, med andelen som spises, så prisen
        // fortsatt gjelder vekten man kjøper (#868). Det samme gjelder panering som ikke fester seg (#869).
        const ingredient = ctx.ingredientsById.get(subLine.ingredientId);
        const weight = lineEdibleWeight(subLine, ingredient);
        const fraction = weight.basis === "gross" ? weight.fraction : undefined;
        const { coating } = subLine;
        // Navnet på varianten følger med, så prisen fortsatt gjelder vekten med skall.
        const variant = isEatenWithPeel(subLine, ingredient)
          ? variantOfLine(subLine, ingredient)
          : undefined;
        const grams = (subGrams * scaleFactor) / (fraction ?? 1) / (coating?.fraction ?? 1);
        ingredients.push(
          RecipeIngredient.parse({
            ingredientId: subLine.ingredientId,
            displayQuantity: grams,
            displayUnit: "g",
            canonicalQuantity: grams,
            canonicalUnit: "g",
            ...(fraction !== undefined
              ? { edibleWeight: { ...subLine.edibleWeight, fraction } }
              : {}),
            ...(coating ? { coating } : {}),
            ...(variant ? { note: variant.name } : {}),
          }),
        );
        origins.push(lineIndex);
        injectedLineCount += 1;
        return;
      }
      // Uløst linje: bevar dekningshullet (teller i nevneren uten massebidrag, ADR 0120 steg 5). Når
      // linjen er BEGRENSBAR (kjent kanonisk g/ml-mengde, f.eks. en ts-/ml-krydder uten tetthet),
      // bevar den SKALERTE kanoniske mengden så foreldrerettens vekt-baserte dekningssjekk ser den
      // samme neglisjerbare massen i stedet for å falle tilbake til linjeantall (Codex P2, PR #358).
      // Volumet skaleres med samme massevekt-faktor som de løste linjene; linjen forblir uløst fordi
      // ingrediensen fortsatt mangler tetthet/data.
      if (subLine.canonicalQuantity !== undefined && subLine.canonicalUnit !== undefined) {
        const scaledQty = subLine.canonicalQuantity * scaleFactor;
        ingredients.push(
          RecipeIngredient.parse({
            ingredientId: subLine.ingredientId,
            displayQuantity: scaledQty,
            displayUnit: subLine.canonicalUnit,
            canonicalQuantity: scaledQty,
            canonicalUnit: subLine.canonicalUnit,
            // Er vekten med bein, skall eller væske uten kjent andel, må den fortsatt være ukjent.
            note: subLine.note,
            form: subLine.form,
            condition: subLine.condition,
            sourceLines: subLine.sourceLines,
            // Panering der det ikke kan regnes ut hvor mye som fester seg, må også være ukjent.
            coating: subLine.coating,
            cookingWater: subLine.cookingWater,
          }),
        );
      } else {
        // Ubegrensbar uløst linje (ingen kanonisk mengde): bevar den ORIGINALE linjen som sentinel, så
        // den re-resolver til SIN EGEN masse-årsak – `missing_canonical_mass` for en telt vare uten
        // standardvekt (som FORTSATT skal blokkere kcal-skalering) vs. `unspecified_quantity` for en
        // ekte «etter smak»-linje (neglisjerbar). En generisk `unspecifiedQuantity: true`-sentinel ville
        // maskert en telt vare som neglisjerbar (Codex P2, PR #359). Bidrar fortsatt ingen masse.
        ingredients.push(subLine);
      }
      origins.push(lineIndex);
      unresolvedLineCount += 1;
    });

    expansions.push(...subFlat.expansions, {
      parentLineIngredientId: line.ingredientId,
      subRecipeId: subId,
      parentLineGrams,
      subTotalGrams,
      scaleFactor,
      injectedLineCount,
      unresolvedLineCount,
    });
    caveats.push(...subFlat.caveats);
    if (ownGrams === undefined) {
      caveats.push(`Vekten av «${sub.title}» er regnet ut fra mengdene i oppskriften på den.`);
    }
    exampleData = exampleData || sub.isExampleData || subFlat.exampleData;
  }

  return { ingredients, origins, expansions, caveats, missingWithinSubRecipe, exampleData };
}

/**
 * Bygger den effektive (flate) oppskriften for skåring. Underoppskrift-linjer (`subRecipeId`) erstattes
 * av underoppskriftens egne, masse-skalerte ingredienslinjer, og panering får andelen som fester seg
 * (`withCoatingShares`). Uten underoppskrift og panering returneres SAMME `recipe`-objekt uendret.
 *
 * `isExampleData` forplanter seg: er en utflatet underoppskrift eksempeldata, blir den effektive
 * oppskriften (og dermed rettens skår) eksempeldata. Resultatet er et beregningsobjekt og persisteres
 * aldri; det re-valideres derfor ikke mot hele `Recipe`-skjemaet (injiserte linjer valideres enkeltvis).
 */
export function buildEffectiveRecipe(recipe: Recipe, ctx: FlattenContext): EffectiveRecipeResult {
  if (!recipe.ingredients.some((line) => line.subRecipeId !== undefined)) {
    return {
      effectiveRecipe: withCoatingShares(recipe, ctx.ingredientsById),
      lineOrigins: recipe.ingredients.map((_, index) => index),
      expansions: [],
      caveats: [],
      missingWithinSubRecipe: new Map(),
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
    missingWithinSubRecipe: flat.missingWithinSubRecipe,
  };
}
