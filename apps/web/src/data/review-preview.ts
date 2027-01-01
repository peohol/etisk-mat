import {
  COATING_ROLE_LABELS_NB,
  COOKING_WATER_LABELS_NB,
  planReviewResolutions,
  quantityText,
  SCORE_DIMENSION_LABELS_NB,
  type EvidenceItem,
  type Recipe,
  type RecipeIngredient,
  type ReviewIssue,
  type ReviewResolution,
  type ReviewResolutionAction,
  type Score,
  type ScoreDimension,
} from "@etisk-mat/domain";
import type { RecipeServingsBasis } from "@etisk-mat/agent-api";
import { pipelineRecipeView, ingredientNameById, type RecipeViewer } from "@/lib/recipe-data";

/**
 * Deterministisk forhåndsvisning av hva ÉN review-resolusjon gjør med oppskriften og skårene FØR den
 * lagres (ADR 0149). Bruker den delte, rene `planReviewResolutions` (samme transformasjon som worker-
 * apply) til å regne den korrigerte oppskriften, og de samme skårene som visningen (`loadRecipeViewer`) –
 * aldri LLM-tall (prinsipp 9). Persisterer INGENTING.
 */

/** Én endret/fjernet/lagt-til ingredienslinje i før/etter-diffen. */
export interface IngredientLineChange {
  kind: "changed" | "removed" | "added";
  /** Menneskelesbar linje før endringen (tom for «added»). */
  before?: string;
  /** Menneskelesbar linje etter endringen (tom for «removed»). */
  after?: string;
}

/** Én skår-endring per dimensjon. `null` = dimensjonen var/blir ikke vurdert. */
export interface ScoreChange {
  dimension: ScoreDimension;
  label: string;
  before: number | null;
  after: number | null;
}

/** Nytt antall porsjoner, med det en porsjon da veier og gir av energi. */
export interface ServingsChange {
  before: number;
  after: number;
  gramsPerServing: number | null;
  kcalPerServing: number | null;
}

export interface ResolutionPreview {
  action: ReviewResolutionAction;
  /** Ville resolusjonen faktisk tatt (planleggerens utfall)? Usann ⇒ `reason` forklarer hvorfor ikke. */
  applied: boolean;
  /** Grunn til at resolusjonen hoppes over (kun når `applied` er usann). */
  reason?: string;
  /** Ikke-blokkerende advarsel fra planleggeren (f.eks. ADR 0101-kryssjekk slo ikke til). */
  warning?: string;
  /** Ber resolusjonen om at kandidaten kjøres gjennom pipelinen på nytt (re-skåring)? */
  requeue: boolean;
  /** Endrede ingredienslinjer (tom liste når ingen linje endres). */
  ingredientChanges: IngredientLineChange[];
  /** Utstyr som fjernes fra utstyrslista. */
  equipmentRemoved: string[];
  /** Utstyr som legges til i utstyrslista. */
  equipmentAdded: string[];
  /** True når fremgangsmåten (stegene) skrives om. */
  stepsChanged: boolean;
  /** Bare for `set_servings` og `set_portions`: antallet før og etter, og hva en porsjon da blir. */
  servingsChange?: ServingsChange;
  /** Skår-endringer per dimensjon, eller `null` når en nøyaktig skår-preview ikke er mulig for handlingen. */
  scoreChanges: ScoreChange[] | null;
  /** Kort forbehold i klartekst (f.eks. når skårene først beregnes på nytt ved neste pipeline-kjøring). */
  note?: string;
}

/**
 * Handlinger der re-skåring av den KORRIGERTE oppskriften gir en meningsfull skår-preview. `edit_steps`
 * er bevisst utelatt: steg/utstyr påvirker aldri skårene (de regnes fra ingrediensene), så en skår-diff
 * ville vært en støyende «uendret»-tabell.
 */
const RECIPE_RESCORE_ACTIONS: ReadonlySet<ReviewResolutionAction> = new Set([
  "set_quantity",
  "set_edible_weight",
  "set_coating",
  "correct_from_source",
  "add_ingredient",
  "set_servings",
  "set_portions",
  "remove",
  "choose_match",
  "link_subrecipe",
]);

/** Formaterer en visningsenhet + telt delenhet (stk → «fedd»/«skive»/… når satt). */
function unitLabel(line: RecipeIngredient): string {
  if (line.displayUnit === "stk" && line.countedUnit) return line.countedUnit;
  return line.displayUnit ?? "";
}

/** Menneskelesbar «navn: mengde (notat)»-linje for før/etter-diffen. Ren funksjon. */
export function formatIngredientLine(
  line: RecipeIngredient,
  nameOf: (ingredientId: string) => string,
): string {
  const name = nameOf(line.ingredientId);
  let quantity: string;
  if (line.unspecifiedQuantity) {
    quantity = "uspesifisert mengde";
  } else if (line.displayQuantity !== undefined && line.displayUnit) {
    const unit = unitLabel(line);
    const amount = quantityText(line.displayQuantity, line.displayQuantityMin);
    quantity = unit ? `${amount} ${unit}` : amount;
  } else {
    quantity = "—";
  }
  const extras: string[] = [];
  if (line.note) extras.push(line.note);
  if (line.edibleWeight) {
    extras.push(
      `${Math.round(line.edibleWeight.fraction * 100)} % av vekten ${line.edibleWeight.productEan ? "er uten væske" : "spises"}`,
    );
  }
  if (line.cookingWater) extras.push(COOKING_WATER_LABELS_NB[line.cookingWater.use]);
  if (line.coating) extras.push(COATING_ROLE_LABELS_NB[line.coating.role]);
  if (line.measuredAs) {
    extras.push(line.measuredAs === "cooked" ? "målt ferdig kokt" : "målt før koking");
  }
  if (line.optional) extras.push("valgfri");
  if (line.subRecipeId) extras.push(`underoppskrift ${line.subRecipeId}`);
  const suffix = extras.length > 0 ? ` (${extras.join(", ")})` : "";
  return `${name}: ${quantity}${suffix}`;
}

/** Stabil nøkkel for verdi-sammenligning av en linje (uavhengig av objekt-referanse etter Zod-parse). */
function lineKey(line: RecipeIngredient): string {
  return JSON.stringify(line);
}

/**
 * Diff av ingredienslinjer mellom før og etter. Håndterer endringer på plass (lik lengde) og fjerninger
 * (etter er kortere) via en to-peker-gjennomgang. Kun én resolusjon anvendes om gangen, så bare én type
 * strukturell endring inntreffer.
 */
export function diffIngredientLines(
  before: readonly RecipeIngredient[],
  after: readonly RecipeIngredient[],
  nameOf: (ingredientId: string) => string,
): IngredientLineChange[] {
  const changes: IngredientLineChange[] = [];
  if (before.length === after.length) {
    for (let i = 0; i < before.length; i++) {
      const b = before[i];
      const a = after[i];
      if (b === undefined || a === undefined) continue;
      if (lineKey(b) !== lineKey(a)) {
        changes.push({
          kind: "changed",
          before: formatIngredientLine(b, nameOf),
          after: formatIngredientLine(a, nameOf),
        });
      }
    }
    return changes;
  }
  if (after.length > before.length) {
    // Ny linje(r) lagt til (skjer ikke for dagens handlinger, men håndteres defensivt): en etter-linje
    // som ikke matcher gjeldende før-linje er lagt til.
    let i = 0;
    for (const a of after) {
      const b = before[i];
      if (b !== undefined && lineKey(b) === lineKey(a)) {
        i++;
        continue;
      }
      changes.push({ kind: "added", after: formatIngredientLine(a, nameOf) });
    }
    return changes;
  }
  // Etter er kortere ⇒ fjerning(er): to-peker – en før-linje som ikke matcher gjeldende etter-linje er fjernet.
  let j = 0;
  for (const b of before) {
    const a = after[j];
    if (a !== undefined && lineKey(b) === lineKey(a)) {
      j++;
      continue;
    }
    changes.push({ kind: "removed", before: formatIngredientLine(b, nameOf) });
  }
  return changes;
}

/** Skår-verdi per dimensjon (eller null når dimensjonen ikke er vurdert). */
function scoreValueByDimension(scores: readonly Score[]): Map<ScoreDimension, number> {
  return new Map(scores.map((score) => [score.dimension, score.value]));
}

/** Bygger skår-diffen fra to skår-sett (union av dimensjoner, i fast rekkefølge). Ren funksjon. */
export function diffScores(before: readonly Score[], after: readonly Score[]): ScoreChange[] {
  const beforeBy = scoreValueByDimension(before);
  const afterBy = scoreValueByDimension(after);
  const order: ScoreDimension[] = ["health", "environment", "welfare", "ethics", "price"];
  const dimensions = order.filter((dim) => beforeBy.has(dim) || afterBy.has(dim));
  return dimensions.map((dimension) => ({
    dimension,
    label: SCORE_DIMENSION_LABELS_NB[dimension],
    before: beforeBy.get(dimension) ?? null,
    after: afterBy.get(dimension) ?? null,
  }));
}

/** Forbehold per handling der skår-preview bevisst utelates (oppslag/stores utenfor request-konteksten). */
const SCORE_NOTE_BY_ACTION: Partial<Record<ReviewResolutionAction, string>> = {
  borrow_data:
    "Skårene beregnes på nytt fra den lånte næringen ved neste pipeline-kjøring – vises ikke her.",
  incorporate_subrecipe:
    "Underoppskriften tas inn som en egen kandidat gjennom pipelinen – skårene er uendret her.",
  dismiss: "Ingen endring – problemet avvises uten å røre oppskriften.",
  requeue: "Kandidaten kjøres gjennom pipelinen på nytt; skårene beregnes da på nytt.",
};

/** Uten databasen: bare grunnlaget i filene. De som viser tall til noen, sender inn `loadRecipeViewer`. */
const fileViewer: RecipeViewer = (recipe, extraEvidence) =>
  pipelineRecipeView(recipe, undefined, undefined, undefined, extraEvidence);

/**
 * Hele rettens vekt og energi, så en agent kan anslå og kontrollere antall porsjoner (#674). Tallene er
 * regnet ut av koden fra oppskriftens linjer; `null` når de ikke kan regnes ut.
 */
export function recipeServingsBasis(
  recipe: Recipe,
  viewer: RecipeViewer = fileViewer,
): RecipeServingsBasis {
  try {
    const view = viewer(recipe);
    const grams = view.ingredientContributions.reduce((sum, line) => sum + (line.grams ?? 0), 0);
    return {
      totalGrams: grams > 0 ? Math.round(grams) : null,
      totalKcal:
        view.energyPerServingKcal === null
          ? null
          : Math.round(view.energyPerServingKcal * recipe.servings),
      linesWithoutWeight: view.ingredientContributions
        .filter((line) => line.grams === undefined)
        .map((line) => line.name),
    };
  } catch {
    // Ukjente ingredienser i et utkast kan ikke regnes ut; da finnes det ikke noe grunnlag å vise.
    return { totalGrams: null, totalKcal: null, linesWithoutWeight: [] };
  }
}

function servingsChange(before: Recipe, after: Recipe, viewer: RecipeViewer): ServingsChange {
  const { totalGrams, totalKcal } = recipeServingsBasis(after, viewer);
  const perServing = (total: number | null) =>
    total === null ? null : Math.round(total / after.servings);
  return {
    before: before.servings,
    after: after.servings,
    gramsPerServing: perServing(totalGrams),
    kcalPerServing: perServing(totalKcal),
  };
}

/**
 * Bygger en full effekt-preview for én foreslått resolusjon. `now` styrer kun `updatedAt`/tidsstempler
 * (påvirker ikke diffen) – oppgi et stabilt tidspunkt i test. Skår-preview kjøres kun for handlinger der
 * re-skåringen er nøyaktig i request-konteksten (recipe-muterende + `enter_data`); ellers `null` + note.
 */
export function buildResolutionPreview(input: {
  recipe: Recipe;
  issue: ReviewIssue;
  resolution: ReviewResolution;
  now: string;
  nameOf?: (ingredientId: string) => string;
  viewer?: RecipeViewer;
}): ResolutionPreview {
  const { recipe, issue, resolution, now, viewer = fileViewer } = input;
  const nameOf = input.nameOf ?? ingredientNameById;
  const plan = planReviewResolutions(recipe, [issue], [resolution], now);
  const outcome = plan.outcomes[0];
  const applied = outcome?.applied ?? false;

  const matchConfirmed =
    applied &&
    resolution.action === "choose_match" &&
    issue.linePosition !== undefined &&
    recipe.ingredients[issue.linePosition]?.ingredientId ===
      plan.recipe.ingredients[issue.linePosition]?.ingredientId;
  const ingredientChanges =
    applied && !matchConfirmed
      ? diffIngredientLines(recipe.ingredients, plan.recipe.ingredients, nameOf)
      : [];
  const equipmentRemoved = applied
    ? recipe.equipment.filter((item) => !plan.recipe.equipment.includes(item))
    : [];
  const equipmentAdded = applied
    ? plan.recipe.equipment.filter((item) => !recipe.equipment.includes(item))
    : [];
  const stepsChanged =
    applied && JSON.stringify(recipe.steps) !== JSON.stringify(plan.recipe.steps);

  let scoreChanges: ScoreChange[] | null = null;
  let note = matchConfirmed
    ? "Bekrefter at linjen er koblet til riktig ingrediens. Oppskriften og skårene er uendret."
    : SCORE_NOTE_BY_ACTION[resolution.action];
  if (applied) {
    try {
      if (RECIPE_RESCORE_ACTIONS.has(resolution.action)) {
        const before = viewer(recipe).scores;
        const after = viewer(plan.recipe).scores;
        scoreChanges = diffScores(before, after);
      } else if (resolution.action === "enter_data" && plan.evidenceToWrite.length > 0) {
        // Fylt datahull: injiser det planlagte, IKKE-persisterte beviset i skåringen så en endring vises.
        const extra = new Map<string, EvidenceItem[]>();
        for (const ev of plan.evidenceToWrite) {
          if (ev.subjectType !== "ingredient" || ev.subjectId === undefined) continue;
          const list = extra.get(ev.subjectId) ?? [];
          list.push(ev);
          extra.set(ev.subjectId, list);
        }
        const before = viewer(recipe).scores;
        const after = viewer(recipe, extra).scores;
        scoreChanges = diffScores(before, after);
      }
    } catch {
      // Skåringen kunne ikke kjøres (f.eks. ukjente ingredienser i utkastet) – degradér til ingen
      // skår-preview i stedet for å krasje forhåndsvisningen. Oppskriftsdiffen står fortsatt.
      scoreChanges = null;
      note = note ?? "Kunne ikke beregne skår-preview for denne kandidaten.";
    }
  }

  return {
    action: resolution.action,
    applied,
    ...(outcome?.reason !== undefined ? { reason: outcome.reason } : {}),
    ...(outcome?.warning !== undefined ? { warning: outcome.warning } : {}),
    requeue: plan.requeue,
    ingredientChanges,
    equipmentRemoved,
    equipmentAdded,
    stepsChanged,
    ...(applied && (resolution.action === "set_servings" || resolution.action === "set_portions")
      ? { servingsChange: servingsChange(recipe, plan.recipe, viewer) }
      : {}),
    scoreChanges,
    ...(note !== undefined ? { note } : {}),
  };
}
