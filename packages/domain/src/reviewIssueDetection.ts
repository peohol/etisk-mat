import { foldDiacritics } from "./common";
import type { RecipeIngredient } from "./recipe";
import { stepKindPhaseRank, stepKindPhaseTitle, type RecipeStep } from "./recipeStep";
import { ReviewIssue, deriveReviewIssueId, type ReviewIssueKind } from "./reviewIssue";

/**
 * Deterministisk deteksjon av FORMBASERTE review-problemer på en oppskrifts ingredienslinjer (ADR 0102,
 * Fase 2). Ren funksjon – ingen I/O, ingen ingrediens-/evidens-oppslag (de data-avhengige sjekkene –
 * manglende miljø/velferd/pris, ubrukt beholder, sammensatt ingrediens – kjøres i pipeline-laget der
 * stores finnes). Genererer `ReviewIssue`-er med deterministiske id-er, slik at en `ReviewResolution`
 * forblir koblet ved re-kjøring.
 */

/**
 * Mengde-/volum-/vekt-tokens som IKKE hører hjemme i et fritekstnotat – mengde skal ligge i de
 * strukturerte feltene (`displayQuantity`/`displayUnit`/`canonicalQuantity`). Matches mot diakritikk-
 * foldet, små-bokstavert tekst, så `håndfull`→`handfull`, `dæsj`→`daesj`. Lovlige notater
 * («uten frø», «finhakket», «revet», «romtemperert», «avrent») inneholder ingen av disse.
 */
const QUANTITY_IN_NOTE_TOKENS =
  /\b(g|kg|hg|mg|ml|cl|dl|liter|ts|ss|teskje(?:er)?|spiseskje(?:er)?|kopp(?:er)?|cup|cups|gram|litt|rikelig|raust|slump|skvett|daesj|dryss|handfull|klype|neve|never|ca|cirka|omtrent)\b/;

/** Inneholder notatet mengde/volum/vekt (ulovlig – skal ligge i strukturerte felt)? Ren funksjon. */
export function noteContainsQuantity(note: string): boolean {
  return QUANTITY_IN_NOTE_TOKENS.test(foldDiacritics(note.toLowerCase()));
}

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
  unused_ingredient: "Ubrukt ingrediens",
  prep_cook_inconsistency: "Feil i forberedelser/tilbereding",
  missing_kcal_scaling: "Manglende kcal-skalering",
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
  context?: Record<string, unknown>;
}): ReviewIssue {
  return ReviewIssue.parse({
    id: deriveReviewIssueId({
      kind: params.kind,
      candidateId: params.candidateId,
      linePosition: params.linePosition,
    }),
    kind: params.kind,
    severity: "blocker",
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
 * Formbaserte review-issues for ingredienslinjene:
 *  - `optional_ingredient`: `optional: true` (ikke tillatt i publiserte oppskrifter).
 *  - `ill_defined_quantity`: `unspecifiedQuantity: true` (mengden må defineres tydelig).
 *  - `quantity_in_note`: notatet bærer mengde/volum/vekt (skal være strukturert).
 * Alle er `blocker`. `detectedAt` injiseres (ren funksjon, ingen klokke).
 */
export function detectRecipeShapeReviewIssues(
  candidateId: string,
  ingredients: readonly RecipeIngredient[],
  detectedAt: string,
): ReviewIssue[] {
  const issues: ReviewIssue[] = [];
  ingredients.forEach((line, linePosition) => {
    if (line.optional) {
      issues.push(
        buildLineIssue({
          candidateId,
          ingredientId: line.ingredientId,
          linePosition,
          kind: "optional_ingredient",
          explanation:
            "Valgfrie ingredienser er ikke tillatt i publiserte oppskrifter. Sett en tydelig mengde, eller fjern linjen.",
          detectedAt,
        }),
      );
    }
    if (line.unspecifiedQuantity) {
      issues.push(
        buildLineIssue({
          candidateId,
          ingredientId: line.ingredientId,
          linePosition,
          kind: "ill_defined_quantity",
          explanation: "Mengden er uspesifisert og må defineres tydelig før publisering.",
          detectedAt,
        }),
      );
    }
    if (line.note !== undefined && noteContainsQuantity(line.note)) {
      issues.push(
        buildLineIssue({
          candidateId,
          ingredientId: line.ingredientId,
          linePosition,
          kind: "quantity_in_note",
          explanation:
            "Notatet inneholder mengde/volum/vekt. Flytt mengden til de strukturerte mengdefeltene.",
          detectedAt,
          context: { note: line.note },
        }),
      );
    }
  });
  return issues;
}

/** Heuristikk: nevnes utstyret i fremgangsmåten? Matcher hele navnet eller hovednavnet (siste ord). */
function equipmentMentioned(equipmentName: string, foldedStepsText: string): boolean {
  const folded = foldDiacritics(equipmentName.toLowerCase()).trim();
  if (folded.length === 0) return true; // tomt navn – ikke flagg
  if (foldedStepsText.includes(folded)) return true;
  const words = folded.split(/[^a-z0-9]+/).filter((word) => word.length >= 3);
  const headNoun = words[words.length - 1];
  // Substring (ikke ordgrense): «bolle» skal matche «bollen», «kjele» skal matche «kjelen».
  return headNoun !== undefined && foldedStepsText.includes(headNoun);
}

/**
 * Utstyr/beholdere som er oppført men IKKE nevnes i fremgangsmåten (ADR 0102, problem 2). `warning` –
 * holder ikke publisering alene, men løftes for admin (fjern fra lista eller beskriv bruken i et steg).
 * Ren funksjon; heuristikken er bevisst lempelig (matcher hovednavnet) for å unngå falske «ubrukt».
 */
export function detectEquipmentReviewIssues(
  candidateId: string,
  equipment: readonly string[],
  steps: readonly string[],
  detectedAt: string,
): ReviewIssue[] {
  const foldedStepsText = foldDiacritics(steps.join(" \n ").toLowerCase());
  const issues: ReviewIssue[] = [];
  for (const equipmentName of equipment) {
    if (equipmentMentioned(equipmentName, foldedStepsText)) continue;
    issues.push(
      ReviewIssue.parse({
        id: deriveReviewIssueId({ kind: "unused_equipment", candidateId, equipmentName }),
        kind: "unused_equipment",
        severity: "warning",
        subjectType: "equipment",
        candidateId,
        equipmentName,
        explanation:
          `Utstyret «${equipmentName}» er oppført, men nevnes ikke i fremgangsmåten. ` +
          "Fjern det fra utstyrslista, eller beskriv bruken i et steg.",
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

/**
 * Steg som står FEIL i fase-rekkefølgen (ADR 0102/0104): et forberedelsessteg (kutting/oppmåling) som
 * dukker opp ETTER at tilberedingen allerede har begynt, eller et tilberedingssteg etter servering.
 * Den faseinndelte visningen (RecipeDetail, `STEP_PHASES`) grupperer steg etter `kind`, så et slikt
 * feilplassert steg ville bli RYKKET ut av sin egen sekvens i visningen (mise en place hører hjemme
 * FØR tilberedingen). Vi sammenligner derfor hvert stegs fase-rang mot den HØYESTE fasen vi har passert
 * i `order`-sekvensen: en lavere rang enn det betyr at steget står for sent.
 *
 * `warning` (holder ikke publisering alene): heuristikken bygger på den agent-utledede `kind`-en, som i
 * sjeldne tilfeller kan bomme – funnet løftes for admin (flytt steget, eller bekreft rekkefølgen) framfor
 * å blokkere. «Finn fram»-stegene har ingen fase og hoppes over. Ren funksjon; tom/ukjent
 * `structuredSteps` ⇒ ingen issues.
 */
export function detectPrepCookInconsistencyReviewIssues(
  candidateId: string,
  structuredSteps: readonly RecipeStep[] | undefined,
  detectedAt: string,
): ReviewIssue[] {
  if (structuredSteps === undefined || structuredSteps.length === 0) return [];
  const ordered = [...structuredSteps].sort((a, b) => a.order - b.order);
  const issues: ReviewIssue[] = [];
  let maxRankSoFar = -1;
  let maxPhaseTitle: string | undefined;
  for (const step of ordered) {
    const rank = stepKindPhaseRank(step.kind);
    if (rank === undefined) continue; // «finn fram»-steg – ingen fase.
    if (rank < maxRankSoFar) {
      const stepPhase = stepKindPhaseTitle(step.kind);
      issues.push(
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
          explanation:
            `Steget «${step.text}» hører til «${stepPhase}», men står etter at «${maxPhaseTitle}» ` +
            "allerede har begynt. Flytt forberedelsen før tilberedingen, eller bekreft at rekkefølgen er riktig.",
          context: { stepText: step.text, stepKind: step.kind, stepPhase, afterPhase: maxPhaseTitle },
          detectedAt,
        }),
      );
      continue; // Behold den passerte (senere) fasen som referanse for resten av sekvensen.
    }
    maxRankSoFar = rank;
    maxPhaseTitle = stepKindPhaseTitle(step.kind);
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
 * `isWelfareApplicableCategory`) flagges – plante-/vann-/krydderlinjer hoppes derfor implisitt over. En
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
