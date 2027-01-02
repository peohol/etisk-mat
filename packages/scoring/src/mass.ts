import type { Ingredient, MassAttribute, Recipe, RecipeIngredient } from "@etisk-mat/domain";
import {
  coatingFractions,
  cookedFormOfLine,
  needsMeasuredFormDecision,
  gramPerPieceFor,
  weightFactsOfLine,
  isCoatingRole,
  isFishForCoating,
  isMassAttribute,
  uncountedLineKind,
  type UncountedLineKind,
  lineEdibleWeight,
  massValueOf,
} from "@etisk-mat/domain";

/**
 * Tetthetsbasert masseberegning for oppskriftsingredienser (volum → masse).
 *
 * Et lite, forklarbart beregningslag som gjør en oppskriftslinjes KANONISKE mengde (g/ml) om til
 * masse i gram, ved å bruke `Ingredient.densityGramPerMl` når kanonisk enhet er `ml`. Det henter
 * ingen data og endrer ingen database – det leser kun domeneobjektene kalleren oppgir.
 *
 * Forklarbarhet: funksjonene returnerer et STRUKTURERT resultat (ikke bare et tall), med status,
 * årsak ved feil og hvilke antakelser som ble gjort. Dette er grunnlaget for at en senere
 * helse-/miljøaggregering kan vekte etter masse OG forklare når masse ikke kunne fastsettes.
 *
 * Provenance: `densityGramPerMl` BØR ha `AttributeProvenance` (kilde/bevis) før verdien brukes i
 * PUBLISERTE skårer. Dette laget innfører ingen ny provenance-logikk og håndhever det ikke; en
 * publiseringsflyt må sjekke det. Se docs/scoring/principles.md.
 *
 * `stk`: en `stk`-linje MED kanonisk masse (standardvekt `gramPerPiece` eller eksplisitt
 * `canonicalQuantity`, se ADR 0006) konsumeres via `canonicalUnit`/`canonicalQuantity` som alle
 * andre linjer. En `stk`-linje UTEN kanonisk masse (telt råvare uten kjent standardvekt, ADR 0029)
 * gir `reason: "missing_canonical_mass"` – ingen massebidrag, men ingen feil. Linjer med
 * uspesifisert mengde (`unspecifiedQuantity`, ADR 0054) degraderer på samme måte.
 *
 * Telt DELENHET (`countedUnit`, ADR 0099): når en `stk`-linje teller deler av den hele varen
 * (f.eks. «2 fedd» hvitløk), er ingrediensens `gramPerPiece` (den HELE løken) feil grunnlag. Da
 * brukes IKKE standardvekten: linjen må bære en eksplisitt `canonicalQuantity` i gram, ellers
 * degraderer den til `missing_canonical_mass` (ingen massebidrag) – aldri en overestimert hel-vare.
 */

/**
 * Hvorfor masse ikke kunne fastsettes for en linje.
 *
 * `unspecified_quantity` skiller seg fra `missing_canonical_mass`: linjen er BEVISST mengdeløs
 * («etter smak», ADR 0054) – ikke et datahull, men en intensjonell krydder-/garnityrlinje uten
 * oppgitt mengde (typisk neglisjerbar i masse og energi). Konsumenter kan behandle den som
 * neglisjerbar (f.eks. holde den utenfor kcal-skalerings-terskelen) i stedet for å la den blokkere,
 * mens en TELT vare uten kjent standardvekt (`missing_canonical_mass`) kan være en reell mengde.
 */
export type MassResolutionReason =
  | "missing_density"
  | "missing_ingredient"
  | "missing_canonical_mass"
  | "unspecified_quantity"
  /** Vekten er med bein, skall eller væske, og ingen kilde sier hvor mye av den som spises (#868). */
  | "missing_edible_fraction"
  /** Ris eller pasta der kilden ikke avgjør om mengden er målt før eller etter koking (#932). */
  | "undecided_measured_form"
  /** Linjen er mel eller strø til panering, og det kan ikke regnes ut hvor mye som fester seg (#869). */
  | "missing_coating_amount";

/**
 * Konservativ ØVRE tetthet (g/ml) for å begrense massen til en uløst VOLUM-linje ovenfra. De aller
 * fleste matvarer ligger godt under dette (vann 1,0; de fleste 0,3–1,5; salt ~2,2 som fast stoff).
 * Et trygt tak gjør vekt-baserte dekningssjekker KONSERVATIVE: vi overestimerer den ukjente massen, så
 * en linje må være reelt liten for å regnes som neglisjerbar. Brukes når vi kjenner VOLUMET (ts/ss/ml)
 * men mangler tettheten for å regne om til gram (Fase 8, vekt-basert dekningsterskel).
 */
export const MAX_PLAUSIBLE_FOOD_DENSITY_G_PER_ML = 2;

/**
 * Øvre grense (gram) for massen til en linje vi IKKE kunne løse, når den i det hele tatt kan begrenses:
 *  - kanonisk `g`: mengden selv (eksakt – f.eks. en gram-oppgitt linje uten ingrediensdata).
 *  - kanonisk `ml`: volum × `MAX_PLAUSIBLE_FOOD_DENSITY_G_PER_ML` (vi kjenner volumet, mangler tetthet).
 *  - ellers (telt/uspesifisert mengde uten kjent volum/masse): `undefined` – kan ikke begrenses ovenfra.
 *
 * Lar en vekt-basert dekningssjekk behandle bittesmå krydder-/volumlinjer som neglisjerbare uten å
 * dikte opp en eksakt masse for dem.
 */
export function unresolvedLineUpperBoundGrams(line: RecipeIngredient): number | undefined {
  const { canonicalQuantity, canonicalUnit } = line;
  if (canonicalQuantity === undefined || canonicalUnit === undefined) return undefined;
  if (canonicalUnit === "g") return canonicalQuantity;
  if (canonicalUnit === "ml") return canonicalQuantity * MAX_PLAUSIBLE_FOOD_DENSITY_G_PER_ML;
  return undefined;
}

/** Strukturert, forklarbart masseresultat for én oppskriftslinje. */
export interface IngredientMassResult {
  ingredientId: string;
  ok: boolean;
  /** Masse i gram når `ok` er true. */
  grams?: number;
  /** Årsak når `ok` er false. */
  reason?: MassResolutionReason;
  /** Menneskelesbare antakelser/begrunnelser (norsk bokmål) for forklarbarhet. */
  assumptions: string[];
}

/** Estimat for total masse i en oppskrift, med dekningsinfo. */
export interface RecipeMassEstimate {
  /** True bare hvis ALLE linjer kunne løses. */
  ok: boolean;
  /** Sum av de løste linjenes masse (gram). Delsum når `ok` er false. */
  totalGrams: number;
  resolvedCount: number;
  totalCount: number;
  /** Resultat per linje, i oppskriftens rekkefølge. */
  perIngredient: IngredientMassResult[];
  /** Linjene som ikke kunne løses (delmengde av `perIngredient`). */
  unresolved: IngredientMassResult[];
}

/**
 * Spiselig masse (gram) for én oppskriftslinje. Alle beregninger per 100 g gjelder det som spises, så en
 * vekt oppgitt med bein, skall eller væske regnes om med den spiselige andelen (`lineEdibleWeight`, #868), og av
 * mel og strø til panering teller bare det som fester seg (#869). Mangler andelen, er massen ukjent.
 *
 * Hvor mye som fester seg, avhenger av de andre linjene, så linjen må komme fra `withCoatingShares`.
 */
export function resolveIngredientMassGrams(
  recipeIngredient: RecipeIngredient,
  ingredient: Ingredient,
): IngredientMassResult {
  const whole = resolveEdibleMassGrams(recipeIngredient, ingredient);
  const { coating } = recipeIngredient;
  if (!whole.ok || whole.grams === undefined || !isCoatingRole(coating?.role)) return whole;
  const fraction = coating?.fraction;
  if (fraction === undefined || fraction === null) {
    return {
      ingredientId: whole.ingredientId,
      ok: false,
      reason: "missing_coating_amount",
      assumptions: [
        ...whole.assumptions,
        "Linjen er panering, og det kan ikke regnes ut hvor mye som fester seg.",
      ],
    };
  }
  return {
    ...whole,
    grams: whole.grams * fraction,
    assumptions: [...whole.assumptions, `Panering: ${whole.grams} g × ${fraction} som fester seg.`],
  };
}

/**
 * Oppskriften med andelen som fester seg på hver linje med mel eller strø (#869). Linjer som alt har den
 * (utflatet fra en underoppskrift), står urørt og regnes ikke med i denne oppskriftens panering. Uten
 * panering returneres samme objekt.
 */
export function withCoatingShares(
  recipe: Recipe,
  ingredientsById: ReadonlyMap<string, Ingredient>,
): Recipe {
  const undecided = (line: RecipeIngredient) =>
    line.coating !== undefined && line.coating.fraction === undefined;
  if (!recipe.ingredients.some((line) => undecided(line) && isCoatingRole(line.coating?.role))) {
    return recipe;
  }
  const fractions = coatingFractions(
    recipe.ingredients.map((line) => {
      const ingredient = ingredientsById.get(line.ingredientId);
      return {
        role: undecided(line) ? line.coating!.role : "none",
        grams: ingredient && resolveEdibleMassGrams(line, ingredient).grams,
        isFish: ingredient !== undefined && isFishForCoating(ingredient),
      };
    }),
  );
  return {
    ...recipe,
    ingredients: recipe.ingredients.map((line, index) => {
      const fraction = fractions[index];
      return fraction === undefined ? line : { ...line, coating: { ...line.coating!, fraction } };
    }),
  };
}

/** Spiselig masse av alt linjen oppgir, også panering som blir igjen i formen. */
function resolveEdibleMassGrams(
  recipeIngredient: RecipeIngredient,
  ingredient: Ingredient,
): IngredientMassResult {
  const stated = resolveStatedMassGrams(recipeIngredient, ingredient);
  if (!stated.ok || stated.grams === undefined) return stated;
  const weight = lineEdibleWeight(recipeIngredient, ingredient);
  if (weight.basis === "edible") return stated;
  if (weight.fraction === 0) {
    return {
      ...stated,
      grams: 0,
      assumptions: [
        ...stated.assumptions,
        "Kokevannet helles av og er ikke en del av retten, så det regnes ikke med.",
      ],
    };
  }
  if (weight.fraction === undefined) {
    return {
      ingredientId: stated.ingredientId,
      ok: false,
      reason: "missing_edible_fraction",
      assumptions: [
        ...stated.assumptions,
        "Vekten er med bein, skall eller væske, og spiselig andel mangler; kan ikke regnes om til spiselig vekt.",
      ],
    };
  }
  return {
    ...stated,
    grams: stated.grams * weight.fraction,
    assumptions: [
      ...stated.assumptions,
      `Vekten er med ${recipeIngredient.edibleWeight?.productEan ? "væske" : "bein eller skall"}: ${stated.grams} g × ${weight.fraction} spiselig andel.`,
    ],
  };
}

/**
 * Massen linjen oppgir. Er en tørr vare målt ferdig kokt («2 cups cooked rice»), regnes den om til tørr vekt
 * (#932), for tallene per 100 g gjelder den tørre varen. Er det ikke avgjort, er massen ukjent.
 */
function resolveStatedMassGrams(
  recipeIngredient: RecipeIngredient,
  ingredient: Ingredient,
): IngredientMassResult {
  if (needsMeasuredFormDecision(recipeIngredient, ingredient)) {
    return {
      ingredientId: recipeIngredient.ingredientId,
      ok: false,
      reason: "undecided_measured_form",
      assumptions: ["Det er ikke avgjort om mengden er målt før eller etter koking."],
    };
  }
  const cooked = cookedFormOfLine(recipeIngredient, ingredient);
  if (cooked === undefined) return resolveWeighedMassGrams(recipeIngredient, ingredient);
  const { densityGramPerMl, dryFraction } = cooked;
  const weighed = resolveWeighedMassGrams(recipeIngredient, {
    ...ingredient,
    densityGramPerMl,
    variantWeights: undefined,
  });
  if (weighed.grams === undefined) return weighed;
  return {
    ...weighed,
    grams: weighed.grams * dryFraction,
    assumptions: [
      ...weighed.assumptions,
      `Målt kokt: ${weighed.grams} g × ${dryFraction} tørr vare per gram kokt.`,
    ],
  };
}

/**
 * Løser massen (gram) slik linjen oppgir den, ut fra kanonisk mengde og ingrediensens tetthet.
 *
 *  - kanonisk enhet `g`  → returnerer `canonicalQuantity` direkte.
 *  - kanonisk enhet `ml` + `densityGramPerMl` → returnerer `canonicalQuantity * densityGramPerMl`.
 *  - kanonisk enhet `ml` uten tetthet → `ok: false`, `reason: "missing_density"` (kaster ikke).
 */
function resolveWeighedMassGrams(
  recipeIngredient: RecipeIngredient,
  ingredient: Ingredient,
): IngredientMassResult {
  const ingredientId = recipeIngredient.ingredientId;
  const { canonicalQuantity, canonicalUnit, displayQuantity, displayUnit } = recipeIngredient;

  // Telt råvare (`stk`) uten kanonisk masse, men med kjent standardvekt per stykk (ADR 0060):
  // masse = antall × gramPerPiece. Dette er den deterministiske `stk→g`-grenen som
  // `assessMassProvenanceCoverage` forventer (gramPerPiece er kildebelagt fra porsjonsdata).
  // Gjelder KUN hele stykker: en linje som teller delenheter (`countedUnit`, f.eks. «fedd») hopper
  // over denne grenen, siden gramPerPiece er den hele varen og ville gitt kraftig overestimat (ADR 0099).
  // Sier oppskriften at stykkene er store eller små, gjelder kildens vekt for størrelsen (#918).
  const gramPerPiece = gramPerPieceFor(recipeIngredient, ingredient);
  if (
    canonicalQuantity === undefined &&
    displayUnit === "stk" &&
    recipeIngredient.countedUnit === undefined &&
    displayQuantity !== undefined &&
    gramPerPiece !== undefined
  ) {
    return {
      ingredientId,
      ok: true,
      grams: displayQuantity * gramPerPiece,
      assumptions: [
        `Telt enhet: ${displayQuantity} stk × ${gramPerPiece} g/stk (${gramPerPiece === ingredient.gramPerPiece ? "standardvekt" : "kildens vekt for størrelsen"}).`,
      ],
    };
  }

  // Telt DELENHET (`countedUnit`, ADR 0099/0123) med KILDEBELAGT standardvekt per delenhet: masse =
  // antall × gramPerCountedUnit[countedUnit] (f.eks. «2 fedd» × 3 g/fedd). En eksplisitt
  // `canonicalQuantity` på linjen har forrang (håndteres av g-grenen under – guarden `canonicalQuantity
  // === undefined` her). Hel-vare-vekten (`gramPerPiece`) brukes ALDRI for en delenhet (ADR 0099).
  const countedUnit = recipeIngredient.countedUnit;
  if (
    canonicalQuantity === undefined &&
    displayUnit === "stk" &&
    countedUnit !== undefined &&
    displayQuantity !== undefined
  ) {
    const gramsPerCountedUnit = ingredient.gramPerCountedUnit?.[countedUnit];
    if (gramsPerCountedUnit !== undefined) {
      return {
        ingredientId,
        ok: true,
        grams: displayQuantity * gramsPerCountedUnit,
        assumptions: [
          `Telt delenhet: ${displayQuantity} ${countedUnit} × ${gramsPerCountedUnit} g/${countedUnit} (kildebelagt standardvekt).`,
        ],
      };
    }
  }

  // Telt råvare uten kjent standardvekt (ADR 0029), telt delenhet uten eksplisitt masse ELLER kjent
  // delenhets-standardvekt (ADR 0099/0123) eller uspesifisert mengde (ADR 0054): ingen massebidrag, men ingen feil.
  if (canonicalQuantity === undefined || canonicalUnit === undefined) {
    // Bevisst mengdeløs linje («etter smak», ADR 0054): eget reason, så konsumenter kan behandle den
    // som neglisjerbar i stedet for et datahull. Skilles fra telte varer uten kjent standardvekt.
    if (recipeIngredient.unspecifiedQuantity === true) {
      return {
        ingredientId,
        ok: false,
        reason: "unspecified_quantity",
        assumptions: [
          "Linjen er bevisst mengdeløs («etter smak», ADR 0054); gir ikke massebidrag.",
        ],
      };
    }
    const reason =
      recipeIngredient.countedUnit !== undefined
        ? `Linjen teller delenheter (${recipeIngredient.countedUnit}) uten eksplisitt masse i gram, og ingrediensen mangler en kildebelagt standardvekt per ${recipeIngredient.countedUnit}; hel-vare-vekten brukes ikke (ADR 0099/0123). Gir ikke massebidrag.`
        : "Linjen mangler kanonisk masse (telt enhet uten kjent standardvekt); gir ikke massebidrag.";
    return {
      ingredientId,
      ok: false,
      reason: "missing_canonical_mass",
      assumptions: [reason],
    };
  }

  if (canonicalUnit === "g") {
    return {
      ingredientId,
      ok: true,
      grams: canonicalQuantity,
      assumptions: ["Kanonisk enhet er gram; ingen tetthet nødvendig."],
    };
  }

  // canonicalUnit === "ml": volum → masse krever tetthet.
  const density = weightFactsOfLine(recipeIngredient, ingredient).densityGramPerMl;
  if (density === undefined) {
    return {
      ingredientId,
      ok: false,
      reason: "missing_density",
      assumptions: [
        `Kanonisk enhet er ml (${canonicalQuantity} ml), men ingrediensen mangler densityGramPerMl; kan ikke konvertere til gram.`,
      ],
    };
  }
  return {
    ingredientId,
    ok: true,
    grams: canonicalQuantity * density,
    assumptions: [`Volum→masse: ${canonicalQuantity} ml × ${density} g/ml.`],
  };
}

/**
 * Vektfaktaet om ingrediensen som linjens gram bygger på: tettheten for et volum, standardvekten for hele
 * stykker og skiver. `undefined` når linjen har vekten selv, er målt kokt, teller andre deler eller ikke kan løses. En stk-linje der
 * antallet alt er regnet om til gram med standardvekten, bygger fortsatt på den.
 */
export function weightFactUsed(
  line: RecipeIngredient,
  ingredient: Ingredient,
): MassAttribute | undefined {
  const mass = resolveEdibleMassGrams(line, ingredient);
  if (!mass.ok || mass.grams === undefined || cookedFormOfLine(line, ingredient)) return undefined;
  if (line.canonicalUnit === "ml") return "densityGramPerMl";
  if (line.displayUnit !== "stk") return undefined;
  const attribute =
    line.countedUnit === undefined ? "gramPerPiece" : `gramPerCountedUnit.${line.countedUnit}`;
  if (!isMassAttribute(attribute)) return undefined;
  const perUnit =
    attribute === "gramPerPiece"
      ? gramPerPieceFor(line, ingredient)
      : massValueOf(ingredient, attribute);
  const byCount = (line.displayQuantity ?? 0) * (perUnit ?? 0);
  return byCount > 0 && Math.abs(mass.grams - byCount) < 1e-6 * byCount ? attribute : undefined;
}

/**
 * Løser massen for alle linjene i en oppskrift. `ingredientsById` må inneholde ingrediensdataene
 * linjene peker på (via `ingredientId`). Linjer uten matchende ingrediens får
 * `reason: "missing_ingredient"`.
 */
export function resolveRecipeIngredientMasses(
  recipe: Recipe,
  ingredientsById: ReadonlyMap<string, Ingredient>,
): IngredientMassResult[] {
  return withCoatingShares(recipe, ingredientsById).ingredients.map((line) => {
    const ingredient = ingredientsById.get(line.ingredientId);
    if (ingredient === undefined) {
      return {
        ingredientId: line.ingredientId,
        ok: false,
        reason: "missing_ingredient",
        assumptions: ["Fant ikke ingrediensdata; kan ikke slå opp tetthet."],
      };
    }
    return resolveIngredientMassGrams(line, ingredient);
  });
}

/** En linje uten beregnbar masse. */
export interface UnresolvedMassLine {
  ingredientId: string;
  /** Linjens plass i `recipe.ingredients`. */
  lineIndex: number;
  reason: MassResolutionReason;
  /** Øvre grense (gram) når linjen kan begrenses ovenfra, ellers `undefined`. */
  upperBoundGrams?: number;
  /**
   * Telt linje som kan stå uten vekt: helt krydder som tas ut før servering (regel 4ea97974, ADR 0190 pkt. 8)
   * urter i blader (#957), timiankvister eller safrantråder (#1140). Neglisjerbar i dekningssjekker, som «etter smak»-linjer.
   */
  uncounted?: UncountedLineKind;
}

/** Oppskriftens linjer delt i løste (med gram) og uløste (med årsak), pluss aggregater. */
export interface RecipeMassLines {
  /** Linjer som fikk masse, i oppskriftens rekkefølge. `lineIndex` peker inn i `recipe.ingredients`. */
  resolvedMassLines: { ingredientId: string; grams: number; lineIndex: number }[];
  /**
   * Linjer uten beregnbar masse, med årsak og (når mulig) en ØVRE grense for massen i gram
   * (`upperBoundGrams`, fra `unresolvedLineUpperBoundGrams`). `undefined` når linjen ikke kan begrenses
   * ovenfra (telt/uspesifisert uten kjent volum). Lar konsumenter veie uløste linjer konservativt.
   */
  unresolvedMassLines: UnresolvedMassLine[];
  totalLines: number;
  resolvedLines: number;
  /** Sum av de løste linjenes masse (gram). Delsum når dekningen er ufullstendig. */
  totalResolvedMassGrams: number;
}

/**
 * Løser massen for hver oppskriftslinje og deler i løste/uløste linjer med aggregater. Felles
 * byggestein for faktabaserte per-porsjon-aggregeringer (næring, miljø, …) som vekter etter masse.
 * Kaster ikke – uløste linjer bærer `reason`.
 */
export function resolveRecipeMassLines(
  recipe: Recipe,
  ingredientsById: ReadonlyMap<string, Ingredient>,
): RecipeMassLines {
  const resolvedMassLines: RecipeMassLines["resolvedMassLines"] = [];
  const unresolvedMassLines: UnresolvedMassLine[] = [];
  // `resolveRecipeIngredientMasses` bevarer oppskriftens linjerekkefølge, så `results[i]` ↔
  // `recipe.ingredients[i]`. Linjen trengs for å begrense en uløst volum-/gram-linje ovenfra.
  const results = resolveRecipeIngredientMasses(recipe, ingredientsById);
  results.forEach((result, i) => {
    if (result.ok && result.grams !== undefined) {
      resolvedMassLines.push({
        ingredientId: result.ingredientId,
        grams: result.grams,
        lineIndex: i,
      });
    } else {
      const line = recipe.ingredients[i];
      const reason = result.reason ?? "missing_density";
      const ingredient = ingredientsById.get(result.ingredientId);
      const uncounted =
        reason === "missing_canonical_mass" && ingredient !== undefined && line !== undefined
          ? uncountedLineKind(ingredient, line)
          : undefined;
      unresolvedMassLines.push({
        ingredientId: result.ingredientId,
        lineIndex: i,
        reason,
        upperBoundGrams: line ? unresolvedLineUpperBoundGrams(line) : undefined,
        ...(uncounted ? { uncounted } : {}),
      });
    }
  });
  return {
    resolvedMassLines,
    unresolvedMassLines,
    totalLines: recipe.ingredients.length,
    resolvedLines: resolvedMassLines.length,
    totalResolvedMassGrams: resolvedMassLines.reduce((sum, l) => sum + l.grams, 0),
  };
}

/**
 * Estimerer total masse (gram) for en oppskrift. `ok` er true bare når ALLE linjer ble løst;
 * `totalGrams` er likevel summen av de løste linjene (delsum) for delvis forklarbarhet.
 */
export function estimateRecipeTotalMassGrams(
  recipe: Recipe,
  ingredientsById: ReadonlyMap<string, Ingredient>,
): RecipeMassEstimate {
  const perIngredient = resolveRecipeIngredientMasses(recipe, ingredientsById);
  const unresolved = perIngredient.filter((result) => !result.ok);
  const totalGrams = perIngredient.reduce((sum, result) => sum + (result.grams ?? 0), 0);
  return {
    ok: unresolved.length === 0,
    totalGrams,
    resolvedCount: perIngredient.length - unresolved.length,
    totalCount: perIngredient.length,
    perIngredient,
    unresolved,
  };
}

/** Forklarende per-porsjon-massekontekst for en oppskrift (ikke selve skårbasisen). */
export interface RecipeServingMassEstimate {
  servings: number;
  /** Sum av de løste linjenes masse (gram). Delsum når dekningen er ufullstendig. */
  totalResolvedMassGrams: number;
  /** `totalResolvedMassGrams / servings` (0 hvis ingenting løst). */
  estimatedServingMassGrams: number;
  resolvedLines: number;
  totalLines: number;
  /** Andel linjer hvis masse kunne løses (linjebasert; masse for uløste linjer er ukjent). */
  massCoverage: number;
  /** Linjer uten beregnbar masse. */
  unresolvedMassLines: { ingredientId: string; reason: MassResolutionReason }[];
  /** True bare hvis ALLE linjer fikk masse. */
  complete: boolean;
}

/**
 * Estimerer per-porsjon-masse fra total beregnet masse og `recipe.servings`.
 *
 * Dette er FORKLARENDE kontekst, ikke en skårbasis: `estimatedServingMassGrams` bygger kun på de
 * linjene som faktisk fikk masse (delsum ved ufullstendig dekning). Masse for uløste linjer er
 * ukjent, så porsjonsmassen kan være for lav når `complete` er false.
 */
export function estimateServingMassGrams(
  recipe: Recipe,
  ingredientsById: ReadonlyMap<string, Ingredient>,
): RecipeServingMassEstimate {
  const perIngredient = resolveRecipeIngredientMasses(recipe, ingredientsById);
  const totalLines = perIngredient.length;
  const unresolved = perIngredient.filter((result) => !result.ok);
  const resolvedLines = totalLines - unresolved.length;
  const totalResolvedMassGrams = perIngredient.reduce(
    (sum, result) => sum + (result.grams ?? 0),
    0,
  );
  const servings = recipe.servings;
  return {
    servings,
    totalResolvedMassGrams,
    estimatedServingMassGrams: servings > 0 ? totalResolvedMassGrams / servings : 0,
    resolvedLines,
    totalLines,
    massCoverage: totalLines === 0 ? 0 : resolvedLines / totalLines,
    unresolvedMassLines: unresolved.map((result) => ({
      ingredientId: result.ingredientId,
      reason: result.reason ?? "missing_density",
    })),
    complete: unresolved.length === 0,
  };
}
