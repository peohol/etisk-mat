import { foldDiacritics, norwegianStemPattern } from "./common";
import { quantitiesNotHighestInRange } from "./quantityCrossCheck";
import {
  isOptionalInSource,
  lostSourceQuantities,
  lostSourceQuantityExplanation,
} from "./sourceQuantity";
import {
  canonicalizeEquipmentName,
  coveredEquipmentIds,
  isEquipmentNameInText,
  equipmentMentionedInText,
  isEquipmentMentioned,
} from "./equipment";
import { coatingContextLines, undecidedCoatingPosition } from "./coating";
import { needsMeasuredFormDecision } from "./cookedForm";
import { lineWeightIncludesLiquid, needsEdibleWeightDecision } from "./edibleWeight";
import type { Ingredient } from "./ingredient";
import type { CanonicalizationLineMatch } from "./ingredientCanonicalization";
import type { Recipe, RecipeIngredient } from "./recipe";
import type { PortionProblem } from "./portionControl";
import { hasUndecidedServings, type ServingsOrigin } from "./recipeServings";
import type { SkepticFinding } from "./skepticReview";
import type { RecipeStep, StepKind } from "./recipeStep";
import { instructionSteps } from "./recipeStepEditing";
import {
  checkStepContainerConsistency,
  type ContainerConsistencyProblemKind,
} from "./recipeStepContainers";
import {
  ReviewIssue,
  deriveReviewIssueId,
  type ReviewIssueKind,
  type ReviewIssueSeverity,
} from "./reviewIssue";

/**
 * Deterministisk deteksjon av FORMBASERTE review-problemer på en oppskrifts ingredienslinjer (ADR 0102,
 * Fase 2). Ren funksjon – ingen I/O, ingen ingrediens-/evidens-oppslag (de data-avhengige sjekkene –
 * manglende miljø/velferd/pris, ubrukt beholder, sammensatt ingrediens – kjøres i pipeline-laget der
 * stores finnes). Genererer `ReviewIssue`-er med deterministiske id-er, slik at en `ReviewResolution`
 * forblir koblet ved re-kjøring.
 */

/** Korte, brukerrettede etiketter per issue-type (til publiseringsgatens blocker-liste / admin-UI). */
const REVIEW_ISSUE_KIND_LABELS: Record<ReviewIssueKind, string> = {
  uncertain_ingredient_match: "Usikker ingrediens-match",
  missing_nutrition: "Mangler næringsdata",
  manual_nutrition: "Manuelt innlagt næring",
  missing_micronutrients: "Mangler mikronæring",
  borrowed_nutrition: "Lånt næringsdata",
  composite_ingredient: "Sammensatt rett som ingrediens",
  ill_defined_quantity: "Uklar/uspesifisert mengde",
  optional_ingredient: "Valgfri ingrediens",
  quantity_in_note: "Mengde i fritekstnotat",
  missing_environment: "Mangler miljødata",
  missing_welfare: "Mangler dyrevelferdsdata",
  missing_price: "Mangler prisdata",
  unused_equipment: "Ubrukt utstyr/beholder",
  missing_equipment: "Utstyr brukt i steg mangler på utstyrslista",
  unused_ingredient: "Ubrukt ingrediens",
  removed_ingredient_in_steps: "Steg nevner en fjernet ingrediens",
  prep_cook_inconsistency: "Feil i forberedelser/tilbereding",
  container_inconsistency: "Uklar beholder mellom stegene",
  missing_kcal_scaling: "Manglende kcal-skalering",
  missing_weight: "Mangler vekt",
  missing_servings: "Kilden oppgir ikke antall porsjoner",
  unreviewed_portions: "Porsjonen er ikke vurdert",
  missing_ingredient: "Ingrediens mangler på listen",
  source_deviation: "Avviker fra kilden",
  uncertain_edible_weight: "Uklart om vekten er med bein, skall eller væske",
  uncertain_cooked_amount: "Uklart om mengden er målt før eller etter koking",
  uncertain_coating: "Uklart hvor mye av paneringen som spises",
};

/** Kort, ferdig formulert grunn for publiseringsgatens blocker-liste (med linjenr. der relevant). */
export function reviewIssueGateLabel(issue: ReviewIssue): string {
  const base = REVIEW_ISSUE_KIND_LABELS[issue.kind];
  if (issue.linePosition !== undefined) return `${base} (linje ${issue.linePosition + 1})`;
  if (issue.equipmentName !== undefined) return `${base}: ${issue.equipmentName}`;
  return base;
}

function buildLineIssue(params: {
  candidateId: string;
  ingredientId: string;
  linePosition: number;
  kind: ReviewIssueKind;
  explanation: string;
  detectedAt: string;
  /** Standard `blocker` (formfeil stopper publisering); datadekningshull settes til `warning`. */
  severity?: ReviewIssueSeverity;
  context?: Record<string, unknown>;
}): ReviewIssue {
  return ReviewIssue.parse({
    id: deriveReviewIssueId({
      kind: params.kind,
      candidateId: params.candidateId,
      linePosition: params.linePosition,
    }),
    kind: params.kind,
    severity: params.severity ?? "blocker",
    subjectType: "recipe_line",
    candidateId: params.candidateId,
    ingredientId: params.ingredientId,
    linePosition: params.linePosition,
    explanation: params.explanation,
    ...(params.context !== undefined ? { context: params.context } : {}),
    detectedAt: params.detectedAt,
  });
}

/**
 * Formbaserte review-issues for ingredienslinjene. Det ENESTE som holder en oppskrift tilbake her er en
 * reelt UKLAR MENGDE: en publiserbar oppskrift trenger den faktiske ingrediensen + en tydelig mengde,
 * og ingenting annet på linjenivå (repo-eier-beslutning, ADR 0173).
 *
 *  - `ill_defined_quantity`: `unspecifiedQuantity: true` – mengden er uspesifisert og MÅ defineres.
 *    Oppgir kilden en mengde for linjen (`lostSourceQuantities`), er den tapt i standardiseringen: da
 *    står kildelinjen i forklaringen og konteksten, og linjen kan ikke godtas uten mengde. Oppgir kilden
 *    et intervall, og linjen har en annen mengde enn høyeste verdi, meldes det på samme måte (#616).
 *
 * En linje kilden selv kaller valgfri («garlic (optional)»), er ikke en mangel når kilden ikke oppgir mengde: den
 * vises som valgfri og regnes ikke med.
 *
 * Vi flagger bevisst IKKE lenger `optional` (en valgfri ingrediens med en tydelig mengde er fullt
 * publiserbar; `optional` er rent visning og teller likt i skåringen) eller mengde-tokens i
 * fritekstNOTATER (notatet er ren tilleggsinfo – f.eks. et bytteforslag «kan byttes med ¼ ss estragon»
 * – og skal ikke påvirke vurderingen). Gjemmer mengden seg reelt i notatet, mangler linjen en
 * strukturert mengde uansett, og fanges da av `ill_defined_quantity`. Kindene beholdes i vokabularet
 * for eldre, committede artefakter, men genereres ikke. `detectedAt` injiseres (ren funksjon).
 */
export function detectRecipeShapeReviewIssues(
  candidateId: string,
  ingredients: readonly RecipeIngredient[],
  detectedAt: string,
): ReviewIssue[] {
  const issues: ReviewIssue[] = [];
  const lost = lostSourceQuantities(ingredients);
  const notHighest = quantitiesNotHighestInRange(ingredients);
  ingredients.forEach((line, linePosition) => {
    const lostSourceLine = lost.get(linePosition);
    // Godtatt uten mengde av redaksjonen (ADR 0184), eller valgfri i kilden: ikke en mangel, med mindre kilden
    // oppgir mengden.
    const canBeWithoutQuantity =
      line.unspecifiedAccepted === true || (line.optional && isOptionalInSource(line));
    if (line.unspecifiedQuantity && (!canBeWithoutQuantity || lostSourceLine !== undefined)) {
      issues.push(
        buildLineIssue({
          candidateId,
          ingredientId: line.ingredientId,
          linePosition,
          kind: "ill_defined_quantity",
          explanation:
            lostSourceLine !== undefined
              ? lostSourceQuantityExplanation(lostSourceLine)
              : "Mengden er uspesifisert og må defineres tydelig før publisering.",
          ...(lostSourceLine !== undefined ? { context: { sourceLine: lostSourceLine } } : {}),
          detectedAt,
        }),
      );
    }
    const range = notHighest.get(linePosition);
    if (range !== undefined) {
      issues.push(
        buildLineIssue({
          candidateId,
          ingredientId: line.ingredientId,
          linePosition,
          kind: "ill_defined_quantity",
          explanation: range.explanation,
          context: { sourceLine: range.sourceLine },
          detectedAt,
        }),
      );
    }
  });
  return issues;
}

/**
 * `missing_servings` (`blocker`): kilden oppgir ikke ett bestemt antall porsjoner, så antallet i
 * oppskriften er et anslag (#674). Næring, klima og pris per porsjon bygger på det, så oppskriften
 * holdes tilbake til anslaget er godkjent (`set_servings`). Ren funksjon.
 */
export function detectMissingServingsReviewIssues(
  candidateId: string,
  recipe: Pick<Recipe, "servings"> & ServingsOrigin,
  detectedAt: string,
): ReviewIssue[] {
  if (!hasUndecidedServings(recipe)) return [];
  return [
    ReviewIssue.parse({
      id: deriveReviewIssueId({ kind: "missing_servings", candidateId }),
      kind: "missing_servings",
      severity: "blocker",
      subjectType: "recipe_candidate",
      candidateId,
      explanation:
        `Kilden oppgir ikke ett bestemt antall porsjoner. Tallet ${recipe.servings} er et anslag, og ` +
        "næring, klima og pris per porsjon bygger på det. Anslaget må kontrolleres før publisering.",
      context: { estimatedServings: recipe.servings },
      detectedAt,
    }),
  ];
}

/**
 * `unreviewed_portions` (`blocker`): standardporsjonen er ikke vurdert, eller den har fått et avvik ingen har godtatt
 * (ADR 20270101-h4x4). `problems` kommer fra `portionProblems`. Ren funksjon.
 */
export function detectUnreviewedPortionsReviewIssues(
  candidateId: string,
  problems: readonly PortionProblem[],
  detectedAt: string,
): ReviewIssue[] {
  const open = problems.filter(({ blocking }) => blocking);
  if (open.length === 0) return [];
  return [
    ReviewIssue.parse({
      id: deriveReviewIssueId({ kind: "unreviewed_portions", candidateId }),
      kind: "unreviewed_portions",
      severity: "blocker",
      subjectType: "recipe_candidate",
      candidateId,
      explanation: open.map(({ message }) => message).join(" "),
      context: { problems: open.map(({ code }) => code) },
      detectedAt,
    }),
  ];
}

/** En linje med mengde som ikke kan regnes om til gram, målt av kalleren med skåringens masseløsning. */
export interface MissingWeightLine {
  linePosition: number;
  ingredientId: string;
  ingredientName: string;
  /** `density`: volum uten kjent tetthet. `piece`: antall uten kjent vekt per stykk, pakke eller del. */
  missing: "density" | "piece";
  /** Tittelen på underoppskriften ingrediensen står i, når det er der vekten mangler (#748). */
  subRecipeTitle?: string;
}

/**
 * `missing_weight` (`blocker`): linjen har en mengde, men ingen vekt, så ingrediensen faller ut av
 * skårene (#582). Forklaringen navngir ingrediensen og grunnen, og kildelinjene følger med, så en vekt
 * kilden faktisk oppgir, kan leses der. Ren funksjon.
 */
export function detectMissingWeightReviewIssues(
  candidateId: string,
  ingredients: readonly RecipeIngredient[],
  missing: readonly MissingWeightLine[],
  detectedAt: string,
): ReviewIssue[] {
  // Flere råvarer i en underoppskrift kan peke på samme linje: én sak per linje.
  const byLine = new Map<number, MissingWeightLine[]>();
  for (const item of missing) {
    byLine.set(item.linePosition, [...(byLine.get(item.linePosition) ?? []), item]);
  }
  return [...byLine].flatMap(([linePosition, items]) => {
    const line = ingredients[linePosition];
    if (line === undefined) return [];
    const names = [...new Set(items.map((item) => `«${item.ingredientName}»`))].join(", ");
    const quantity = `${line.displayQuantity?.toLocaleString("nb-NO") ?? ""} ${line.countedUnit ?? line.displayUnit ?? ""}`;
    const reason = items.some((item) => item.missing === "piece")
      ? "vi vet ikke hva det veier"
      : "vi vet ikke hvor mye volumet veier";
    const sourceLine = line.sourceLines?.join(" / ");
    const subRecipeTitle = items.find((item) => item.subRecipeTitle !== undefined)?.subRecipeTitle;
    const missingText =
      subRecipeTitle !== undefined
        ? `${names} i underoppskriften «${subRecipeTitle}» mangler vekt, så linjen er ikke med i skårene. ` +
          "Gi ingrediensen vekt der, og kjør denne oppskriften på nytt (requeue). Mengden på denne linjen skal ikke endres. "
        : `${names} er ikke med i skårene: mengden er «${quantity.trim()}», og ${reason}. `;
    return [
      buildLineIssue({
        candidateId,
        ingredientId: line.ingredientId,
        linePosition,
        kind: "missing_weight",
        explanation:
          missingText +
          "Vekten må komme fra oppskriftens kilde eller en godkjent kilde, og skal ikke anslås.",
        ...(sourceLine !== undefined ? { context: { sourceLine } } : {}),
        detectedAt,
      }),
    ];
  });
}

/**
 * Vekter som kan være med bein, skall (#868) eller væske (#910), og vann som kan være kokevann som helles av (#1121).
 * Næring og klima gjelder det som spises, så en slik vekt må avgjøres før publisering: enten hvor mye av den som
 * spises, eller at alt spises. En linje som alt er avgjort, meldes ikke igjen. Eksempeldata publiseres aldri. Ren
 * funksjon.
 */
export function detectUncertainEdibleWeightReviewIssues(
  candidateId: string,
  recipe: Pick<Recipe, "ingredients" | "isExampleData">,
  ingredientsById: ReadonlyMap<string, Parameters<typeof needsEdibleWeightDecision>[1]>,
  detectedAt: string,
): ReviewIssue[] {
  if (recipe.isExampleData) return [];
  return recipe.ingredients.flatMap((line, linePosition) => {
    const ingredient = ingredientsById.get(line.ingredientId);
    if (ingredient === undefined || !needsEdibleWeightDecision(line, ingredient)) return [];
    const { ingredientId, sourceLines } = line;
    return [
      buildLineIssue({
        candidateId,
        ingredientId,
        linePosition,
        kind: "uncertain_edible_weight",
        explanation:
          line.cookingWater === undefined
            ? `Vekten av «${ingredient.canonicalName}» (${line.canonicalQuantity} g) kan være med ${lineWeightIncludesLiquid(line) ? "væsken i boksen" : "bein eller skall"}. ` +
              "Næring og klima regnes av det som spises, så det må avgjøres hvor mye av vekten det er."
            : "Det er uklart om vannet helles av etter kokingen eller blir igjen i retten. Helles det av, skal det " +
              "ikke regnes med i vekt og skår, så det må avgjøres.",
        detectedAt,
        context: {
          ingredientName: ingredient.canonicalName,
          ...(line.canonicalUnit === "g" ? { statedGrams: line.canonicalQuantity } : {}),
          ...(sourceLines ? { sourceLines } : {}),
        },
      }),
    ];
  });
}

/**
 * Ris og pasta der kilden tyder på kokt, uten å avgjøre om mengden er målt før eller etter koking (#932). Tørr
 * ris gir omtrent tre ganger så mye mat, så det må avgjøres før publisering. Eksempeldata publiseres aldri.
 * Ren funksjon.
 */
export function detectUncertainCookedAmountReviewIssues(
  candidateId: string,
  recipe: Pick<Recipe, "ingredients" | "isExampleData">,
  ingredientsById: ReadonlyMap<string, Pick<Ingredient, "canonicalName" | "cookedForm">>,
  detectedAt: string,
): ReviewIssue[] {
  if (recipe.isExampleData) return [];
  return recipe.ingredients.flatMap((line, linePosition) => {
    const ingredient = ingredientsById.get(line.ingredientId);
    if (ingredient === undefined || !needsMeasuredFormDecision(line, ingredient)) return [];
    const { ingredientId, sourceLines, condition } = line;
    return [
      buildLineIssue({
        candidateId,
        ingredientId,
        linePosition,
        kind: "uncertain_cooked_amount",
        explanation:
          `Mengden «${ingredient.canonicalName}» (${line.displayQuantity} ${line.displayUnit}) kan være målt før eller etter koking. ` +
          "Kokt vare veier omtrent tre ganger så mye som tørr, så det må avgjøres hva kilden mener.",
        detectedAt,
        context: {
          ingredientName: ingredient.canonicalName,
          ...(condition ? { condition } : {}),
          ...(sourceLines ? { sourceLines } : {}),
        },
      }),
    ];
  });
}

/**
 * Oppskrifter der maten vendes i mel eller strø (#869). Mye blir igjen i formen, så det må avgjøres hvilke
 * linjer som er maten, melet og strøet før publisering. Koden regner så ut hvor mye som fester seg. En
 * oppskrift som alt er avgjort, meldes ikke igjen. Eksempeldata publiseres aldri. Ren funksjon.
 */
export function detectUncertainCoatingReviewIssues(
  candidateId: string,
  recipe: Pick<Recipe, "ingredients" | "steps" | "isExampleData">,
  ingredientsById: ReadonlyMap<string, Pick<Ingredient, "canonicalName">>,
  detectedAt: string,
): ReviewIssue[] {
  const linePosition = recipe.isExampleData
    ? undefined
    : undecidedCoatingPosition(recipe, ingredientsById);
  const line = linePosition === undefined ? undefined : recipe.ingredients[linePosition];
  if (linePosition === undefined || line === undefined) return [];
  const { ingredientId } = line;
  const ingredientName = ingredientsById.get(ingredientId)?.canonicalName ?? ingredientId;
  return [
    buildLineIssue({
      candidateId,
      ingredientId,
      linePosition,
      kind: "uncertain_coating",
      explanation:
        `Maten ser ut til å vendes i «${ingredientName}», og mye av paneringen blir igjen. Næring og klima ` +
        "regnes av det som fester seg, så det må avgjøres hvilke linjer som er maten, melet og strøet.",
      detectedAt,
      // Alle linjene er med, så en avgjørelse kan bindes til dem den har roller for.
      context: { ingredientName, lines: coatingContextLines(recipe.ingredients) },
    }),
  ];
}

/**
 * Utstyrsdeteksjon BEGGE veier (ADR 0102 problem 2 + ADR 0154):
 *
 *  1. `unused_equipment` (`warning`): utstyr på lista som ingen steg bruker: det er verken koblet til et
 *     steg (`usedInSteps`), nevnt i teksten, eller implisert av handlingene (kniv av «hakk»). At teksten
 *     ikke nevner utstyret, er ikke en feil: leseren skal ikke måtte lese om stekespaden.
 *  2. `missing_equipment` (`blocker`, R8-kompletthet): et kjerneutstyr (kokekar/beholder/ovn,
 *     `requireListed` i vokabularet) omtales i et trinn, men ingenting på utstyrslista kanoniserer
 *     til samme utstyr. Presis (ordgrense + kuratert vokabular) – derfor blokkerende.
 *
 * `steps` skal være TILBEREDINGS-/forberedelsestrinnene (uten «finn frem»-stegene, som lister alt
 * utstyr og ville maskert begge retninger). Ren funksjon.
 */
export function detectEquipmentReviewIssues(
  candidateId: string,
  equipment: readonly string[],
  steps: readonly string[],
  detectedAt: string,
  usedInSteps: readonly string[] = [],
): ReviewIssue[] {
  const boundNames = new Set(usedInSteps.map((name) => name.trim().toLowerCase()));
  const stepsText = steps.join(" \n ").toLowerCase().normalize("NFC");
  const issues: ReviewIssue[] = [];

  // Kanoniske id-er som ER dekket av utstyrslista (for retning 2).
  const listedCanonicalIds = coveredEquipmentIds(equipment);

  // Retning 1: oppført, men ikke brukt/implisert.
  for (const equipmentName of equipment) {
    if (boundNames.has(equipmentName.trim().toLowerCase())) continue;
    const canonical = canonicalizeEquipmentName(equipmentName);
    // Standardredskap (håndredskap som impliseres av en handling, R10/R11 – kniv, skjærefjøl, rivjern,
    // måleskjeer, kjøkkenvekt, sleiv, stekespade …) hører KUN hjemme på utstyrslista og skrives bevisst
    // ALDRI inn i trinnteksten. Handlings-heuristikken deres er dessuten bevisst løs (måling/veiing/
    // røring), så «nevnes ikke i stegene» er ikke et ekte «ubrukt»-funn – de skal aldri gi støy her
    // (repo-eier-tilbakemelding). Avgrenset til `tool` UTEN `requireListed`: vesentlig utstyr med
    // impliedByActions (ovn, kjele, gryte, stekepanne, dørslag, målebeger, blender …) sjekkes fortsatt
    // – står det på lista uten at verken handlingen eller navnet finnes i stegene, er det ekte ubrukt
    // (Codex-review PR #470: en ovn på en komfyr-oppskrift skal fortsatt varsles).
    const isStandardHandTool =
      canonical?.impliedByActions !== undefined &&
      canonical.kind === "tool" &&
      canonical.requireListed !== true;
    if (isStandardHandTool) continue;
    const mentioned =
      isEquipmentNameInText(equipmentName, stepsText) ||
      (canonical !== undefined &&
        (isEquipmentMentioned(canonical, stepsText) ||
          (canonical.impliedByActions?.test(stepsText) ?? false)));
    if (mentioned) continue;
    issues.push(
      ReviewIssue.parse({
        id: deriveReviewIssueId({ kind: "unused_equipment", candidateId, equipmentName }),
        kind: "unused_equipment",
        severity: "warning",
        subjectType: "equipment",
        candidateId,
        equipmentName,
        explanation:
          `Utstyret «${equipmentName}» er oppført, men ingen steg bruker det. ` +
          "Fjern det fra utstyrslista, eller koble det til steget der det brukes.",
        detectedAt,
      }),
    );
  }

  // Retning 2 (R8-kompletthet): brukt i et trinn, men mangler på lista.
  for (const entry of equipmentMentionedInText(stepsText)) {
    if (!entry.requireListed || listedCanonicalIds.has(entry.id)) continue;
    issues.push(
      ReviewIssue.parse({
        id: deriveReviewIssueId({
          kind: "missing_equipment",
          candidateId,
          equipmentName: entry.label,
        }),
        kind: "missing_equipment",
        severity: "blocker",
        subjectType: "equipment",
        candidateId,
        equipmentName: entry.label,
        explanation:
          `Fremgangsmåten bruker «${entry.label}», men det står ikke på utstyrslista. ` +
          "Utstyrslista skal være komplett: legg det til (rett steg/utstyr), eller kjør stegene på nytt.",
        detectedAt,
      }),
    );
  }
  return issues;
}

/**
 * Ingredienser som er oppført, men IKKE brukes i noe TILBEREDNINGSSTEG (ADR 0102/0104, søsteren til
 * `unused_equipment` – samme «oppført, men ikke brukt»-klasse). Bruker de autoritative `structuredSteps`
 * (ADR 0104): «finn fram»-stegene (`gather_ingredients`/`gather_equipment`) lister ALT og teller derfor
 * ikke som bruk – kun handlingssteg gjør det. `warning` (holder ikke publisering alene): de
 * agent-genererte `ingredientRefs` kan i sjeldne tilfeller mangle selv om ingrediensen nevnes i teksten,
 * så funnet løftes for admin (bruk ingrediensen i et steg, eller fjern linja) framfor å blokkere.
 * Pynt (`isGarnish`) hoppes over – det kan ligge utenfor selve tilberedningen. Ren funksjon; tom/ukjent
 * `structuredSteps` ⇒ ingen issues (vi har da ikke grunnlag for å bedømme bruk).
 */
export function detectUnusedIngredientReviewIssues(
  candidateId: string,
  ingredients: readonly RecipeIngredient[],
  structuredSteps: readonly RecipeStep[] | undefined,
  detectedAt: string,
): ReviewIssue[] {
  if (structuredSteps === undefined || structuredSteps.length === 0) return [];
  const usedPositions = new Set<number>();
  for (const step of structuredSteps) {
    // «Finn fram»-stegene lister alle ingrediensene; de teller ikke som faktisk bruk.
    if (step.kind === "gather_ingredients" || step.kind === "gather_equipment") continue;
    for (const ref of step.ingredientRefs) usedPositions.add(ref.recipeIngredientPosition);
  }
  const issues: ReviewIssue[] = [];
  ingredients.forEach((line, linePosition) => {
    if (line.isGarnish) return;
    if (usedPositions.has(linePosition)) return;
    issues.push(
      ReviewIssue.parse({
        id: deriveReviewIssueId({ kind: "unused_ingredient", candidateId, linePosition }),
        kind: "unused_ingredient",
        severity: "warning",
        subjectType: "recipe_line",
        candidateId,
        ingredientId: line.ingredientId,
        linePosition,
        explanation:
          `Ingrediensen på linje ${linePosition + 1} er oppført, men brukes ikke i noe ` +
          "tilberedningssteg. Bruk den i et steg, eller fjern linja.",
        detectedAt,
      }),
    );
  });
  return issues;
}

/** Serveringstips i en foldet setning: «server med brød og gjerne frisk frukt», «topp gjerne med for eksempel oliven». */
const SERVING_TIP =
  /(?<![a-z])(?:server|topp|pynt)(?:es)?(?![a-z]).*?(?<![a-z])(?:gjerne|for eksempel)(?![a-z])/;

/**
 * Der tipset slutter og en ny instruks begynner: «…, og topp salaten med oliven», «… og dryss over oliven». Et komma foran
 * «og» regnes alltid som ny instruks, så tvil gir en sak og ikke en oversett ingrediens.
 */
const NEXT_INSTRUCTION =
  /[;,] (?:og|sa) | og (?=(?:bland|bruk|dryss|dryp|drypp|fordel|gi|ha|hakk|hell|kok|legg|pynt|riv|ror|server|skjaer|smak|spe|sett|stek|stro|ta|tilsett|topp|varm|vend)(?![a-z]))/;

/** Bruker teksten ingrediensen, utover å foreslå den som tilbehør? Et forslag krever ikke at den står på lista. */
function usesIngredient(foldedText: string, pattern: RegExp): boolean {
  return foldedText
    .replaceAll("f.eks.", "for eksempel")
    .split(/(?<=[.!?])\s+/)
    .some((sentence) => {
      const tip = SERVING_TIP.exec(sentence);
      if (!tip) return pattern.test(sentence);
      const tipStart = tip.index + tip[0].length;
      const rest = sentence.slice(tipStart);
      const next = rest.search(NEXT_INSTRUCTION);
      return (
        pattern.test(sentence.slice(0, tipStart)) ||
        (next !== -1 && usesIngredient(rest.slice(next + 1), pattern))
      );
    });
}

/**
 * Steg som fortsatt nevner en ingrediens som er tatt ut av oppskriften (oliven i tabbouleh). Leseren får da
 * en instruks om noe som ikke står på lista. `warning`: ordet kan bety noe annet i teksten («smør formen»),
 * så funnet kan avvises, men det holder publisering tilbake til noen har sett på det (ADR 0193). Navn som
 * også passer på en ingrediens som er igjen («paprika» og «rød paprika»), hoppes over, og det gjør også et rent
 * serveringstips. Ren funksjon.
 */
export function detectRemovedIngredientInStepsReviewIssues(
  candidateId: string,
  removed: readonly { ingredientId: string; name: string }[],
  remaining: readonly { name: string }[],
  stepTexts: readonly string[],
  detectedAt: string,
): ReviewIssue[] {
  const fold = (text: string) => foldDiacritics(text.toLowerCase());
  return removed.flatMap(({ ingredientId, name }) => {
    const stem = fold(name.split(",")[0]!)
      .replace(/[^a-z0-9 -]/g, "")
      .trim();
    if (stem.length === 0) return [];
    const pattern = norwegianStemPattern(stem);
    if (remaining.some((other) => pattern.test(fold(other.name)))) return [];
    const step = stepTexts.find((text) => usesIngredient(fold(text), pattern));
    if (step === undefined) return [];
    const kind = "removed_ingredient_in_steps" as const;
    return [
      ReviewIssue.parse({
        id: deriveReviewIssueId({ kind, candidateId, ingredientId }),
        kind,
        severity: "warning",
        subjectType: "recipe_candidate",
        candidateId,
        ingredientId,
        explanation:
          `«${name}» er tatt ut av oppskriften, men et steg nevner den fortsatt: «${step}» ` +
          "Rett steget, eller avvis hvis ordet betyr noe annet her.",
        detectedAt,
      }),
    ];
  });
}

/**
 * Eksplisitt parallellmarkør i en stegtekst: steget sier selv at det skjer MENS noe annet PÅGÅR
 * («rist brødet mens suppen koker», «hakk persillen mens du venter»). Krever at «mens»-leddet
 * inneholder en pågående handling (presens/passiv, ord på ≥4 bokstaver som ender på -er/-es) i
 * samme setning – «mens» alene er en vanlig subjunksjon som også brukes uten parallellitet
 * («server mens den er varm»), og skal ikke skjule ekte feilplasserte steg (Fase B-funn 1).
 */
const PARALLEL_STEP_MARKER = /(?<![\p{L}])mens\s[^.!?]{0,60}?\p{L}{2,}(?:er|es)(?![\p{L}])/iu;

/** Matlaging som ikke kan stå etter servering. En merknad eller hviletid kan. */
const COOKING_KINDS: ReadonlySet<StepKind> = new Set([
  "preheat",
  "prep",
  "measure",
  "combine",
  "cook",
  "bake",
]);
/** Det en varm ovn, grill eller panne brukes til. */
const HEATING_KINDS: ReadonlySet<StepKind> = new Set(["cook", "bake"]);

/**
 * Steg som står på et sted der de ikke kan gjøres (ADR 0102/0104): matlaging etter servering, og forvarming ingen
 * senere steg har bruk for. At noe klargjøres mens noe annet står på komfyren, er ikke en feil, men ofte den beste måten
 * å lage maten på. Rekkefølgen fra oppskriften beholdes i visningen.
 *
 * Unntatt etter servering: pynt som ikke skal stekes (alle linjene steget bruker, er `isGarnish`) og steg som selv sier at de gjøres samtidig
 * med noe («… mens suppen koker»).
 *
 * `warning`: heuristikken bygger på den agent-utledede `kind`-en, så funnet løftes for vurdering. Ren funksjon.
 */
export function detectPrepCookInconsistencyReviewIssues(
  candidateId: string,
  structuredSteps: readonly RecipeStep[] | undefined,
  detectedAt: string,
  ingredients: readonly RecipeIngredient[] = [],
): ReviewIssue[] {
  const ordered = instructionSteps(structuredSteps ?? []);
  const firstServing = ordered.findIndex(({ kind }) => kind === "serve");
  const isGarnish = ({ kind, ingredientRefs }: RecipeStep) =>
    !HEATING_KINDS.has(kind) &&
    ingredientRefs.length > 0 &&
    ingredientRefs.every((ref) => ingredients[ref.recipeIngredientPosition]?.isGarnish === true);
  return ordered.flatMap((step, index) => {
    const isAfterServing =
      firstServing !== -1 &&
      index > firstServing &&
      COOKING_KINDS.has(step.kind) &&
      !isGarnish(step) &&
      !PARALLEL_STEP_MARKER.test(step.text);
    const isUnusedPreheat =
      step.kind === "preheat" &&
      !ordered.slice(index + 1).some(({ kind }) => HEATING_KINDS.has(kind));
    if (!isAfterServing && !isUnusedPreheat) return [];
    return [
      ReviewIssue.parse({
        id: deriveReviewIssueId({
          kind: "prep_cook_inconsistency",
          candidateId,
          stepOrder: step.order,
        }),
        kind: "prep_cook_inconsistency",
        severity: "warning",
        subjectType: "recipe_step",
        candidateId,
        stepOrder: step.order,
        explanation: isAfterServing
          ? `Steget «${step.text}» er matlaging, men står etter serveringen. Flytt det dit det skal gjøres, eller bekreft at rekkefølgen er riktig.`
          : `Steget «${step.text}» varmer opp noe, men ingen senere steg steker eller koker. Flytt eller fjern det, eller bekreft at rekkefølgen er riktig.`,
        context: { stepText: step.text, stepKind: step.kind },
        detectedAt,
      }),
    ];
  });
}

/**
 * Koblingene er bare til systemet. At en bolle fylles to ganger, er gjenbruk, og at ingen steg henter fra den, betyr
 * bare at teksten ikke nevner det. Ingen av delene er en feil i oppskriften.
 */
const HARMLESS_CONTAINER_PROBLEMS: ReadonlySet<ContainerConsistencyProblemKind> = new Set([
  "duplicate_introduction",
  "unused_container",
]);

/** Brukerrettet forklaring per beholder-konsistensfeil (norsk bokmål). `name` = etikett eller id. */
function containerProblemExplanation(
  kind: ContainerConsistencyProblemKind,
  name: string,
  stepText: string,
): string {
  switch (kind) {
    case "unknown_container":
      return (
        `Steget «${stepText}» henter fra beholderen «${name}», men ingen forberedelse fyller den. ` +
        "Legg til et forberedelsessteg som fyller beholderen, eller rett stegteksten."
      );
    case "used_before_introduced":
      return (
        `Beholderen «${name}» hentes fra i «${stepText}» før noe forberedelsessteg har fylt den. ` +
        "Flytt forberedelsen som fyller beholderen tidligere, eller rett rekkefølgen."
      );
    case "duplicate_introduction":
      return (
        `Beholderen «${name}» fylles i flere forberedelsessteg (samme navn). Gi dem hvert sitt ` +
        "navn, eller slå forberedelsene sammen slik at beholderen er entydig."
      );
    case "unused_container":
      return (
        `Beholderen «${name}» fylles i «${stepText}», men hentes aldri fra i tilberedingen. ` +
        "Bruk den i et tilberedingssteg, eller fjern forberedelsen."
      );
  }
}

/**
 * Inkonsistente NAVNGITTE mellomlagringsbeholdere koblet til steg (ADR 0145, søster til
 * `unused_equipment`/`prep_cook_inconsistency`). Løfter de strukturelle funnene fra den rene
 * `checkStepContainerConsistency` (ukjent/for tidlig brukt/dobbelt innført/ubrukt beholder) til
 * `ReviewIssue`-er for admin-køen. `warning` (holder ikke publisering alene): koblingen er
 * agent-utledet og kan i sjeldne tilfeller bomme – funnet løftes for admin (rett stegteksten,
 * `edit_steps`) framfor å blokkere. Ren funksjon; tom/ukjent `structuredSteps` ⇒ ingen issues.
 */
export function detectContainerInconsistencyReviewIssues(
  candidateId: string,
  structuredSteps: readonly RecipeStep[] | undefined,
  detectedAt: string,
): ReviewIssue[] {
  if (structuredSteps === undefined || structuredSteps.length === 0) return [];
  const stepTextByOrder = new Map(structuredSteps.map((step) => [step.order, step.text]));
  const issues: ReviewIssue[] = [];
  // Deduper på (delfeil, steg, beholder): samme steg kan liste samme beholder-id flere ganger, som
  // ellers ville gitt to identiske issues. `problem.kind` går også inn i id-en (via `discriminator`),
  // slik at to ULIKE delfeil for samme beholder/steg (f.eks. duplicate_introduction + unused_container)
  // får hver sin id – ellers ville én resolusjon skjult begge.
  const seen = new Set<string>();
  for (const problem of checkStepContainerConsistency(structuredSteps)) {
    if (HARMLESS_CONTAINER_PROBLEMS.has(problem.kind)) continue;
    const dedupeKey = `${problem.kind}|${problem.stepOrder}|${problem.containerId}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    const name = problem.label ?? problem.containerId;
    const stepText = stepTextByOrder.get(problem.stepOrder) ?? `steg ${problem.stepOrder + 1}`;
    issues.push(
      ReviewIssue.parse({
        id: deriveReviewIssueId({
          kind: "container_inconsistency",
          candidateId,
          stepOrder: problem.stepOrder,
          containerId: problem.containerId,
          discriminator: problem.kind,
        }),
        kind: "container_inconsistency",
        severity: "warning" satisfies ReviewIssueSeverity,
        subjectType: "recipe_step",
        candidateId,
        stepOrder: problem.stepOrder,
        explanation: containerProblemExplanation(problem.kind, name, stepText),
        context: {
          problemKind: problem.kind,
          containerId: problem.containerId,
          ...(problem.label ? { containerLabel: problem.label } : {}),
          stepText,
        },
        detectedAt,
      }),
    );
  }
  return issues;
}

/** Én ingredienslinje med fakta deteksjonen av manglende dyrevelferdsdata trenger (gathered av kalleren). */
export interface WelfareCoverageLine {
  ingredientId: string;
  linePosition: number;
  /** Er ingrediensen animalsk (dyrevelferd RELEVANT)? Bestemmes av kalleren via kategorien. */
  welfareRelevant: boolean;
  /** Finnes det dyrevelferdsbevis for ingrediensen? */
  hasWelfareEvidence: boolean;
}

/**
 * Animalske ingredienslinjer som MANGLER dyrevelferdsdata (ADR 0075/0102). Datadrevet, men presisert til
 * å unngå falske positiver: KUN linjer kalleren har markert `welfareRelevant` (animalsk kategori, via
 * `isWelfareRelevant`) flagges – plante-/vann-/krydderlinjer hoppes derfor implisitt over. En
 * relevant linje uten velferdsbevis er en ekte datahull-kandidat (skaff velferdsdata, eller bekreft at det
 * ikke finnes en rubrikk for dyretypen ennå).
 *
 * `warning` (holder ikke publisering – manglende velferd senker bare confidence, ADR 0093/0094). Selve
 * kategori-/bevis-oppslagene gjøres i pipeline-laget (stores); denne funksjonen er ren og tar fakta inn.
 */
export function detectMissingWelfareReviewIssues(
  candidateId: string,
  lines: readonly WelfareCoverageLine[],
  detectedAt: string,
): ReviewIssue[] {
  const issues: ReviewIssue[] = [];
  for (const line of lines) {
    if (!line.welfareRelevant || line.hasWelfareEvidence) continue;
    issues.push(
      ReviewIssue.parse({
        id: deriveReviewIssueId({
          kind: "missing_welfare",
          candidateId,
          linePosition: line.linePosition,
        }),
        kind: "missing_welfare",
        severity: "warning",
        subjectType: "recipe_line",
        candidateId,
        ingredientId: line.ingredientId,
        linePosition: line.linePosition,
        explanation:
          `Ingrediensen på linje ${line.linePosition + 1} er animalsk, men mangler dyrevelferdsdata. ` +
          "Skaff velferdsbevis fra en godkjent kilde, eller bekreft at det ennå ikke finnes en rubrikk for denne dyretypen.",
        detectedAt,
      }),
    );
  }
  return issues;
}

// ── Datadrevne dekningshull: miljø og pris (ADR 0111, Fase 2) ──

/**
 * Én ingredienslinje med fakta deteksjonen av et datadekningshull (miljø/pris) trenger – gathered av
 * kalleren i pipeline-laget der stores finnes. `relevant` lar kalleren gate bort linjer der dimensjonen
 * ikke skal vurderes: eksempeldata, ukjent ingrediens, eller en datakilde som ikke er aktiv for retten
 * («source-active»-gaten, som hindrer at køen oversvømmes når en kilde mangler helt). En relevant linje
 * uten brukbart bevis er et ekte datahull.
 */
export interface DataCoverageLine {
  ingredientId: string;
  linePosition: number;
  /** Skal dimensjonen vurderes for denne linjen? Kalleren bestemmer (se skjemakommentaren). */
  relevant: boolean;
  /** Finnes det brukbart bevis for dimensjonen? */
  hasEvidence: boolean;
}

/** Felles per-linje-deteksjon for et datadekningshull (`warning`). Ren funksjon. */
function detectMissingDataReviewIssues(
  candidateId: string,
  lines: readonly DataCoverageLine[],
  detectedAt: string,
  kind: "missing_environment" | "missing_price" | "missing_nutrition",
  explanationFor: (linePosition: number) => string,
): ReviewIssue[] {
  const issues: ReviewIssue[] = [];
  for (const line of lines) {
    if (!line.relevant || line.hasEvidence) continue;
    issues.push(
      buildLineIssue({
        candidateId,
        ingredientId: line.ingredientId,
        linePosition: line.linePosition,
        kind,
        severity: "warning",
        explanation: explanationFor(line.linePosition),
        detectedAt,
      }),
    );
  }
  return issues;
}

/**
 * Ingredienslinjer som MANGLER miljødata (ADR 0069/0111). `warning` (manglende miljø blokkerer ikke
 * publisering – det senker confidence/vises som «Ikke vurdert», ADR 0093/0094). Kalleren gater på
 * reell ingrediens + at miljøkilden faktisk er aktiv for retten. Ren funksjon; tar fakta inn.
 */
export function detectMissingEnvironmentReviewIssues(
  candidateId: string,
  lines: readonly DataCoverageLine[],
  detectedAt: string,
): ReviewIssue[] {
  return detectMissingDataReviewIssues(
    candidateId,
    lines,
    detectedAt,
    "missing_environment",
    (linePosition) =>
      `Ingrediensen på linje ${linePosition + 1} mangler miljødata (klima/areal/vann). ` +
      "Skaff miljøbevis fra en godkjent kilde, eller bekreft at det ennå ikke finnes en rubrikk for ingrediensen.",
  );
}

/**
 * Ingredienslinjer som MANGLER prisdata (ADR 0111). `warning` (pris er ikke en publiseringsblokker).
 * Kalleren gater på reell ingrediens + at en priskilde faktisk er aktiv for retten. Ren funksjon.
 */
export function detectMissingPriceReviewIssues(
  candidateId: string,
  lines: readonly DataCoverageLine[],
  detectedAt: string,
): ReviewIssue[] {
  return detectMissingDataReviewIssues(
    candidateId,
    lines,
    detectedAt,
    "missing_price",
    (linePosition) =>
      `Ingrediensen på linje ${linePosition + 1} mangler prisdata. ` +
      "Skaff prisbevis fra en godkjent kilde (NOK per 100 g / per kg), eller bekreft at pris ikke er tilgjengelig ennå.",
  );
}

/**
 * Ingredienslinjer som MANGLER næringsdata (ADR 0111/0115). `warning` (manglende næring senker
 * confidence/vises som «Ikke vurdert», blokkerer ikke). Kalleren gater på reell ingrediens + at en
 * næringskilde faktisk er aktiv for retten. Ren funksjon; tar fakta inn. Løses via `enter_data`
 * (kildebelagt) eller `borrow_data` (lån fra en lignende ingrediens).
 */
export function detectMissingNutritionReviewIssues(
  candidateId: string,
  lines: readonly DataCoverageLine[],
  detectedAt: string,
): ReviewIssue[] {
  return detectMissingDataReviewIssues(
    candidateId,
    lines,
    detectedAt,
    "missing_nutrition",
    (linePosition) =>
      `Ingrediensen på linje ${linePosition + 1} mangler næringsdata. ` +
      "Legg inn kildebelagt næring, eller lån fra en lignende ingrediens (lavere confidence).",
  );
}

// ── Sammensatt rett som ingrediens (ADR 0111, Fase 2) ──

/**
 * Én ingredienslinje + om dens kanoniske navn matcher tittelen på en KJENT oppskrift (slått opp av
 * kalleren mot korpuset). `matchedRecipeTitle` settes kun ved EKSAKT tittelnøkkel-match
 * (`normalizeTitleKey`) – da er «ingrediensen» i virkeligheten en egen oppskrift.
 */
export interface CompositeIngredientLine {
  ingredientId: string;
  linePosition: number;
  /** Ingrediensens kanoniske navn (til forklaringen). */
  ingredientName: string;
  /** Tittelen på den kjente oppskriften linjens navn matcher (eksakt tittelnøkkel), hvis noen. */
  matchedRecipeTitle?: string;
  /** Id-en til den matchede oppskriften – forhåndsfyller `link_subrecipe` (ADR 0121), hvis noen. */
  matchedRecipeId?: string;
}

/**
 * «Ingredienser» som egentlig er en sammensatt rett/underoppskrift (ADR 0102/0111). DETERMINISTISK:
 * kalleren har slått opp om ingrediensens kanoniske navn matcher tittelen (eksakt `normalizeTitleKey`)
 * på en kjent oppskrift i korpuset. Treffer det, bør «ingrediensen» heller flettes inn som
 * underoppskrift – slik at skår beregnes fra de underliggende ingrediensene (CLAUDE.md-prinsipp 8:
 * aggreger fra underliggende data, ikke en sammensatt svart boks). `warning`: matchen er presis
 * (eksakt tittel), men kan i sjeldne tilfeller treffe en ekte enkeltingrediens som deler navn med en
 * rett – funnet løftes derfor for admin framfor å blokkere. Ren funksjon; tar fakta inn.
 */
export function detectCompositeIngredientReviewIssues(
  candidateId: string,
  lines: readonly CompositeIngredientLine[],
  detectedAt: string,
): ReviewIssue[] {
  const issues: ReviewIssue[] = [];
  for (const line of lines) {
    if (line.matchedRecipeTitle === undefined) continue;
    issues.push(
      buildLineIssue({
        candidateId,
        ingredientId: line.ingredientId,
        linePosition: line.linePosition,
        kind: "composite_ingredient",
        severity: "warning",
        explanation:
          `Ingrediensen «${line.ingredientName}» finnes som en egen oppskrift («${line.matchedRecipeTitle}»). ` +
          "Vurder å flette den inn som underoppskrift i stedet for å behandle den som én ingrediens, " +
          "slik at skår beregnes fra de underliggende ingrediensene.",
        detectedAt,
        context: {
          ingredientName: line.ingredientName,
          matchedRecipeTitle: line.matchedRecipeTitle,
          // Forhåndsfyller `link_subrecipe`-feltet (ADR 0121) når den matchede oppskriftens id er kjent.
          ...(line.matchedRecipeId !== undefined ? { matchedRecipeId: line.matchedRecipeId } : {}),
        },
      }),
    );
  }
  return issues;
}

// ── Usikker ingrediens-match (ADR 0118, Fase 3) ──

/**
 * Confidence-terskel for å flagge en `match_existing`-kanonisering som USIKKER. Kanoniseringen avviser
 * allerede match under {@link MIN_MERGE_CONFIDENCE} (0,7 – tvinges til `needs_review`), så et matchet
 * treff er alltid ≥ 0,7. Båndet [0,7, terskel) er «matchet, men skjelven»: flagges for admin. Treff ≥
 * terskelen regnes som trygge og slipper gjennom. Konservativ default (kan justeres) for å holde køen lav.
 */
export const UNCERTAIN_MATCH_CONFIDENCE_THRESHOLD = 0.8;

/**
 * Fakta om hvordan én oppskriftslinje ble kanonisert (matchet mot en eksisterende kanonisk ingrediens).
 * Kalleren (pipelinen) joiner kanoniseringsavgjørelsene mot oppskriftslinjene og fyller dette.
 */
export interface UncertainIngredientMatchLine {
  /** Linjens (matchede) kanoniske ingrediens-id. */
  ingredientId: string;
  linePosition: number;
  /** Lesbart navn på den matchede kanoniske ingrediensen (til forklaringen). */
  matchedIngredientName: string;
  /** Kanoniseringens merge-confidence for denne matchen, i [0, 1]. */
  mergeConfidence: number;
  /** Kanoniseringens begrunnelse for matchen (vises i review-konteksten). */
  mergeReason: string;
  /** Eventuelle forbehold kanoniseringen reiste (vises i review-konteksten). */
  reviewFlags?: readonly string[];
  /** Kildelinjene bak linjen, så et valg kan bindes til dem (`resolutionAppliesToIssue`). */
  sourceLines?: readonly string[];
}

/**
 * Kanoniseringens treff for hver oppskriftslinje som ikke er bekreftet, nøklet på linjens posisjon nå.
 *
 * Artefaktet er nøklet på posisjonen ved kanoniseringen. Har oppskriften like mange linjer, gjelder
 * posisjonen, men bare når ingrediensen er den samme (den kan være byttet siden). Er en linje fjernet, har
 * posisjonene flyttet seg: da brukes det MINST sikre treffet på linjens ingrediens, så en usikker
 * kobling aldri slipper unna. En bekreftet kobling (`confirmedIngredientId`, #713) er avgjort. Ren funksjon.
 */
export function unconfirmedLineMatches(
  lines: readonly Pick<RecipeIngredient, "ingredientId" | "confirmedIngredientId">[],
  lineMatches: readonly CanonicalizationLineMatch[],
): Map<number, CanonicalizationLineMatch> {
  const samePositions = lines.length === lineMatches.length;
  const result = new Map<number, CanonicalizationLineMatch>();
  lines.forEach((line, position) => {
    if (line.confirmedIngredientId === line.ingredientId) return;
    const [match] = lineMatches
      .filter(
        (item) =>
          item.decision === "match_existing" &&
          item.ingredientId === line.ingredientId &&
          (!samePositions || item.linePosition === position),
      )
      .sort((a, b) => a.mergeConfidence - b.mergeConfidence);
    if (match) result.set(position, match);
  });
  return result;
}

/**
 * Usikre ingrediens-matcher (ADR 0102/0118). DETERMINISTISK: kalleren har joinet kanoniseringens
 * `match_existing`-resultater mot oppskriftslinjene PER POSISJON (ikke per kanonisk id – to linjer kan
 * dele kanonisk ingrediens med ulik confidence) og oppgir merge-confidence per linje. Treff under
 * {@link UNCERTAIN_MATCH_CONFIDENCE_THRESHOLD} flagges så
 * admin kan VELGE riktig kanonisk ingrediens (`choose_match`, ADR 0117) før publisering – en feilmatch
 * skårer hele linjen mot feil ingrediens. `blocker`: holder kandidaten til `needs_review` slik at
 * `choose_match` (som krever re-skåring) faktisk er tilgjengelig. Ren funksjon; tar fakta inn.
 */
export function detectUncertainIngredientMatchReviewIssues(
  candidateId: string,
  lines: readonly UncertainIngredientMatchLine[],
  detectedAt: string,
  threshold: number = UNCERTAIN_MATCH_CONFIDENCE_THRESHOLD,
): ReviewIssue[] {
  const issues: ReviewIssue[] = [];
  for (const line of lines) {
    if (line.mergeConfidence >= threshold) continue;
    const confidencePct = Math.round(line.mergeConfidence * 100);
    issues.push(
      buildLineIssue({
        candidateId,
        ingredientId: line.ingredientId,
        linePosition: line.linePosition,
        kind: "uncertain_ingredient_match",
        severity: "blocker",
        explanation:
          `Linjen ble matchet til «${line.matchedIngredientName}» med lav sikkerhet (${confidencePct} %). ` +
          `${line.mergeReason} Velg ingrediensen linjen skal ha. Er koblingen riktig, velg den samme for å bekrefte den.`,
        detectedAt,
        context: {
          matchedIngredientId: line.ingredientId,
          matchedIngredientName: line.matchedIngredientName,
          mergeConfidence: line.mergeConfidence,
          mergeReason: line.mergeReason,
          ...(line.sourceLines !== undefined ? { sourceLines: [...line.sourceLines] } : {}),
          ...(line.reviewFlags !== undefined && line.reviewFlags.length > 0
            ? { reviewFlags: [...line.reviewFlags] }
            : {}),
        },
      }),
    );
  }
  return issues;
}

/**
 * Skeptikerens funn om at en bestemt linje er koblet til feil ingrediens (#787), som samme problem en usikker
 * kobling gir. En linje en uavhengig kontroll har bekreftet, meldes ikke igjen, og heller ikke en linje
 * pipelinen selv var usikker på. Ren funksjon.
 */
export function detectSuspectedMismatchReviewIssues(
  candidateId: string,
  findings: readonly SkepticFinding[],
  ingredients: readonly RecipeIngredient[],
  alreadyUncertain: ReadonlySet<number>,
  detectedAt: string,
): ReviewIssue[] {
  const byPosition = new Map<number, string>();
  for (const { category, linePosition, detail } of findings) {
    const line = linePosition === undefined ? undefined : ingredients[linePosition];
    if (category !== "merge_identitet" || linePosition === undefined || line === undefined)
      continue;
    if (alreadyUncertain.has(linePosition) || byPosition.has(linePosition)) continue;
    if (line.confirmedIngredientId === line.ingredientId) continue;
    byPosition.set(linePosition, detail);
  }
  return [...byPosition].map(([linePosition, detail]) => {
    const { ingredientId, sourceLines } = ingredients[linePosition]!;
    return buildLineIssue({
      candidateId,
      ingredientId,
      linePosition,
      kind: "uncertain_ingredient_match",
      explanation:
        `Kvalitetskontrollen mener linjen kan være koblet til feil ingrediens: ${detail} ` +
        "Velg ingrediensen linjen skal ha. Er koblingen riktig, velg den samme for å bekrefte den.",
      detectedAt,
      context: { matchedIngredientId: ingredientId, ...(sourceLines ? { sourceLines } : {}) },
    });
  });
}

const FAT = String.raw`(?:\p{L}*olje|smør|margarin|smult|ghee)(?:en|et|n|t)?`;
/** «smør» er også et verb: «smør en form», «smør stekebrettet». */
const FAT_USED = String.raw`(?!smør\s+(?:en|et|den|det|dem|\p{L}*(?:form|brett|panne|jern)))${FAT}`;
const FAT_WORD = new RegExp(String.raw`(?<!\p{L})${FAT}(?!\p{L})`, "iu");
/** Steking i panne eller gryte. Steking i ovn og ord som «stekebrett» og «brunt sukker» er ikke med. */
const FRYING = String.raw`(?<!\p{L})(?:stek|fres|brun|surr)(?:e|er|es|t|te)?(?!\p{L})(?<!brunt)(?![^.,;]*ovn)`;
const FRYING_WORD = new RegExp(FRYING, "iu");
/** «stek løken i litt olje». Fett til å smøre eller pensle med teller ikke. */
const FRY_IN_FAT = new RegExp(
  String.raw`${FRYING}(?:(?!smur|smør\s|pensl)[^.,;])*?(?<!\p{L})(?:i|med)\s+(?:[^\s.,;]+\s+){0,4}?${FAT_USED}(?!\p{L})`,
  "iu",
);
/** «varm litt olje», «smelt smøret», «ha oljen i pannen»: fettet er på vei i pannen. */
const HEAT_FAT = new RegExp(
  String.raw`(?<!\p{L})(?:varm|smelt|ha|hell|tilsett)(?:e|es|er)?\s+(?:(?!\p{L}*ovn|smur|pensl)[^\s.,;]+\s+){0,6}?${FAT_USED}(?!\p{L})`,
  "iu",
);
const PAN = /(?:panne|gryte|kjele)[nr]?(?!\p{L})/iu;

/** Steker steget i fett, eller varmer det opp fett til steking? Ren funksjon. */
function friesInFat(text: string): boolean {
  const sentences = text.split(/(?<=[.!?])\s+/u);
  return sentences.some(
    (sentence, index) =>
      FRY_IN_FAT.test(sentence) ||
      (HEAT_FAT.test(sentence) &&
        (PAN.test(sentence) || FRYING_WORD.test(sentences.slice(index).join(" ")))),
  );
}

/** «stek kokebananen», «fres løken», «brun den på alle sider». «stekt», «steker» og «er brun på toppen» ber ikke om det. */
const FRY_NOW =
  /(?<!\p{L})(?<!(?:^|[^\p{L}])(?:er|blir|en)\s+(?:lett\s+)?)(?:stek|fres|brun|surr)(?!\p{L})(?![^.,;]*ovn)/iu;
const FRYING_PAN = /(?<!(?:lang|ovns?))(?:panne|gryte|kjele|wok)[nr]?(?!\p{L})/iu;
/** Steget sier at det ikke trengs fett, eller at det alt er fett der: «tørr panne», «slippbelegg», «i sitt eget fett». */
const NO_FAT_NEEDED =
  /slippbel|non-?stick|(?<!\p{L})tørr(?:stek|e?\s+\p{L}*(?:panne|gryte))|fett/iu;

/**
 * Stegene som steker mat i panne uten at fett er nevnt noe sted (#1143): steget nevner det ikke, og verken maten
 * eller pannen har vært i et steg med fett før. Ren funksjon.
 */
function stepsFryingWithoutFat(steps: readonly RecipeStep[], isFat: (position: number) => boolean) {
  const greased = new Set<string | number>();
  return steps.filter((step) => {
    const pans = step.equipment.filter((item) => FRYING_PAN.test(item));
    const food = step.ingredientRefs.map((ref) => ref.recipeIngredientPosition);
    const touched = [...pans.map((pan) => pan.toLowerCase()), ...food];
    if (food.some(isFat) || FAT_WORD.test(step.text)) {
      touched.forEach((item) => greased.add(item));
      return false;
    }
    return (
      FRY_NOW.test(step.text) &&
      food.length > 0 &&
      pans.length > 0 &&
      ![step.text, ...pans].some((text) => NO_FAT_NEEDED.test(text)) &&
      !touched.some((item) => greased.has(item))
    );
  });
}

/**
 * Oppskrifter der et steg steker i fett steget ikke har på ingredienslisten («stek brødet i litt olivenolje»,
 * #769), eller steker uten at fett er nevnt (#1143). Da teller fettet verken i skårene eller i innkjøpene, og
 * kokken får ikke vite at det trengs. `warning`: steget kan mene fett som alt er i pannen, og noe mat stekes i
 * sitt eget fett. Én sak per oppskrift, med stegene i `context`: stegene skrives på nytt ved hver kjøring, og en
 * avvisning må overleve ny ordlyd og nytt stegnummer. Ren funksjon; `names` er ingrediensnavnet per linje.
 */
export function detectMissingFryingFatReviewIssues(
  candidateId: string,
  names: readonly string[],
  structuredSteps: readonly RecipeStep[] | undefined,
  detectedAt: string,
): ReviewIssue[] {
  const isFat = (position: number) => FAT_WORD.test(names[position] ?? "");
  const cooking = (structuredSteps ?? []).filter(
    ({ kind }) => kind !== "gather_ingredients" && kind !== "gather_equipment",
  );
  const unlisted = cooking.filter(
    (step) =>
      friesInFat(step.text) &&
      !step.ingredientRefs.some((ref) => isFat(ref.recipeIngredientPosition)),
  );
  const unmentioned = new Set(stepsFryingWithoutFat(cooking, isFat));
  const steps = cooking.filter((step) => unlisted.includes(step) || unmentioned.has(step));
  if (steps.length === 0) return [];
  const kind = "missing_ingredient" as const;
  return [
    ReviewIssue.parse({
      id: deriveReviewIssueId({ kind, candidateId, discriminator: "stekefett" }),
      kind,
      severity: "warning",
      subjectType: "recipe_candidate",
      candidateId,
      explanation:
        unlisted.length > 0
          ? "Oppskriften steker i fett som ikke står på ingredienslisten. Legg til linjen fra kilden, " +
            "eller avvis hvis fettet alt er med."
          : "Oppskriften steker mat i panne uten å nevne fett. Legg til fettet hvis maten trenger det, " +
            "eller avvis hvis den stekes uten fett, i sitt eget fett eller i fett som alt er i pannen.",
      context: { steps: steps.map(({ text }) => text) },
      detectedAt,
    }),
  ];
}

// ── Manglende kcal-skalering på oppskriftsnivå (ADR 0111, Fase 2) ──

/**
 * Fakta deteksjonen av manglende kcal-skalering trenger – beregnet av kalleren fra rettens masse- og
 * energidekning (det faktabaserte næringssteget, `estimateRecipeNutrientsPerServing`).
 */
export interface KcalScalingFacts {
  /** Finnes det kcal-bevis på minst én masse-løst linje (energidata FINNES)? */
  hasAnyKcalEvidence: boolean;
  /** Er energien god nok til å skaleres? Samme dekningsregel som på oppskriftssiden. */
  scalable: boolean;
  /** Antall masse-løste linjer med kcal-bevis (til forklaringen). */
  contributingLines: number;
  /** Antall masse-løste linjer totalt (til forklaringen). */
  resolvedLines: number;
  /** Antall linjer uten løst masse, uten «etter smak» og liknende (til forklaringen). */
  unresolvedMassLines: number;
}

/**
 * Manglende kcal-skalering på OPPSKRIFTSNIVÅ (ADR 0102/0111): energidata FINNES (minst én linje har
 * kcal-bevis), men retten kan likevel ikke skaleres pålitelig på energi fordi noen linjer mangler masse
 * eller kcal-bevis. `warning` (blokkerer ikke publisering – energien vises bare som tydelig merket
 * delsum/utelatt). Fyrer KUN når energidata finnes men dekningen er ufullstendig (matcher issue-typens
 * semantikk «energidata finnes, men kcal-skalering er utilgjengelig»). Ren funksjon; tar fakta inn.
 */
export function detectMissingKcalScalingReviewIssues(
  candidateId: string,
  facts: KcalScalingFacts,
  detectedAt: string,
): ReviewIssue[] {
  if (!facts.hasAnyKcalEvidence) return [];
  if (facts.scalable) return [];
  const reasons: string[] = [];
  if (facts.unresolvedMassLines > 0) {
    reasons.push(`${facts.unresolvedMassLines} linjer mangler masse`);
  }
  if (facts.contributingLines < facts.resolvedLines) {
    reasons.push(
      `bare ${facts.contributingLines} av ${facts.resolvedLines} masse-løste linjer har kcal-bevis`,
    );
  }
  return [
    ReviewIssue.parse({
      id: deriveReviewIssueId({ kind: "missing_kcal_scaling", candidateId }),
      kind: "missing_kcal_scaling",
      severity: "warning",
      subjectType: "recipe_candidate",
      candidateId,
      explanation:
        `Energidata finnes, men kcal per porsjon kan ikke skaleres pålitelig: ${reasons.join("; ")}. ` +
        "Fyll inn manglende masse/energibevis, eller vis energien som et tydelig merket delsum-estimat.",
      context: {
        contributingLines: facts.contributingLines,
        resolvedLines: facts.resolvedLines,
        unresolvedMassLines: facts.unresolvedMassLines,
      },
      detectedAt,
    }),
  ];
}
