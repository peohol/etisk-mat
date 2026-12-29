import {
  gapDimensionKey,
  isRecipeHeldBack,
  isSubstantialLine,
  lineGivesScore,
  lineLacksNutrition,
  type Ingredient,
  type IngredientGapDimension,
  type LineReadiness,
  type Recipe,
} from "@etisk-mat/domain";
import { isEnvironmentDocumentedHole } from "@etisk-mat/impact";
import { closedGapsForRecipe, hasClimateValue, hasEnvironmentCoverage } from "@etisk-mat/scoring";
import type { PipelineStores } from "./steps";

/**
 * Levedyktighets- og arbeidsliste-vurdering for en kanonisert oppskrift (ADR 0093, reviderer ADR
 * 0089). Deterministisk; ingen modellkall. Skiller to ting:
 *
 *   - **`viable`** (avgjør HOLD-TILBAKE): kan retten gi minst én delskår? Sant når MINST ÉN
 *     substansiell linje har BÅDE løst masse OG minst ett dimensjonsbevis (ernæring eller miljø).
 *     Usant ⇒ «de aller tynneste» (f.eks. ingen masse i det hele tatt) ⇒ retten holdes tilbake
 *     (`blocked_on_ingredients`, en re-inntakbar admin-kø for datautfylling – IKKE innholds-review).
 *   - **`incompleteIngredients`** (avgjør OGSÅ HOLD-TILBAKE, ADR 0098): substansielle linjer der
 *     ingrediensen mangler ALL næringsdata («tom ingrediensside»). Holder retten tilbake til de
 *     fylles eller merkes «ikke mulig å fylle ut» (admin-kø), selv om retten ellers er levedyktig.
 *   - **`gaps`** (ARBEIDSLISTE): substansielle linjer som mangler en kjernedimensjon. Manglende MILJØ
 *     eller masse blokkerer IKKE publisering (ADR 0093) – vises som «Ikke vurdert» og mater
 *     admin-utfyllingen. Kjernedimensjonene en linje vurderes mot:
 *       - masse (vekt/volum): mengden må kunne løses kanonisk.
 *       - ernæring (health): minst ett godkjent ernæringsbevis (vann er unntatt – ernæringsmessig inert).
 *       - miljø (environment): minst ett godkjent miljøbevis ELLER at miljø er N/A for ingrediensen
 *         (dokumentert P&N-hull / ikke mappbar – kan ikke skaffes, så det er ikke et ekte hull).
 *
 * Linjer som ER unntatt (teller verken i `viable` eller `gaps`): uspesifisert mengde
 * (`unspecifiedQuantity`, f.eks. «salt etter behov») og garnityr (`isGarnish`).
 */

/** Hvilke kjernedimensjoner som mangler for én substansiell ingredienslinje. */
export interface IngredientGap {
  ingredientId: string;
  /** Lesbart navn (kanonisk navn hvis ingrediensen finnes, ellers id-en). */
  name: string;
  /** Manglende kjernedimensjoner (norsk: "masse", "ernæring", "miljø"). */
  missing: string[];
}

export interface ReadinessAssessment {
  /** Skal retten holdes tilbake? Den felles regelen (`isRecipeHeldBack`): ikke `viable`, eller `incompleteIngredients`. */
  heldBack: boolean;
  /**
   * Kan retten skåres i det hele tatt? Sant når ≥1 substansiell linje har BÅDE løst masse OG minst
   * ett dimensjonsbevis. Usant ⇒ hold tilbake (`blocked_on_ingredients`) – for tynn til en skår.
   */
  viable: boolean;
  /** Arbeidsliste: linjer med ≥1 manglende kjernedimensjon (driver «Ikke vurdert» + admin-utfylling). */
  gaps: IngredientGap[];
  /**
   * Substansielle linjer der ingrediensen mangler ALL næringsdata – en «tom ingrediensside»
   * (ADR 0098 / tilbakemelding #2b). Holder retten tilbake til de fylles eller merkes «ikke mulig å
   * fylle ut» (admin-kø), SELV om retten ellers er levedyktig. Delmengde av `gaps` (de med «ernæring»).
   */
  incompleteIngredients: IngredientGap[];
  /** Antall linjer som teller i vurderingen (ikke uspesifisert mengde/garnityr). */
  substantialLines: number;
  /**
   * Antall linjer unntatt fordi mengden er uspesifisert («etter smak»). Når ALLE linjer er slik
   * (`substantialLines === 0`), er retten en mal/komponer-selv-oppskrift uten fyllbare hull –
   * utfyllingsmalen kan ikke løse den (Fase A-funn #3, ADR 0163).
   */
  unspecifiedLines: number;
}

/**
 * Kan linjens masse løses kanonisk? Sant når `canonicalQuantity` er satt (g/ml/ts/ss avledes
 * deterministisk ved standardisering), eller når linjen er `stk` OG ingrediensen har en sporbar
 * standardvekt (`gramPerPiece`, eller `gramPerCountedUnit` for en telt del). Ellers er massen uløst (ADR 0006).
 */
function isMassResolvable(
  line: Recipe["ingredients"][number],
  ingredient: Ingredient | undefined,
): boolean {
  if (line.canonicalQuantity !== undefined) return true;
  if (line.displayUnit !== "stk") return false;
  // En telt del («skive») veies med delvekten, aldri med vekten av hele varen (ADR 0099).
  return line.countedUnit !== undefined
    ? ingredient?.gramPerCountedUnit?.[line.countedUnit] !== undefined
    : ingredient?.gramPerPiece !== undefined;
}

/** Ernæringsmessig inert vann (unntatt fra ernæringskravet). */
function isNutritionExempt(ingredient: Ingredient | undefined): boolean {
  return ingredient?.canonicalName.toLowerCase() === "vann";
}

/**
 * Er miljø N/A (ikke mulig å skaffe) for ingrediensen? Avgjøres av den AUTORITATIVE hull-listen
 * `isEnvironmentDocumentedHole` (`@etisk-mat/impact`): KUN dokumenterte hull (salt/pepper/krydder/
 * urter, vann – og deres bøyninger) er N/A, for kun DE kan ikke skaffe miljøbevis.
 *
 * VIKTIG (ADR 0091): dette er strengere enn før. Tidligere ble «alt P&N ikke kunne mappe» behandlet
 * som N/A, men det var et hull i gaten: en ikke-mappbar ikke-hull-vare (f.eks. en feilkategorisert
 * høy-impact-ingrediens) slapp da forbi OG telte som NULL miljøbelastning. Nå: er varen ikke et
 * dokumentert hull og mangler miljøbevis, er det et ekte hull → retten PARKERES (i stedet for å
 * skåres på et kunstig lavt grunnlag). Bøynings-fiksen (ADR 0091) sørger for at belgvekster
 * (kikerter/linser/bønner) mapper riktig, så de ikke parkerer i utrengsmål. (Biodiversitet er
 * bevisst buntet inn i «miljø» for v1 – gates ikke separat; se ADR 0089.)
 */
function isEnvironmentNotApplicable(ingredient: Ingredient | undefined): boolean {
  if (ingredient === undefined) return false;
  return isEnvironmentDocumentedHole(ingredient.canonicalName);
}

/**
 * Datahullene som er avklart i oppskriften selv: en saus over 1 ss er ikke avklart for næring (#938).
 * Underoppskrifter har bestått sin egen kontroll og er ikke med.
 */
export async function closedGapsInRecipe(
  recipe: Recipe,
  stores: Pick<PipelineStores, "ingredients" | "closedGaps">,
): Promise<ReadonlySet<string>> {
  const { closedGaps } = stores;
  if (!closedGaps || closedGaps.size === 0) return new Set();
  const ids = [...new Set(recipe.ingredients.map((line) => line.ingredientId))];
  const found = await Promise.all(ids.map((id) => stores.ingredients.getById(id)));
  const ingredientsById = new Map(
    found.flatMap((ingredient, index) => (ingredient ? [[ids[index]!, ingredient] as const] : [])),
  );
  return closedGapsForRecipe(recipe, closedGaps, { recipesById: new Map(), ingredientsById });
}

/**
 * Vurderer hver SUBSTANSIELL ingredienslinje i en kanonisert oppskrift: bygger arbeidslista (`gaps`)
 * mot kjernedimensjonene (masse + ernæring + miljø) OG avgjør om retten er `viable` (kan gi minst én
 * delskår). Deterministisk; ingen modellkall (ADR 0093).
 */
export async function assessIngredientReadiness(
  recipe: Recipe,
  stores: Pick<PipelineStores, "ingredients" | "evidence" | "closedGaps">,
  options: {
    /**
     * Ingredient-id-er som får NÆRING via et datalån (ADR 0130/0131): en låntaker uten egen
     * næring låner fra en lignende korpus-ingrediens, og skåringen (`runScoreStep`) union-er den
     * lånte næringen inn. Uten dette ville gaten se låntakeren som en «tom ingrediensside» og holde
     * retten tilbake (ADR 0098), selv om skåringen straks etterpå fyller hullet – en falsk blokk.
     * Gaten må derfor kjenne de samme aktive lånene som skåringen.
     */
    nutritionFromBorrow?: ReadonlySet<string>;
  } = {},
): Promise<ReadinessAssessment> {
  const gaps: IngredientGap[] = [];
  const lines: LineReadiness[] = [];
  let substantialLines = 0;
  let unspecifiedLines = 0;
  const nutritionFromBorrow = options.nutritionFromBorrow ?? new Set<string>();

  const closedGaps = await closedGapsInRecipe(recipe, stores);

  for (const line of recipe.ingredients) {
    // Unntatte linjer (spor/garnityr) teller verken i viable eller gaps.
    if (!isSubstantialLine(line)) {
      if (line.unspecifiedQuantity === true) unspecifiedLines += 1;
      continue;
    }
    substantialLines += 1;

    // Underoppskrift-linje (ADR 0120): dataene kommer fra underoppskriftens egne råvarer (flatet ut i
    // skåringen), ikke fra plassholderingrediensen. En `subRecipeId` settes kun mot en PUBLISERT
    // underoppskrift som alt har bestått sin egen readiness-gate, så linjen bidrar til levedyktighet og
    // gates IKKE mot den (tomme) plassholderen – ellers ville en sammensatt rett blitt holdt tilbake på
    // plassholderens manglende næring og aldri nådd skåringen.
    if (line.subRecipeId !== undefined) {
      lines.push({
        massResolvable: true,
        hasNutrition: true,
        hasEnvironment: true,
        nutritionNotNeeded: false,
      });
      continue;
    }

    const ingredient = await stores.ingredients.getById(line.ingredientId);
    const name = ingredient?.canonicalName ?? line.ingredientId;
    const massResolvable = isMassResolvable(line, ingredient);
    const nutrition = await stores.evidence.nutritionFor(line.ingredientId);
    const environment = await stores.evidence.environmentFor(line.ingredientId);
    // Næring finnes for linjen når den har eget bevis ELLER et aktivt datalån gir den (ADR 0130/0131) –
    // samme lån som skåringen union-er inn. Ellers ville en låntaker (f.eks. kajennepepper ← chilipulver)
    // blitt sett som en tom ingrediensside og holdt retten tilbake selv om skåringen straks fyller hullet.
    const hasNutrition = nutrition.length > 0 || nutritionFromBorrow.has(line.ingredientId);

    // Et område godkjent som «ikke aktuelt» (ADR 0178) er avklart og skal ikke holde retten tilbake.
    const closed = (dimension: IngredientGapDimension) =>
      closedGaps.has(gapDimensionKey(line.ingredientId, dimension));
    const readiness: LineReadiness = {
      massResolvable,
      hasNutrition,
      hasEnvironment: hasClimateValue(environment, line.ingredientId),
      nutritionNotNeeded: isNutritionExempt(ingredient) || closed("nutrition"),
    };

    lines.push(readiness);

    const missing: string[] = [];
    // Masse (vekt/volum).
    if (!massResolvable) missing.push("masse");
    // Ernæring (health) – vann og «ikke aktuelt» er unntatt, og et datalån teller som næringsdekning.
    if (lineLacksNutrition(readiness)) missing.push("ernæring");
    // Miljø (environment) – unntatt når miljø er N/A (dokumentert hull eller «ikke aktuelt»). Klimatall
    // alene er nok til å gi skår, men er fortsatt et hull uten økotoksisitet (#801).
    if (
      !hasEnvironmentCoverage(environment, line.ingredientId) &&
      !isEnvironmentNotApplicable(ingredient) &&
      !closed("environment")
    ) {
      missing.push("miljø");
    }

    if (missing.length > 0) gaps.push({ ingredientId: line.ingredientId, name, missing });
  }

  // Tom ingrediensside (ADR 0098 / tilbakemelding #2b): en substansiell, ikke-unntatt ingrediens UTEN
  // næringsbevis. Slike holder retten tilbake (admin-kø) til de fylles/merkes – i motsetning til tynt
  // MILJØ eller uløst masse, som fortsatt publiseres som «Ikke vurdert» (ADR 0093/0094).
  const incompleteIngredients = gaps.filter((gap) => gap.missing.includes("ernæring"));

  return {
    heldBack: isRecipeHeldBack(lines),
    viable: lines.some(lineGivesScore),
    gaps,
    incompleteIngredients,
    substantialLines,
    unspecifiedLines,
  };
}

/**
 * Bygger den menneskelesbare HOLD-TILBAKE-meldingen (norsk bokmål) for en oppskrift som holdes
 * tilbake (`blocked_on_ingredients`). Tre grunner, i prioritert rekkefølge:
 *   1. **Mal uten mengder** (Fase A-funn #3, ADR 0163): ALLE linjer er uspesifiserte («etter smak»)
 *      – ingen fyllbare hull finnes, så datautfylling (fill-in) kan ikke løse den. Sies eksplisitt,
 *      ellers ender admin i en blindvei med en tom utfyllingsmal. MERK: i normal drift rutes denne
 *      klassen nå til `needs_review` FØR den når hold-tilbake-køen (ADR 0164, `runGatherEvidenceStep`);
 *      denne grenen er da fallbacken når review-issue-artefaktet ikke kan persisteres (ingen
 *      `reviewIssues`-store) – og forklaringen den gir er fortsatt ærlig og korrekt.
 *   2. **Ufullstendige ingredienser** (ADR 0098): én eller flere substansielle ingredienser har en
 *      tom side (mangler all næringsdata). Disse må fylles – eller merkes «ikke mulig å fylle ut» i
 *      admin-køen (fase 3) – før retten publiseres.
 *   3. **For tynn til en skår** (ADR 0093): retten er ikke levedyktig (ingen delskår mulig).
 * Brukes som kandidatens `lastError`, slik at admin ser nøyaktig hva som mangler.
 */
export function describeHeldBack(assessment: ReadinessAssessment): string {
  const { gaps, incompleteIngredients } = assessment;
  if (!assessment.viable && assessment.substantialLines === 0 && assessment.unspecifiedLines > 0) {
    return (
      "HOLDT TILBAKE (mal uten mengder): ingen ingredienslinje har en spesifisert mengde – alle er " +
      "«etter smak» eller garnityr – så ingen skår kan beregnes og datautfyllingen (fill-in) har " +
      "ingenting å fylle. Dette er i praksis en komponer-selv-/teknikk-mal, ikke en publiserbar " +
      "oppskrift. Se ADR 0163 for anbefalt håndtering (mengder settes i vurderingsflaten, eller " +
      "kandidaten avvises)."
    );
  }
  if (incompleteIngredients.length > 0) {
    const names = incompleteIngredients.map((gap) => gap.name).join(", ");
    return (
      `HOLDT TILBAKE (ufullstendige ingredienser): ${names} mangler næringsdata (tom ingrediensside). ` +
      "Agentkøen fyller næringsdata eller avklarer dem som «ikke aktuelt»; da går oppskriften videre " +
      "i neste kjøring."
    );
  }
  const perIngredient = gaps
    .map((gap) => `${gap.name} mangler ${gap.missing.join(", ")}`)
    .join("; ");
  const detail = perIngredient.length > 0 ? ` Mangler: ${perIngredient}.` : "";
  // Med tom arbeidsliste er «fyll inn data»-rådet en blindvei (ingenting å fylle) – f.eks. en rett
  // med kun vann (unntatt fra både ernærings- og miljøkravet) eller kun garnityr. Si det ærlig.
  const advice =
    gaps.length > 0
      ? " Agentkøen fyller manglende data; da går oppskriften videre i neste kjøring."
      : " Arbeidslista er tom – ingen datautfylling kan løse dette (se ADR 0163 for håndtering).";
  return "HOLDT TILBAKE (for lite kildebelagt data til å beregne noen skår)." + detail + advice;
}
