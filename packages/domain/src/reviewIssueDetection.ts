import { foldDiacritics } from "./common";
import type { RecipeIngredient } from "./recipe";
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
