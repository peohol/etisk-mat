import { z } from "zod";
import {
  DISH_WEIGHTS,
  DisplayUnit,
  MEAL_SIDES,
  type MealSide,
  BREAD_OIL_CITATION,
  BREAD_OIL_PER_100_G,
  DISH_OIL_BASIS,
  DISH_OIL_GRAMS_PER_SERVING,
  gramsForServings,
  mentionsDrizzling,
  breadOilGrams,
  containsQuantityRange,
  checkSourceCorrection,
  cookingFatGrant,
  type CookingFatGrant,
  CookingFatUse,
  estimatedQuantityNote,
  FAT_UPTAKE_CITATION,
  FAT_UPTAKE_PER_100_G,
  fryingFatGrams,
  adheringCoatingGrams,
  coatingFractions,
  coatingMaterial,
  coatingProblem,
  isCoatingRole,
  isMixedIntoCoating,
  FISH_COATING_ADHERENCE,
  isFishForCoating,
  rangeSourceLine,
  FRIED_MASS_ASSUMPTION_NOTE,
  friedLines,
  fryingOilGrams,
  hasUndecidedServings,
  fryingOilUptakeStudy,
  sourceStatesFryingFatQuantity,
  lostSourceQuantities,
  lostSourceQuantityExplanation,
  mentionsDeepFrying,
  packageWeightGrant,
  packageWeightNote,
  PortionDecision,
  PRICE_ITEM_FORM_LABELS,
  quantityFoundInText,
  countedUnitCheck,
  resolutionActionsForIssueKind,
  isBread,
  MeasuredAs,
  lineGrams,
  relativeQuantityReference,
  standardPortionNote,
  standardServingPortion,
  statesMassOrVolume,
  UnspecifiedQuantityNote,
  wholeItemsCountedInText,
  WholeItemUnit,
  chickenFilletNote,
  chickenFilletPortion,
  countsWholeChickenFillets,
  isServedAlongside,
  mentionsDecoration,
  type SidePortion,
  sidePortionFor,
  sidePortionNote,
  type AgentTask,
  type CoatingRole,
  type DecidedCookingWater,
  type LineCookingWater,
  type PackageWeight,
  type PackageWeightGap,
  type PortionMassFacts,
  type PortionProblem,
  type RecipeCategories,
  type RecipePortions,
  type ReviewIssueKind,
  type ReviewIssueSeverity,
  type ReviewResolutionAction,
  type ServingsOrigin,
  type SourceQuantityBasis,
  type SourceServings,
  statesWeightWithLiquid,
} from "@etisk-mat/domain";
import { ediblePartFor, nutritionSnapshotFoodId } from "@etisk-mat/matvaretabellen";
import type { ActionDefinition, ActionResult } from "./actions";
import { BLOCKED_BY_REVIEW, decidedRulesGranting } from "./clarification";
import { canonicalIngredientIdFor, findIngredient, ingredientIdFor } from "./ingredientLookup";
import type { AgentApiPorts, Caller } from "./ports";
import {
  createTaskHolder,
  isActionResult,
  listActiveReviews,
  listAllTasks,
  type TaskHelpers,
} from "./taskHold";

/**
 * Spørsmål på oppskrifter som agentoppgave (ADR 0181, adminavvikling trinn C).
 *
 * Pipelinen finner konkrete problemer i oppskrifter som venter på vurdering (uklar mengde, valgfri
 * ingrediens, ubrukt utstyr, feilplassert steg …). I stedet for at en redaktør svarer i
 * `/admin/pipeline/[id]`, tar en agent en `resolve_recipe_issue`-oppgave, leser oppskriften og foreslår
 * en løsning med de samme handlingene som admin har. Koden validerer forslaget og viser deterministisk
 * hva det gjør med oppskriften (samme forhåndsvisning som admin), og ingenting lagres før en uavhengig
 * kontrollør har godkjent det med `review_recipe_issue`. Da skrives løsningen til samme tabell som admin
 * bruker (`review_resolutions`), bare hvis problemet ikke er avgjort fra før, og pipelinen gjør resten
 * som før (ny kjøring gjennom gaten).
 */

/** Ett åpent problem i en oppskrift som venter på vurdering. */
export interface RecipeIssueView {
  issueId: string;
  candidateId: string;
  recipeTitle: string | null;
  kind: ReviewIssueKind;
  severity: ReviewIssueSeverity;
  explanation: string;
  agentSuggestion: string | null;
  /** Hva problemet peker på i oppskriften. */
  subject: {
    linePosition: number | null;
    /** Ingrediensnavnet på linjen eller ingrediensen problemet gjelder, når det finnes. */
    ingredientName: string | null;
    stepOrder: number | null;
    equipmentName: string | null;
  };
  context: Record<string, unknown> | null;
}

/** Hele rettens vekt og energi, regnet ut av koden. `null` når det ikke kan regnes ut. */
export interface RecipeServingsBasis {
  totalGrams: number | null;
  totalKcal: number | null;
  /** Linjer uten kjent vekt; vekten av hele retten er da et minstemål. */
  linesWithoutWeight: string[];
}

/** Grunnlaget for å vurdere standardporsjonen (ADR 20270101-h4x4), regnet ut av koden. */
export interface RecipePortionBasis {
  /** Kildens ord og tall om porsjonene. */
  source: SourceServings;
  categories: RecipeCategories | null;
  /** `null` når for lite av energien i retten er kjent. */
  kcalPerServing: number | null;
  /** Spiselig vekt per porsjon før tilberedning. */
  rawGramsPerServing: number | null;
  /** Hva som må avgjøres, og hva som bør ses på. */
  problems: PortionProblem[];
  /** En tidligere vurdering, når oppskriften har en. */
  current: RecipePortions | null;
}

/**
 * Oppskriften slik agenten trenger den for å vurdere et problem. Oppgir ikke kilden antall porsjoner, er
 * `servings` et anslag (`servingsNotInSource`), godkjent eller ikke (`servingsEstimateApproved`).
 */
export interface RecipeIssueRecipe extends ServingsOrigin {
  title: string;
  servings: number;
  /** Grunnlaget for å anslå antall porsjoner, når det er det problemet gjelder. */
  servingsBasis?: RecipeServingsBasis;
  /** Grunnlaget for å vurdere porsjonen, når det er det problemet gjelder. */
  portionBasis?: RecipePortionBasis;
  source: { title: string; url: string | null };
  ingredients: Array<{
    position: number;
    ingredientId: string;
    name: string;
    displayQuantity: number | null;
    displayUnit: string | null;
    /** Telt delenhet for en stk-linje («fedd» av en hvitløk); da teller mengden delene, ikke hele varer. */
    countedUnit: string | null;
    /**
     * Vekten av hele linjen i gram, når den er satt i oppskriften («1 brød» = 250 g). Er det avgjort at
     * vekten er med bein, skall eller væske, er dette det som spises.
     */
    canonicalGrams?: number;
    /** Mengden er målt ferdig kokt («2 cups cooked rice»). Skårene regner den om til tørr vekt (#932). */
    measuredCooked?: true;
    note: string | null;
    optional: boolean;
    unspecifiedQuantity: boolean;
    /** Linjen er godkjent uten mengde etter en regel, og regnes ikke med. */
    unspecifiedAccepted?: true;
    /** Linjens rolle i en panering, når den er avgjort (#869). */
    coating?: CoatingRole;
    section: string | null;
    /** Gram per porsjon når mengden er én standardporsjon per person; følger antallet porsjoner. */
    gramPerServing?: number;
    /** Kildelinjene linjen bygger på, ordrett, når de er kjent. */
    sourceLines?: string[];
    /** Fremgangsmåten viser at vekten på boksen er med væsken (#1078). */
    weightWithLiquid?: true;
    /** Om vannet på linjen er kokevann som helles av og ikke regnes med (#1121). */
    cookingWater?: LineCookingWater["use"];
  }>;
  equipment: string[];
  preparationSteps: string[];
  cookingSteps: string[];
  steps: string[];
  /** Ingredienser en tidligere vurdering har tatt ut av oppskriften. */
  removedIngredientIds?: string[];
}

/** Vekten av en vanlig norsk pakke, og butikkvaren den er hentet fra. */
export interface PackageWeightLookup {
  weight: PackageWeight;
  product: { name: string; ean: string | null; store: string | null } | null;
}

/** Hvor mye av en butikkvare i boks eller glass som er uten væske (#910), og varen andelen er hentet fra. */
export type DrainedShareLookup =
  | {
      ok: true;
      fraction: number;
      /** `stated`: oppgitt avrent vekt delt på nettovekten. `producer`: andelen produsenten oppgir. */
      basis: "stated" | "producer";
      product: { name: string; ean: string };
    }
  | { ok: false; message: string };

/** Pakken vekten skal hentes for, og en annen vare enn prisvaren når agenten har valgt det. */
export interface PackageWeightRequest {
  ingredientId: string;
  countedUnit: string;
  /** Ett merket oppslag, på samme form som for pris («7035620061745:renset»). */
  lookupKey?: string;
}

/** Agentens foreslåtte løsning, i samme form som admin-skjemaet lagrer. */
export interface ProposedRecipeResolution {
  issueId: string;
  action: ReviewResolutionAction;
  freeText?: string;
  structuredPayload?: Record<string, unknown>;
}

export type RecipeResolutionRejection =
  | "not_open"
  | "invalid"
  | "not_applied"
  | "already_resolved"
  | "awaiting_rerun"
  | "stale_proposal"
  | "rerun_in_progress";

export type RecipeIssueLookup =
  { issue: RecipeIssueView; recipe: RecipeIssueRecipe } | { rerunInProgress: true } | null;

/** Oppskriften er sendt til en ny kjøring som ikke er ferdig (kjøringslås, ADR 0181). */
const RERUN_IN_PROGRESS_MESSAGE =
  "Oppskriften er sendt til en ny kjøring som ikke er ferdig ennå, så ingenting lagres for den nå. Gi fra deg oppgaven med release_task; problemet legges i kø igjen etter kjøringen hvis det fortsatt finnes.";

function isOpenIssue(
  lookup: RecipeIssueLookup,
): lookup is { issue: RecipeIssueView; recipe: RecipeIssueRecipe } {
  return lookup !== null && "issue" in lookup;
}

/** Valgfri avgrensning til bestemte oppskrifter. Utelatt = alle. */
export const CandidateScope = z.array(z.string().trim().min(1).max(200)).min(1).max(100).optional();
export const inScope = (candidateId: string, scope: z.infer<typeof CandidateScope>) =>
  scope === undefined || scope.includes(candidateId);

export interface AwaitingRerun {
  candidateId: string;
  recipeTitle: string | null;
  /** Ingrediensene oppskriften bruker. */
  ingredientIds: string[];
  resolutions: number;
  /** Beslutning om hele oppskriften (ADR 0187) som ikke er tatt i bruk ennå. */
  decision?: "approved" | "rejected";
  /** Holdt tilbake av manglende ingrediensdata, og har nå det den trenger for å gå videre. */
  dataComplete?: true;
  /** Når oppskriften sist ble kjørt med det samme uten å komme videre. Mangler når det er noe nytt. */
  triedAt?: string;
}

/** En oppskrift som holdes tilbake av ingrediensdata, og det den mangler nå (målt levende). */
export interface HeldBackRecipe {
  candidateId: string;
  recipeTitle: string | null;
  missing: Array<{ ingredientId: string; name: string; lacks: "nutrition" | "weight" }>;
}

export interface RecipeIssuePort {
  /** Åpne problemer uten beslutning, bare for oppskrifter som venter på vurdering (`needs_review`). */
  listOpenIssues(): Promise<RecipeIssueView[]>;
  /**
   * Et åpent problem, `{ rerunInProgress: true }` når oppskriften er låst av en pågående kjøring, eller
   * `null` når problemet ikke er åpent.
   */
  getIssue(issueId: string): Promise<RecipeIssueLookup>;
  /**
   * Validerer løsningen (samme regler som admin) og viser deterministisk hva den gjør med oppskriften.
   * Lagrer ingenting.
   */
  preview(
    proposal: ProposedRecipeResolution,
  ): Promise<
    | { ok: true; preview: Record<string, unknown>; fingerprint: string }
    | { ok: false; code: RecipeResolutionRejection; message: string }
  >;
  /**
   * Lagrer løsningen etter godkjent kontroll – bare når problemet fortsatt er åpent og uten beslutning
   * (en redaktørs beslutning overskrives aldri), og bare når grunnlaget (`fingerprint` fra `preview`) er
   * uendret: ellers `stale_proposal`. Skriver også revisjonsloggen.
   */
  record(
    proposal: ProposedRecipeResolution & { reviewedBy: string; notes: string; fingerprint: string },
  ): Promise<{ ok: true } | { ok: false; code: RecipeResolutionRejection; message: string }>;
  /**
   * Kildebelagte vekter for én enhet av linjens ingrediens (Matvaretabellens porsjonsmål), til
   * standardporsjon etter redaksjonens regel (ADR 0184 pkt. 8). `null` når ingen godkjent kilde har dem.
   */
  portionMassFacts?(line: { ingredientId: string; name: string; measuredCooked?: true }): Promise<
    | (PortionMassFacts & {
        sourceFoodName: string;
        /** Gram av varen på én brødskive (smør), når kilden har målet. */
        gramPerBreadSlice?: number;
      })
    | null
  >;
  /**
   * Posisjonene til linjene som nå mangler vekt, målt med samme regel og data som skåringen (#582).
   * Brukes til å se om en ny kjøring kan løse en `missing_weight`-sak. `null` når det ikke kan leses.
   */
  unresolvedWeightPositions?(candidateId: string): Promise<ReadonlySet<number> | null>;
  /**
   * Vekten av én pakke av butikkvaren prisen bygger på (ADR 0184 pkt. 12), med varen den er hentet fra.
   * Med `lookupKey` hentes vekten fra den varen i stedet (pkt. 14). `null` når prisene ikke kan leses.
   */
  packageWeight?(
    line: PackageWeightRequest,
  ): Promise<PackageWeightLookup | { invalidLookup: string } | null>;
  /** Andelen av varen med denne strekkoden som er uten væske (#910). `null` når varen ikke kan leses. */
  drainedShare?(ean: string): Promise<DrainedShareLookup | null>;
  /**
   * Kildens egne ingredienslinjer slik de ble hentet ut før standardisering, eller `null` når de ikke
   * kan leses. Brukes til å se om kilden selv oppgir en mengde (f.eks. olje til steking).
   */
  sourceIngredientLines?(candidateId: string): Promise<string[] | null>;
  /** Kildens egne trinn, ordrett slik de ble hentet ut, eller `null` når de ikke kan leses. */
  sourceSteps?(candidateId: string): Promise<string[] | null>;
  /**
   * Åpne problemer på oppskriftens linjer, med lagret (ennå ikke innført) beslutning når det finnes.
   * Brukes til å se om en linje en relativ mengde regnes fra, kan bli endret før neste kjøring.
   */
  openLineIssues?(candidateId: string): Promise<
    Array<{
      issueId: string;
      linePosition: number;
      kind: ReviewIssueKind;
      decidedAction: ReviewResolutionAction | null;
      /** Beslutningen bekrefter bare ingrediensen linjen alt har (#713), så linjen blir ikke endret. */
      confirmsLine?: boolean;
    }>
  >;
  /** Begge listene i én måling: de som er klare for en ny kjøring, og de som fortsatt holdes tilbake. */
  rerunOverview(): Promise<{ awaiting: AwaitingRerun[]; heldBack: HeldBackRecipe[] }>;
  /** Oppskrifter en ny kjøring kan gjøre noe med: ubrukte løsninger eller beslutninger, eller nye data. */
  listAwaitingRerun(): Promise<AwaitingRerun[]>;
  /**
   * Ber om ÉN ny pipelinekjøring for oppskriftene, så de lagrede løsningene tas i bruk (best-effort).
   * Hver forespørsel starter en egen kjøring, så den skal samles: én etter en runde, ikke én per løsning.
   * `refetchIds` leses på nytt fra kilden i den samme kjøringen, med `rereadUnchanged` også når siden er uendret.
   * `stepsOnlyIds` får bare nye steg, med skårene de har.
   */
  requestRerun(
    candidateIds: string[],
    reason: string,
    orders?: { refetchIds?: string[]; rereadUnchanged?: boolean; stepsOnlyIds?: string[] },
  ): Promise<{
    outcome: "sent" | "skipped" | "failed" | "already_running";
    /** Oppskrifter en samtidig forespørsel alt har sendt til kjøring; de er ikke med i denne. */
    alreadyRunning?: string[];
  }>;
  /** Om oppskriftene kan skåres eller få steg på nytt uten nye løsninger. `problem` sier hvorfor ikke. */
  checkCodeFix(
    candidateIds: string[],
  ): Promise<Array<{ candidateId: string; recipeTitle: string | null; problem: string | null }>>;
  /** Om kilden kan hentes på nytt for oppskriftene. `problem` sier hvorfor ikke. */
  checkRefetch(
    candidateIds: string[],
  ): Promise<Array<{ candidateId: string; recipeTitle: string | null; problem: string | null }>>;
  /**
   * Oppskrifter med en pågående kjøring: bedt om, men filene er ikke endret ennå (kjørings-PR-en er
   * ikke merget). De er låst – ingen løsninger lagres og ingen ny kjøring bes om for dem imens.
   */
  listRerunsInProgress(): Promise<
    Array<{ candidateId: string; recipeTitle: string | null; requestedAt: string }>
  >;
}

/**
 * Problemtypene agentene tar. Datahull (miljø, pris, dyrevelferd, næring) fylles på ingrediensnivå
 * (trinn A) og tas ikke her; ren informasjon (f.eks. manglende kcal-skalering) heller ikke.
 */
export const AGENT_RECIPE_ISSUE_KINDS: readonly ReviewIssueKind[] = [
  "missing_servings",
  "unreviewed_portions",
  "ill_defined_quantity",
  "missing_weight",
  "optional_ingredient",
  "quantity_in_note",
  "unused_equipment",
  "missing_equipment",
  "unused_ingredient",
  "missing_ingredient",
  "removed_ingredient_in_steps",
  "prep_cook_inconsistency",
  "container_inconsistency",
  "uncertain_ingredient_match",
  "uncertain_edible_weight",
  "uncertain_coating",
  "uncertain_cooked_amount",
  "source_deviation",
  "composite_ingredient",
];

/**
 * Handlingene agentene kan bruke. Ikke `enter_data`/`borrow_data` (tall og datalån går gjennom trinn A
 * med deterministiske kilder, prinsipp 9) og ikke `incorporate_subrecipe` (ny oppskriftstekst).
 */
const AGENT_RESOLUTION_ACTIONS: readonly ReviewResolutionAction[] = [
  "set_quantity",
  "set_edible_weight",
  "set_coating",
  "correct_from_source",
  "accept_unspecified",
  "add_ingredient",
  "set_servings",
  "set_portions",
  "remove",
  "edit_steps",
  "choose_match",
  "link_subrecipe",
  "dismiss",
  "requeue",
];

const idList = (labels: Record<string, { label: string }>) =>
  Object.entries(labels)
    .map(([id, { label }]) => `${id} (${label})`)
    .join(", ");

/** «ris (mettende), gulrot (gronnsaker), …» */
const sideList = Object.entries<MealSide>(MEAL_SIDES)
  .map(([id, { component }]) => (component ? `${id} (${component})` : id))
  .join(", ");

/** Instruksen for `set_portions`. Reglene er vedtatt: docs/scoring/portion-reference-1.0.0.md og docs/plans/hele-maltider.md. */
const PORTION_REVIEW_RULE = `les kildens ord om porsjonene i selve kilden og reglene i docs/scoring/portion-reference-1.0.0.md på main, og gjør din egen vurdering før du leser begrunnelsen. Sjekk at antallet er kildens når det gir en vanlig porsjon, og at enheter («12 pannekaker») ikke er tatt for personer. Sjekk at completeFor stemmer med hvordan retten serveres, og at servedWith følger del 1 og 2 i docs/plans/hele-maltider.md på main: det som mangler og ikke noe som står i ingredienslisten, ett standardvalg per del, purpose "servering" bare når retten ikke er et måltid uten, og alternativer som passer like naturlig. Er tilbehøret valgt for skårens skyld, eller går det igjen på de fleste rettene, underkjenn. Regn selv over ferdig vekt (cookedGrams) og sjekk at weighedAs passer. Et godtatt avvik må ha en grunn som gjelder retten, ikke bare si at tallet er kildens. Er noe feil, underkjenn.`;
const PORTION_DECISION_RULE = `Les recipe.portionBasis fra get_recipe_issue og reglene i docs/scoring/portion-reference-1.0.0.md på main. review: { servings, reason, certainty, primaryMeal når måltidet ikke er det med høyest energi, weighedAs = typene retten består av: ${idList(DISH_WEIGHTS)}, cookedGrams: { low, high, basis } = anslått ferdig vekt av hele oppskriften med antallet du foreslår, også tilbehøret hver person får, accepted: { signals, reason } bare for avvik som faktisk skal stå }. Behold kildens antall når porsjonen er vanlig, og når du er i tvil; et annet antall avvises da. Gir kildens antall en uvanlig porsjon, velger du det nærmeste hele antallet som gir en vanlig; koden sier hvilket. Finnes det ikke, går de øvre grensene foran: koden sier hvilket antall det gir, og du godtar avviket ved navn. Oppgir kilden enheter og ikke personer, eller ikke noe, velger du antallet. completeFor (bare hovedretter): måltidene retten er et helt måltid til alene, tom liste når den alltid trenger tilbehør. servedWith: tilbehøret du velger etter del 1 og 2 i docs/plans/hele-maltider.md på main (fast fullmakt, ADR 20270101-ws1v), bare det som ikke står i ingredienslisten: ${sideList}. Høyst ett standardvalg for hver del av måltidet (delen står i parentes), med inSource når kilden foreslår det, og purpose: "servering" når retten trenger det for å være et måltid, "ernaering" når det bare anbefales. Legg gjerne til to til fire alternativer som passer like naturlig, med alternative: true og samme purpose som standardvalget. Velg aldri noe for å få bedre skår, og ikke samme grønnsak til alt. Skriv i reason én setning en leser forstår, og regnestykket i rationale. Oppgi aldri kcal; koden regner dem ut`;

/**
 * Lovlige handlinger for et problem, i admins rekkefølge (den første er den vanlige). Et blokkerende
 * problem kan ikke avvises (`dismiss`) av en agent: det skal rettes, eller gå til avklaringskøen.
 */
export function agentActionsForIssue(issue: {
  kind: ReviewIssueKind;
  severity: ReviewIssueSeverity;
}): ReviewResolutionAction[] {
  if (!AGENT_RECIPE_ISSUE_KINDS.includes(issue.kind)) return [];
  return resolutionActionsForIssueKind(issue.kind).filter(
    (action) =>
      AGENT_RESOLUTION_ACTIONS.includes(action) &&
      !(action === "dismiss" && issue.severity === "blocker"),
  );
}

/** Høyeste antall porsjoner en agent kan anslå. Fanger tastefeil; ingen vanlig oppskrift gir flere. */
const MAX_ESTIMATED_SERVINGS = 50;
/** Samme tak som `refetch-ordered` har på sider per kjøring. */
const MAX_REFETCH_PER_ORDER = 10;

/** Kontrolloppgavene for oppskriftsproblemer skilles fra andre kontroller på `reviewWith`. */
const REVIEW_WITH = "review_recipe_issue";

const text = z.string().trim().min(1);

/**
 * Smør eller olje til steking i panne eller ovn, eller på brød: hva fettet brukes til, og linjene som stekes
 * eller smøres (ADR 0184 pkt. 13). Lagres ikke.
 */
const CookingFatField = z
  .object({
    use: CookingFatUse,
    /** Utelates for `dish_drizzle`, som regnes per porsjon. */
    positions: z.array(z.number().int().nonnegative()).max(60).default([]),
  })
  .strict()
  .optional();

/** Mel eller strø uten mengde, som fisk vendes i (#1125): linjene med fisken. Lagres ikke. */
const CoatedFishField = z
  .object({
    positions: z.array(z.number().int().nonnegative()).min(1).max(20),
    /** Strø utenpå mel: fisken vendes også i mel. Da fester det seg mindre strø. */
    overFlour: z.literal(true).optional(),
  })
  .strict()
  .optional();
type CoatedFish = NonNullable<z.infer<typeof CoatedFishField>>;

const ChooseMatchFields = z
  .object({
    action: z.literal("choose_match"),
    matchedIngredientId: text.max(200),
    /** Sorten kilden navngir («serrano») når ingrediensen er mer generell. Vises i notatet. */
    variety: text.max(60).optional(),
  })
  .strict();

/** Hvor mye av en oppgitt vekt som spises (#868, #910). Agenten velger varen; koden leser andelen. */
const SetEdibleWeightFields = z
  .object({
    action: z.literal("set_edible_weight"),
    /**
     * Varen andelen hentes fra: «mvt:<matvarekode>» for matvaren med samme stykningsdel, eller strekkoden
     * til en butikkvare når vekten er med væsken i boksen.
     */
    lookupKey: text.max(100).optional(),
    /** Vekten er uten bein, skall og væske, så alt spises. */
    allEdible: z.literal(true).optional(),
    /** Vannet på linjen er kokevann som helles av (#1121). */
    pouredOff: z.literal(true).optional(),
  })
  .strict();
type SetEdibleWeightFields = z.infer<typeof SetEdibleWeightFields>;

const LinePositions = z.array(z.number().int().nonnegative()).max(20).optional();

/** Hvilke linjer som er maten, melet og strøet i en panering (#869). Koden regner ut hvor mye som fester seg. */
const SetCoatingFields = z
  .object({
    action: z.literal("set_coating"),
    /** Maten som paneres. */
    coated: LinePositions,
    flour: LinePositions,
    /** Salt, pepper og annet som er blandet i melet. */
    mixedInFlour: LinePositions,
    crumbs: LinePositions,
    /** Olje, smør, salt og annet som er blandet i strøet. */
    mixedInCrumbs: LinePositions,
    /** Oppskriften har ikke panering. Alt i den teller som før. */
    notCoating: z.literal(true).optional(),
  })
  .strict();
type SetCoatingFields = z.infer<typeof SetCoatingFields>;

/** Retting av et registrert avvik fra kilden (#881). Bare feltene som er med, endres. */
const CorrectFromSourceFields = z
  .object({
    action: z.literal("correct_from_source"),
    /** Hele det nye notatet på linjen. Tomt fjerner notatet. */
    note: z.string().trim().max(200).optional(),
    displayQuantity: z.number().positive().finite().optional(),
    displayUnit: DisplayUnit.optional(),
    /** Hele den rettede fremgangsmåten, ett steg per element. */
    steps: z.array(text.max(1000)).min(1).max(60).optional(),
  })
  .strict();
type CorrectFromSourceFields = z.infer<typeof CorrectFromSourceFields>;

/** En linje kilden har, men som mangler på ingredienslisten (#769). */
const AddIngredientFields = z
  .object({
    action: z.literal("add_ingredient"),
    ingredientId: text.max(200),
    /** Delen av oppskriften, skrevet som på de andre linjene i delen. */
    section: text.max(200).optional(),
    /** Kildens ord om ingrediensen, ordrett fra ingredienslisten eller trinnene. */
    sourceText: text.min(3).max(500),
    displayQuantity: z.number().positive().finite(),
    displayUnit: DisplayUnit,
    /** Det en stk-linje teller når det ikke er hele stykker («fedd», «skive», «boks»). */
    countedUnit: text.max(40).optional(),
    note: text.max(200).optional(),
    cookingFat: CookingFatField,
  })
  .strict();
type AddIngredientFields = z.infer<typeof AddIngredientFields>;

/** Strukturerte felt per handling, samme form som admin-skjemaet bygger. */
const ResolutionFields = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("accept_unspecified"),
      note: UnspecifiedQuantityNote.optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("set_quantity"),
      displayQuantity: z.number().positive().finite(),
      displayUnit: DisplayUnit,
      note: text.max(200).optional(),
      /** Linjen mengden er relativ til («¾ av tomatens vekt»), ADR 0184 pkt. 9. Lagres ikke. */
      relativeToPosition: z.number().int().nonnegative().optional(),
      cookingFat: CookingFatField,
      coatedFish: CoatedFishField,
      /**
       * En hel salgsenhet uten vekt («1 brød», ADR 0184 pkt. 14): enheten når linjen mangler den, og en
       * vare av typen kilden beskriver når prisvaren er en annen type. Bare enheten lagres.
       */
      wholeItem: z
        .object({ countedUnit: WholeItemUnit, lookupKey: text.max(200) })
        .partial()
        .strict()
        .optional(),
      /** Om mengden er målt før eller etter koking (bare for `uncertain_cooked_amount`, #932). */
      measuredAs: MeasuredAs.optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("edit_steps"),
      steps: z.array(text.max(1000)).min(1).max(60),
      equipment: z.array(text.max(200)).max(40).optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("set_servings"),
      servings: z.number().int().min(1).max(MAX_ESTIMATED_SERVINGS),
    })
    .strict(),
  PortionDecision.extend({ action: z.literal("set_portions") }).strict(),
  ChooseMatchFields,
  SetEdibleWeightFields,
  SetCoatingFields,
  CorrectFromSourceFields,
  AddIngredientFields,
  z.object({ action: z.literal("link_subrecipe"), subRecipeId: text.max(200) }).strict(),
  z.object({ action: z.literal("remove") }).strict(),
  z.object({ action: z.literal("dismiss") }).strict(),
  z.object({ action: z.literal("requeue") }).strict(),
]);
type ResolutionFields = z.infer<typeof ResolutionFields>;

function toProposal(issueId: string, fields: ResolutionFields): ProposedRecipeResolution {
  if (fields.action === "remove" || fields.action === "dismiss" || fields.action === "requeue") {
    return { issueId, action: fields.action };
  }
  if (fields.action === "set_quantity") {
    // Hvilke linjer mengden er regnet fra, er bare grunnlag for kontrollen, ikke en del av linjen.
    const {
      action,
      relativeToPosition: _relativeTo,
      cookingFat: _cookingFat,
      coatedFish: _coatedFish,
      wholeItem: _wholeItem,
      ...rest
    } = fields;
    return { issueId, action, structuredPayload: rest };
  }
  if (fields.action === "set_portions") {
    const { action, ...decision } = fields;
    return { issueId, action, structuredPayload: decision };
  }
  if (fields.action === "set_edible_weight" || fields.action === "set_coating") {
    // Innholdet settes av `checkEdibleWeight` (andelen slås opp) og `checkCoating` (rollene per linje).
    return { issueId, action: fields.action };
  }
  if (fields.action === "add_ingredient") {
    const { action, cookingFat: _cookingFat, ...rest } = fields;
    return { issueId, action, structuredPayload: rest };
  }
  const { action, ...rest } = fields;
  return { issueId, action, structuredPayload: rest };
}

/** Handlinger som kan endre en linjes mengde, ingrediens eller selve linjen. */
const LINE_CHANGING_ACTIONS: ReadonlySet<ReviewResolutionAction> = new Set([
  "set_quantity",
  "correct_from_source",
  "set_edible_weight",
  "set_coating",
  "accept_unspecified",
  "choose_match",
  "remove",
  "link_subrecipe",
  "incorporate_subrecipe",
]);

/**
 * Kan linjen en relativ mengde regnes fra, bli endret før neste kjøring? Da kan grammene bli feil, så
 * forslaget venter (ADR 0184 pkt. 9). Ja når linjen har en lagret beslutning som endrer den, eller et
 * åpent problem der en slik beslutning er mulig. Uten oppslag svarer koden ja (konservativt). Gir en
 * forklaring, eller null når linjen er stabil.
 */
async function referenceLineUnsettled(
  port: RecipeIssuePort,
  candidateId: string,
  positions: readonly number[],
  ownIssueId: string,
): Promise<string | null> {
  const issues = port.openLineIssues ? await port.openLineIssues(candidateId) : null;
  if (issues === null)
    return "Koden kan ikke se om linjen mengden regnes fra, er i ferd med å endres.";
  const unsettled = issues.some(
    (item) =>
      item.issueId !== ownIssueId &&
      !item.confirmsLine &&
      positions.includes(item.linePosition) &&
      (item.decidedAction !== null
        ? LINE_CHANGING_ACTIONS.has(item.decidedAction)
        : resolutionActionsForIssueKind(item.kind).some((action) =>
            LINE_CHANGING_ACTIONS.has(action),
          )),
  );
  return unsettled
    ? "En linje mengden regnes fra, har et åpent problem eller en løsning som ennå ikke er innført, og kan endres før neste kjøring. Vent til den er avgjort og innført, og prøv da på nytt."
    : null;
}

const NOT_IN_SOURCE_MESSAGE =
  "Mengden står ikke i oppskriftens tekst for linjen (notat eller kontekst), så den ville vært et anslag. Gi fra deg oppgaven med release_task (blocked) og forklar; da avgjør et menneske mengden. Er linjen overflødig, kan remove være riktig. Står det et intervall i oppskriften («1–2 ss»), regner vi med høyeste verdi (2 ss).";

const WEIGHT_STILL_MISSING_MESSAGE =
  "Løsningen gir fortsatt ingen vekt, så ingrediensen ville falt ut av skårene. Oppgir oppskriften en vekt i teksten («1 pakke (300 g)»), foreslå den i gram. Har ingrediensen nå fått en kildebelagt vekt eller tetthet, foreslå requeue. Har ingen godkjent kilde vekten, kan en lignende matvare låne den ut: foreslå det med propose_borrowed_weight, og gi fra deg oppgaven med release_task (blocked) til vekten er kontrollert. Sier kilden bare «1 pakke», «1 boks» eller lignende, og en avgjort regel gir lov (grants package_weight, eller whole_item_weight for «1 bunt», «1 brød» og andre hele salgsenheter), foreslå linjens mengde uendret (stk): koden henter vekten fra butikkvaren. Det samme gjelder hele kyllingfileter når en regel gir lov (grants chicken_fillet_weight): koden henter vekten fra Matvaretabellen. Urter oppgitt i blader trenger ikke vekt når en regel har grants herb_leaves_without_weight, og hele krydder, timiankvister og safrantråder når en regel har grants counted_spice_without_weight: foreslå requeue. Ellers skal vekten ikke anslås: still spørsmålet med raise_clarification hvis ingen avgjort regel dekker det, og gi fra deg oppgaven med release_task (blocked).";

type RuleRef = { id: string; title: string; answer: string | null };
/** En mengde koden har regnet ut etter en regel, med grunnlaget kontrolløren trenger. */
type DerivedQuantity = {
  method:
    | "standard_portion"
    | "relative_quantity"
    | "frying_oil_uptake"
    | "package_weight"
    | "cooking_fat_estimate"
    | "coating_adherence"
    | SidePortion["grant"]
    | "chicken_fillet_weight";
  grams: number;
  /** Linjene mengden er regnet fra; de må fortsatt være avklart når kontrollen godkjenner. */
  dependsOnPositions?: number[];
} & Record<string, unknown>;

/**
 * Olje til frityr etter regel (ADR 0184 pkt. 11): det kildebelagte oljeinnholdet i den stekte retten
 * (studien som treffer oppskriftens tittel) ganget med rå vekt av linjene som stekes. Hver av dem må ha
 * en kildebelagt vekt, og alle andre linjer må være avklart. Ellers kan oljen ikke regnes ut ennå.
 */
async function deriveFryingOil(
  fail: TaskHelpers["fail"],
  ports: AgentApiPorts,
  port: RecipeIssuePort,
  issue: RecipeIssueView,
  recipe: RecipeIssueRecipe,
  line: RecipeIssueRecipe["ingredients"][number],
  rule: RuleRef,
  expectGrams: (rule: RuleRef, grams: number, how: string) => ActionResult | null,
): Promise<
  ActionResult | { rule: RuleRef; derived: DerivedQuantity; linePayload: Record<string, unknown> }
> {
  const ruleRef = { id: rule.id, title: rule.title, answer: rule.answer };
  const study = fryingOilUptakeStudy(recipe.title);
  if (!study) {
    return fail(
      "quantity_not_in_source",
      `Det finnes ikke noe godkjent oljeopptak for «${recipe.title}» (tallet må være lagt inn for nettopp denne retten, eventuelt med en lignende rett som stedfortreder). Gi fra deg oppgaven med release_task (blocked), og meld fra i et Issue til Dev med kilde og regnestykke.`,
    );
  }
  // Kildens egen mengde går foran et utregnet opptak (opptaket kan ikke overstige oljen som brukes).
  // Fail closed: kan ikke kildelinjene leses, vet vi ikke om kilden oppgir mengden.
  const sourceLines = port.sourceIngredientLines
    ? await port.sourceIngredientLines(issue.candidateId)
    : null;
  if (sourceLines === null) {
    return fail(
      "quantity_not_in_source",
      "Koden fikk ikke lest kildens ingrediensliste, så den kan ikke sjekke om kilden selv oppgir oljemengden. Gi fra deg oppgaven med release_task (blocked) og forklar.",
    );
  }
  if (sourceStatesFryingFatQuantity(sourceLines)) {
    return fail(
      "source_states_quantity",
      "Kilden oppgir selv hvor mye olje eller fett som brukes til stekingen, så oljen skal ikke regnes ut som frityropptak. Mengden har trolig falt bort i standardiseringen. Gi fra deg oppgaven med release_task (blocked) og skriv kildelinjen; da settes mengden fra kilden.",
    );
  }
  const { friedIngredientId } = study;
  const fried =
    friedIngredientId === undefined
      ? friedLines(recipe.ingredients, line.position)
      : recipe.ingredients.filter(
          (item) => canonicalIngredientIdFor(ports, item.ingredientId) === friedIngredientId,
        );
  if (friedIngredientId !== undefined && (!fried?.length || fried.some((item) => item.optional))) {
    return fail(
      "quantity_not_in_source",
      `Opptakstallet for «${recipe.title}» gjelder bare ingrediensen ${friedIngredientId}, og den mangler eller er valgfri i oppskriften. Gi fra deg oppgaven med release_task (blocked) og forklar.`,
    );
  }
  if (!fried) {
    return fail(
      "quantity_not_in_source",
      "Oppskriften har flere deler (f.eks. en egen saus), så koden kan ikke avgjøre hvilke ingredienser som stekes. Gi fra deg oppgaven med release_task (blocked) og forklar; da avgjør et menneske oljemengden.",
    );
  }
  // Alle andre linjer må være avklart, også de som ikke telles nå: et vedtak kan gjøre en valgfri linje
  // eller tilbehør til noe som stekes, og da ville oljen blitt regnet fra for liten masse.
  const otherPositions = recipe.ingredients
    .filter((item) => item.position !== line.position)
    .map((item) => item.position);
  const unsettled = await referenceLineUnsettled(
    port,
    issue.candidateId,
    otherPositions,
    issue.issueId,
  );
  if (unsettled) return fail("reference_unsettled", unsettled);
  const counted: Array<{ position: number; name: string; grams: number }> = [];
  const missing: string[] = [];
  for (const item of fried) {
    const grams = lineGrams(item, port.portionMassFacts ? await port.portionMassFacts(item) : null);
    if (grams === null) missing.push(item.name);
    else counted.push({ position: item.position, name: item.name, grams: Math.round(grams) });
  }
  const friedGrams = counted.reduce((sum, item) => sum + item.grams, 0);
  const grams = missing.length === 0 ? fryingOilGrams(study, friedGrams) : null;
  if (grams === null) {
    return fail(
      "quantity_not_in_source",
      `Koden finner ingen kildebelagt vekt for ${missing.length > 0 ? missing.map((name) => `«${name}»`).join(", ") : "det som stekes"}, så oljen kan ikke regnes ut. Gi fra deg oppgaven med release_task (blocked) og forklar.`,
    );
  }
  const assumption = study.basis === "fried" ? FRIED_MASS_ASSUMPTION_NOTE : null;
  const wrong = expectGrams(
    ruleRef,
    grams,
    `${Number((study.oilFraction * 100).toFixed(2))} g olje per 100 g ${study.basis === "raw" ? "rå vare" : `stekt ${study.product}`} × ${friedGrams} g som stekes (${fried.map((item) => item.name).join(", ")}); ${study.standIn ? `stedfortreder: ${study.product}. ` : ""}${study.citation}${assumption ? ` ${assumption}` : ""}`,
  );
  if (wrong) return wrong;
  return {
    rule: ruleRef,
    derived: {
      method: "frying_oil_uptake",
      grams,
      dependsOnPositions: otherPositions,
      studyId: study.id,
      sourceId: study.sourceId,
      citation: study.citation,
      oilFraction: study.oilFraction,
      basis: study.basis,
      ...(study.standIn ? { standIn: study.product } : {}),
      friedGrams,
      friedLines: counted,
      notCounted: recipe.ingredients
        .filter((item) => item.position !== line.position && !fried.includes(item))
        .map((item) => item.name),
      ...(assumption ? { assumption } : {}),
    },
    linePayload: {
      note: estimatedQuantityNote(line.note, study.standIn ? study.product : undefined),
    },
  };
}

/** Hvilke linjer som regnes med når noe stekes. Samme ordlyd til agenten og kontrolløren. */
const FRIED_LINES_RULE =
  "bare det som ligger i kontakt med fettet, også det som er blandet eller trukket inn i det, regnes med; fyll og pålegg som strøs på, brettes inn eller tilsettes etterpå, regnes ikke med";

/** Hva som regnes med når maten er panert. Samme ordlyd til agenten og kontrolløren. */
const COATED_FOOD_RULE =
  "Er maten panert, skal også melet, strøet og det som er blandet i dem, være med i positions; koden regner bare det som fester seg. Olje eller smør som er blandet i melet eller strøet (set_coating), er en del av paneringen og ikke stekefett, så det regnes ikke dobbelt.";

const COOKING_FAT_HINT = `En regel lar koden regne ut mengden. Oppgi mengden i gram og cookingFat: { use, positions }. use er pan_frying (steking i panne), oven_baking (olje eller smør som smøres på eller blandes med mat som stekes i ovnen), scrambled_eggs (eggerøre), bread_spread (smør på brødskiver), bread_drizzle (olje som helles over brød) eller dish_drizzle (olje som dryppes over en salat eller en annen ferdig rett, ikke før steking i ovnen; positions utelates), og positions er linjene som stekes i fettet, smøres eller får olje over seg (${FRIED_LINES_RULE}). Regelen må gjelde bruken: cooking_fat_estimate for pan_frying, scrambled_eggs og bread_spread, oven_fat_estimate for oven_baking, bread_oil_estimate for bread_drizzle og dish_oil_estimate for dish_drizzle. ${COATED_FOOD_RULE} Gjelder ikke frityr eller fett til å smøre en form.`;

const SERVINGS_UNDECIDED_MESSAGE =
  "Kilden oppgir ikke antall porsjoner, og anslaget er ikke godkjent og innført ennå. Mengden regnes fra antallet, så løs problemet missing_servings først, og prøv igjen etter neste kjøring.";

/** Reglene for olje som kan dryppes over: på brød, over en ferdig rett og over mat som skal i ovnen. */
const DRIZZLED_OIL_GRANTS: readonly CookingFatGrant[] = [
  "bread_oil_estimate",
  "dish_oil_estimate",
  "oven_fat_estimate",
];

/** Avgjorte regler som lar koden regne ut fettet på en linje, per tillatelse (`cookingFatGrant`). */
async function cookingFatRules(
  ports: AgentApiPorts,
  ingredientId: string,
  taskKind: AgentTask["kind"],
): Promise<Map<CookingFatGrant, RuleRef>> {
  const rules = new Map<CookingFatGrant, RuleRef>();
  for (const grant of new Set(CookingFatUse.options.map(cookingFatGrant))) {
    const [rule] = await decidedRulesGranting(ports, grant, ingredientId, taskKind);
    if (rule) rules.set(grant, rule);
  }
  return rules;
}

/** Nevner linjens egen tekst steking? Brukes til å finne annet stekefett i samme oppskrift. */
const mentionsFrying = (line: RecipeIssueRecipe["ingredients"][number]): boolean =>
  [line.note ?? "", ...(line.sourceLines ?? [])].some((item) =>
    /(?<!\p{L})(?:stek|fry(?!s)|frie)/iu.test(item),
  );

/** Nevner linjens egen tekst steking i ovn? */
const mentionsOven = (line: RecipeIssueRecipe["ingredients"][number]): boolean =>
  [line.note ?? "", ...(line.sourceLines ?? [])].some((item) =>
    /(?<!\p{L})(?:ovn|oven|roast|bak(?:e[ds]?|ing|t)(?!\p{L}))/iu.test(item),
  );

/**
 * De andre linjene i oppskriften som er smør eller olje reglene gjelder for. Fett som er blandet i paneringen,
 * er ikke med: kilden oppgir mengden, og det er en del av maten som stekes (#919).
 */
async function otherFatLines(
  ports: AgentApiPorts,
  taskKind: AgentTask["kind"],
  recipe: RecipeIssueRecipe,
  line: RecipeIssueRecipe["ingredients"][number],
): Promise<RecipeIssueRecipe["ingredients"]> {
  const found: RecipeIssueRecipe["ingredients"] = [];
  for (const other of recipe.ingredients) {
    if (other.position === line.position || isMixedIntoCoating(other.coating)) continue;
    if ((await cookingFatRules(ports, other.ingredientId, taskKind)).size > 0) found.push(other);
  }
  return found;
}

/**
 * Olje som dryppes over en ferdig rett, etter regel (ADR 0184 pkt. 17): en fast mengde per porsjon. Endres et
 * anslått antall porsjoner senere, regnes mengden om (`gramPerServing`).
 */
async function deriveDishOil(
  fail: TaskHelpers["fail"],
  ports: AgentApiPorts,
  taskKind: AgentTask["kind"],
  recipe: RecipeIssueRecipe,
  line: RecipeIssueRecipe["ingredients"][number],
  rule: RuleRef,
  expectGrams: (rule: RuleRef, grams: number, how: string) => ActionResult | null,
): Promise<
  ActionResult | { rule: RuleRef; derived: DerivedQuantity; linePayload: Record<string, unknown> }
> {
  if (hasUndecidedServings(recipe)) return fail("reference_unsettled", SERVINGS_UNDECIDED_MESSAGE);
  const { servings } = recipe;
  const gramPerServing = DISH_OIL_GRAMS_PER_SERVING;
  const grams = gramsForServings(gramPerServing, servings);
  const otherFats = (await otherFatLines(ports, taskKind, recipe, line)).map(({ name }) => name);
  const how = `${servings} porsjoner × ${gramPerServing} g olje${otherFats.length > 0 ? `. Oppskriften har også ${otherFats.map((name) => `«${name}»`).join(", ")}: les stegene, og gi fra deg oppgaven (blocked) hvis noe av det også dryppes over retten, for tallet gjelder all oljen som dryppes over` : ""}`;
  return (
    expectGrams(rule, grams, how) ?? {
      rule,
      derived: {
        method: "cooking_fat_estimate",
        use: "dish_drizzle",
        grams,
        gramPerServing,
        servings,
        citation: DISH_OIL_BASIS,
        otherFats,
      },
      linePayload: { gramPerServing, note: estimatedQuantityNote(line.note) },
    }
  );
}

/**
 * Hvor stor del av hver panert linje som fester seg (#869), etter linjens posisjon. Samme regel som næringen
 * bruker. `null` når det ikke kan regnes ut. Linjer som ikke er panering, er ikke med.
 */
async function adheringShares(
  ports: AgentApiPorts,
  recipe: RecipeIssueRecipe,
  gramsOf: (item: RecipeIssueRecipe["ingredients"][number]) => Promise<number | null>,
): Promise<Map<number, number | null>> {
  const lines = recipe.ingredients.filter(({ coating }) => coating !== undefined);
  if (!lines.some(({ coating }) => isCoatingRole(coating))) return new Map();
  const rows = await ports.content.listIngredients();
  const fractions = coatingFractions(
    await Promise.all(
      lines.map(async (item) => {
        const row = findIngredient(ports, rows, item.ingredientId);
        return {
          role: item.coating!,
          // En ukjent vare kan være fisk, så da er andelen ukjent.
          grams:
            item.coating === "coated" && row === undefined
              ? undefined
              : ((await gramsOf(item)) ?? undefined),
          isFish: row === undefined || isFishForCoating(row),
        };
      }),
    ),
  );
  return new Map(
    lines.flatMap(({ position }, index) => {
      const fraction = fractions[index];
      return fraction === undefined ? [] : [[position, fraction] as const];
    }),
  );
}

/**
 * Smør eller olje til steking i panne eller ovn, eller på brød, etter regel (ADR 0184 pkt. 13, 16 og 18).
 * Agenten har lest hva fettet brukes til og hvilke linjer det gjelder. Koden regner ut mengden fra linjenes kildebelagte vekt,
 * eller fra antall brødskiver, og setter notatet leseren ser.
 */
async function deriveCookingFat(
  fail: TaskHelpers["fail"],
  ports: AgentApiPorts,
  port: RecipeIssuePort,
  taskKind: AgentTask["kind"],
  issue: RecipeIssueView,
  recipe: RecipeIssueRecipe,
  line: RecipeIssueRecipe["ingredients"][number],
  rule: RuleRef,
  cookingFat: { use: Exclude<CookingFatUse, "dish_drizzle">; positions: number[] },
  expectGrams: (rule: RuleRef, grams: number, how: string) => ActionResult | null,
): Promise<
  ActionResult | { rule: RuleRef; derived: DerivedQuantity; linePayload: Record<string, unknown> }
> {
  const { use } = cookingFat;
  const ruleRef = { id: rule.id, title: rule.title, answer: rule.answer };
  const positions = new Set(cookingFat.positions);
  const used = recipe.ingredients.filter((item) => positions.has(item.position));
  if (
    positions.size === 0 ||
    used.length !== positions.size ||
    used.some((item) => item.position === line.position || item.optional)
  ) {
    return fail(
      "invalid",
      "cookingFat.positions må være andre linjer i oppskriften som ikke er valgfrie (de regnes ikke med i skårene).",
    );
  }
  const lineIssues = (await port.openLineIssues?.(issue.candidateId)) ?? [];
  const acceptedNow = new Set(
    lineIssues
      .filter(({ decidedAction }) => decidedAction === "accept_unspecified")
      .map(({ linePosition }) => linePosition),
  );
  // En linje som er godkjent uten mengde (sitronsaft), kan ikke telles med, og gjør ikke fettet ukjent.
  const acceptedWithoutQuantity = (item: RecipeIssueRecipe["ingredients"][number]) =>
    item.unspecifiedQuantity &&
    (item.unspecifiedAccepted === true || acceptedNow.has(item.position));
  const weighed = used.filter((item) => !acceptedWithoutQuantity(item));
  // Fettet ligger utenpå paneringen, så den hører med når maten er panert.
  const forgotten = used.some(({ coating }) => coating === "coated")
    ? recipe.ingredients.filter(
        (item) =>
          isCoatingRole(item.coating) &&
          !acceptedWithoutQuantity(item) &&
          !positions.has(item.position),
      )
    : [];
  if (forgotten.length > 0) {
    return fail(
      "invalid",
      `${COATED_FOOD_RULE} Legg til ${forgotten.map(({ name, position }) => `«${name}» (${position})`).join(", ")}.`,
    );
  }
  // Er det ikke avgjort hva som er panering, vet vi ikke hvor mye av den som blir med maten.
  // Det samme gjelder ris og pasta som kan være målt før eller etter koking.
  const undecidedWeight = lineIssues.filter(({ kind }) =>
    ["uncertain_coating", "uncertain_cooked_amount"].includes(kind),
  );
  const optional = recipe.ingredients.filter((item) => item.optional);
  // En valgfri linje kan bli en fast del av retten, og da ville fettet blitt regnet fra for lite mat.
  const dependsOnPositions = [
    ...new Set([
      ...[...weighed, ...optional].map((item) => item.position),
      ...undecidedWeight.map(({ linePosition }) => linePosition),
    ]),
  ].filter((position) => position !== line.position);
  const unsettled = await referenceLineUnsettled(
    port,
    issue.candidateId,
    dependsOnPositions,
    issue.issueId,
  );
  if (unsettled) return fail("reference_unsettled", unsettled);

  const linePayload = { note: estimatedQuantityNote(line.note) };
  const facts = (item: RecipeIssueRecipe["ingredients"][number]) =>
    port.portionMassFacts ? port.portionMassFacts(item) : Promise.resolve(null);

  if (use === "bread_spread") {
    const fatFacts = await facts(line);
    const gramPerSlice = fatFacts?.gramPerBreadSlice;
    const slices = used.map((item) =>
      item.displayUnit === "stk" && item.countedUnit === "skive" ? item.displayQuantity : null,
    );
    if (gramPerSlice === undefined || slices.some((count) => count === null)) {
      return fail(
        "quantity_not_in_source",
        `${gramPerSlice === undefined ? `Matvaretabellen har ikke noe mål per brødskive for «${line.name}»` : "Linjene som smøres, må være brød med et antall skiver"}, så mengden kan ikke regnes ut. Gi fra deg oppgaven med release_task (blocked) og forklar.`,
      );
    }
    const count = slices.reduce<number>((sum, item) => sum + (item ?? 0), 0);
    const grams = Math.round(count * gramPerSlice);
    const how = `${count} brødskiver × ${gramPerSlice} g; Matvaretabellen, «${fatFacts?.sourceFoodName}», pr brødskive`;
    return (
      expectGrams(ruleRef, grams, how) ?? {
        rule: ruleRef,
        derived: {
          method: "cooking_fat_estimate",
          use,
          grams,
          slices: count,
          gramPerSlice,
          usedOn: used.map(({ position, name }) => ({ position, name })),
          dependsOnPositions,
        },
        linePayload,
      }
    );
  }

  // Tallene gjelder alt fettet maten tar opp. To slags stekefett ville blitt regnet dobbelt. Står bruken
  // bare i stegene, kan ikke koden lese den; da får agenten og kontrolløren fettet navngitt.
  const otherFats: string[] = [];
  for (const other of await otherFatLines(ports, taskKind, recipe, line)) {
    const sameUse =
      use === "oven_baking"
        ? mentionsOven(other)
        : use !== "bread_drizzle" && mentionsFrying(other);
    if (sameUse) {
      return fail(
        "quantity_not_in_source",
        `«${other.name}» er også fett til steking i denne oppskriften, og tallet gjelder alt stekefettet samlet. Gi fra deg oppgaven med release_task (blocked) og forklar.`,
      );
    }
    otherFats.push(other.name);
  }
  const counted: Array<{ position: number; name: string; grams: number }> = [];
  const missing: string[] = [];
  const statedGrams = async (item: RecipeIssueRecipe["ingredients"][number]) =>
    lineGrams(item, await facts(item));
  const adhering = await adheringShares(ports, recipe, statedGrams);
  for (const item of weighed) {
    const stated = await statedGrams(item);
    const share = adhering.has(item.position) ? adhering.get(item.position)! : 1;
    const grams = stated === null || share === null ? null : stated * share;
    if (grams === null) missing.push(`«${item.name}»`);
    else counted.push({ position: item.position, name: item.name, grams: Math.round(grams) });
  }
  if (missing.length > 0) {
    return fail(
      "quantity_not_in_source",
      `Koden finner ingen kildebelagt vekt for ${missing.join(", ")}, så fettet kan ikke regnes ut. Gi fra deg oppgaven med release_task (blocked) og forklar.`,
    );
  }
  const notCounted = recipe.ingredients
    .filter((item) => item.position !== line.position && !weighed.includes(item))
    .map((item) => item.name);
  const countedGrams = counted.reduce((sum, item) => sum + item.grams, 0);
  if (use === "bread_drizzle") {
    const notBread = used.filter((item) => !isBread(item.name)).map((item) => `«${item.name}»`);
    const grams = notBread.length > 0 ? null : breadOilGrams(countedGrams);
    if (grams === null) {
      return fail(
        "quantity_not_in_source",
        `Regelen gjelder bare olje som helles over brød${notBread.length > 0 ? `, og ${notBread.join(", ")} er ikke brød` : ", og brødet veier for lite"}. Gi fra deg oppgaven med release_task (blocked) og forklar.`,
      );
    }
    const how = `${countedGrams} g brød × ${BREAD_OIL_PER_100_G} g olje per 100 g${otherFats.length > 0 ? `. Oppskriften har også ${otherFats.map((name) => `«${name}»`).join(", ")}: les stegene, og gi fra deg oppgaven (blocked) hvis noe av det også går på brødet, for tallet gjelder alt fettet på brødet samlet` : ""}`;
    return (
      expectGrams(ruleRef, grams, how) ?? {
        rule: ruleRef,
        derived: {
          method: "cooking_fat_estimate",
          use,
          grams,
          oilPer100GramBread: BREAD_OIL_PER_100_G,
          citation: BREAD_OIL_CITATION,
          breadGrams: countedGrams,
          usedOn: counted,
          otherFats,
          notCounted,
          dependsOnPositions,
        },
        linePayload,
      }
    );
  }
  const slug = findIngredient(
    ports,
    await ports.content.listIngredients(),
    line.ingredientId,
  )?.slug;
  const nutrition = await ports.gaps?.currentNutrition?.({
    id: line.ingredientId,
    slug: slug ?? "",
  });
  const fatPer100Gram =
    nutrition && "values" in nutrition
      ? nutrition.values.find((item) => item.unit === "g_fat" && item.basis === "per_100g")?.value
      : undefined;
  const friedGrams = countedGrams;
  const grams = fatPer100Gram === undefined ? null : fryingFatGrams(use, friedGrams, fatPer100Gram);
  if (grams === null) {
    return fail(
      "quantity_not_in_source",
      `Koden kan ikke regne ut stekefettet: ${fatPer100Gram === undefined ? `fettinnholdet i «${line.name}» er ukjent` : "det som stekes, veier for lite"}. Gi fra deg oppgaven med release_task (blocked) og forklar.`,
    );
  }
  const fatPer100GramFried = FAT_UPTAKE_PER_100_G[use];
  const how = `${friedGrams} g som stekes × ${fatPer100GramFried} g fett per 100 g, delt på ${fatPer100Gram} % fett i «${line.name}»${otherFats.length > 0 ? `. Oppskriften har også ${otherFats.map((name) => `«${name}»`).join(", ")}: les stegene, og gi fra deg oppgaven (blocked) hvis noe av det går ${use === "oven_baking" ? "på den samme maten i ovnen" : "i samme panne"}, for tallet gjelder alt stekefettet samlet` : ""}`;
  return (
    expectGrams(ruleRef, grams, how) ?? {
      rule: ruleRef,
      derived: {
        method: "cooking_fat_estimate",
        use,
        grams,
        fatPer100GramFried,
        citation: FAT_UPTAKE_CITATION[use],
        fatPer100Gram,
        friedGrams,
        usedOn: counted,
        otherFats,
        notCounted,
        dependsOnPositions,
      },
      linePayload,
    }
  );
}

/** Regelen som lar koden regne bare det som fester seg på fisken, eller hvorfor den ikke gjelder. */
async function fishCoatingRule(
  ports: AgentApiPorts,
  taskKind: AgentTask["kind"],
  ingredientIds: readonly string[],
): Promise<{ rule: RuleRef } | { missing: "ingredient" | "fish" | "rule" }> {
  const rows = await ports.content.listIngredients();
  const coated = ingredientIds.map((id) => findIngredient(ports, rows, id));
  const known = coated.filter((row) => row !== undefined);
  if (known.length < coated.length) return { missing: "ingredient" };
  if (known.length === 0 || !known.every(isFishForCoating)) return { missing: "fish" };
  const rules: RuleRef[] = [];
  for (const row of known) {
    const id = ingredientIdFor(ports, row);
    const [rule] = await decidedRulesGranting(ports, "coating_adherence", id, taskKind);
    if (!rule) return { missing: "rule" };
    rules.push({ id: rule.id, title: rule.title, answer: rule.answer });
  }
  return { rule: rules[0]! };
}

const NO_COATING_RULE_MESSAGE =
  'Ingen avgjort regel gir lov til å regne bare det som fester seg for denne maten. Still spørsmålet med raise_clarification med et svarvalg som har grants: ["coating_adherence"], og gi fra deg oppgaven med release_task (blocked).';
const UNKNOWN_COATED_FOOD_MESSAGE =
  "Maten som paneres, er ikke i databasen ennå, så koden vet ikke om den er fisk. Gi fra deg oppgaven med release_task (blocked).";

/**
 * Mel eller strø uten mengde, som fisk vendes i (#1125, ADR 20261228-v9z5). Kilden oppgir ikke mengden, så linjen får
 * det som fester seg, og prisen regnes av det samme. Agenten oppgir bare linjene med fisken.
 */
async function deriveCoating(
  fail: TaskHelpers["fail"],
  ports: AgentApiPorts,
  port: RecipeIssuePort,
  taskKind: AgentTask["kind"],
  issue: RecipeIssueView,
  recipe: RecipeIssueRecipe,
  line: RecipeIssueRecipe["ingredients"][number],
  { positions, overFlour: flourUnder }: CoatedFish,
  expectGrams: (rule: RuleRef, grams: number, how: string) => ActionResult | null,
): Promise<
  ActionResult | { rule: RuleRef; derived: DerivedQuantity; linePayload: Record<string, unknown> }
> {
  const overFlour = flourUnder === true;
  const material = coatingMaterial(line.name);
  if (material === null || (overFlour && material !== "crumb")) {
    return fail(
      "invalid_input",
      `coatedFish gjelder bare mel og strø uten mengde, og overFlour bare strø. «${line.name}» er ${material === null ? "ingen av delene" : "mel"}.`,
    );
  }
  const fish = recipe.ingredients.filter((item) => positions.includes(item.position));
  if (
    fish.length !== new Set(positions).size ||
    fish.some((item) => item.position === line.position || item.optional)
  ) {
    return fail(
      "invalid_input",
      "coatedFish.positions må være andre linjer i oppskriften som ikke er valgfrie: fisken som vendes i melet eller strøet.",
    );
  }
  const found = await fishCoatingRule(
    ports,
    taskKind,
    fish.map(({ ingredientId }) => ingredientId),
  );
  if ("missing" in found) {
    return found.missing === "ingredient"
      ? fail("unknown_ingredient", UNKNOWN_COATED_FOOD_MESSAGE)
      : found.missing === "rule"
        ? fail("no_rule", NO_COATING_RULE_MESSAGE)
        : fail(
            "quantity_not_in_source",
            "Vi har bare kilde for hvor mye mel og strø som fester seg på fisk. For annen mat kan ikke koden regne ut mengden. Gi fra deg oppgaven med release_task (blocked) og forklar.",
          );
  }
  const dependsOnPositions = fish.map(({ position }) => position);
  const unsettled = await referenceLineUnsettled(
    port,
    issue.candidateId,
    dependsOnPositions,
    issue.issueId,
  );
  if (unsettled) return fail("reference_unsettled", unsettled);
  const coated: Array<{ position: number; name: string; grams: number | null }> = [];
  for (const item of fish) {
    const grams = lineGrams(item, (await port.portionMassFacts?.(item)) ?? null);
    coated.push({ position: item.position, name: item.name, grams });
  }
  const isWeighed = coated.every(({ grams }) => grams !== null);
  const fishGrams = coated.reduce((sum, { grams }) => sum + (grams ?? 0), 0);
  const layer = overFlour ? "crumbOverFlour" : material;
  const grams = isWeighed ? adheringCoatingGrams(layer, fishGrams) : null;
  if (grams === null) {
    return fail(
      "quantity_not_in_source",
      "Koden finner ingen kildebelagt vekt for fisken, så det som fester seg, kan ikke regnes ut. Gi fra deg oppgaven med release_task (blocked) og forklar.",
    );
  }
  const gramsPer100gFish = FISH_COATING_ADHERENCE[layer] * 100;
  const how = `${Math.round(fishGrams)} g fisk × ${gramsPer100gFish} g per 100 g`;
  return (
    expectGrams(found.rule, grams, how) ?? {
      rule: found.rule,
      derived: {
        method: "coating_adherence",
        grams,
        gramsPer100gFish,
        ...(material === "crumb" ? { overFlour } : {}),
        coated,
        citation: FISH_COATING_ADHERENCE.citation,
        dependsOnPositions,
      },
      linePayload: { note: estimatedQuantityNote(line.note) },
    }
  );
}

/**
 * Mengde som ikke står i teksten, men som koden kan regne ut etter en avgjort regel (ADR 0184 pkt. 8–9):
 * standardporsjon fra kilden, eller en relativ mengde («¾ av tomatens vekt») fra en annen linjes
 * kildebelagte vekt. Forslaget må være nøyaktig kodens tall i gram. Ellers avvises det.
 */
async function deriveQuantity(
  fail: TaskHelpers["fail"],
  ports: AgentApiPorts,
  port: RecipeIssuePort,
  taskKind: AgentTask["kind"],
  issue: RecipeIssueView,
  recipe: RecipeIssueRecipe,
  line: RecipeIssueRecipe["ingredients"][number] | undefined,
  proposal: Pick<
    Extract<ResolutionFields, { action: "set_quantity" }>,
    "displayQuantity" | "displayUnit" | "note" | "cookingFat" | "coatedFish" | "relativeToPosition"
  >,
): Promise<
  ActionResult | { rule: RuleRef; derived: DerivedQuantity; linePayload?: Record<string, unknown> }
> {
  if (!line || !port.portionMassFacts) return fail("quantity_not_in_source", NOT_IN_SOURCE_MESSAGE);
  const expectGrams = (rule: RuleRef, grams: number, how: string) =>
    proposal.displayUnit === "g" && proposal.displayQuantity === grams
      ? null
      : fail(
          "not_derived_quantity",
          `Regelen «${rule.title}» gir lov til at koden regner ut mengden: ${grams} g (${how}). Oppgi displayQuantity ${grams} og displayUnit g.`,
        );

  if (proposal.relativeToPosition !== undefined) {
    const [rule] = await decidedRulesGranting(
      ports,
      "relative_quantity",
      line.ingredientId,
      taskKind,
    );
    // Andelen OG linjen den viser til bestemmes av koden fra linjens egen tekst; agentens valg av linje
    // må stemme med den (prinsipp 9).
    const found = relativeQuantityReference(
      lineTexts(issue, recipe).join(" \n "),
      recipe.ingredients.filter((item) => item.position !== line.position),
    );
    const reference = found
      ? recipe.ingredients.find((item) => item.position === found.position)
      : undefined;
    if (!rule || !found || !reference || reference.position !== proposal.relativeToPosition) {
      return fail(
        "quantity_not_in_source",
        "En relativ mengde krever en avgjort regel som gir lov (grants relative_quantity), én andel mellom 0 og 1 foran «av» i linjens tekst, fulgt av navnet på nøyaktig én annen linje (f.eks. «¾ av tomatens vekt»), og relativeToPosition = den linjen. " +
          NOT_IN_SOURCE_MESSAGE,
      );
    }
    const { factor } = found;
    const unsettled = await referenceLineUnsettled(
      port,
      issue.candidateId,
      [reference.position],
      issue.issueId,
    );
    if (unsettled) return fail("reference_unsettled", unsettled);
    const facts = await port.portionMassFacts(reference);
    const referenceGrams = lineGrams(reference, facts);
    if (referenceGrams === null) {
      return fail(
        "quantity_not_in_source",
        `Koden finner ingen kildebelagt vekt for «${reference.name}» (${reference.displayQuantity ?? "uten mengde"} ${reference.displayUnit ?? ""}), så den relative mengden kan ikke regnes ut. Gi fra deg oppgaven med release_task (blocked).`,
      );
    }
    const grams = Math.round(referenceGrams * factor);
    const ruleRef = { id: rule.id, title: rule.title, answer: rule.answer };
    const wrong = expectGrams(
      ruleRef,
      grams,
      `${factor} × ${Math.round(referenceGrams)} g for «${reference.name}»${facts ? `, vekt fra «${facts.sourceFoodName}»` : ""}`,
    );
    if (wrong) return wrong;
    return {
      rule: ruleRef,
      derived: {
        method: "relative_quantity",
        grams,
        factor,
        relativeToPosition: reference.position,
        dependsOnPositions: [reference.position],
        referenceName: reference.name,
        referenceGrams: Math.round(referenceGrams),
        ...(facts ? { sourceFoodName: facts.sourceFoodName } : {}),
      },
    };
  }

  // Kildens egen mengde går foran et utregnet opptak og en standardporsjon.
  const lostSourceLine = lostSourceLineFor(recipe, line);
  if (lostSourceLine !== undefined) {
    return fail("source_states_quantity", lostQuantityMessage(lostSourceLine));
  }

  if (proposal.coatedFish) {
    const { coatedFish } = proposal;
    return deriveCoating(fail, ports, port, taskKind, issue, recipe, line, coatedFish, expectGrams);
  }

  const deepFried = mentionsDeepFrying([...lineTexts(issue, recipe), ...(line.sourceLines ?? [])]);
  if (deepFried) {
    const [fryingRule] = await decidedRulesGranting(
      ports,
      "frying_oil_uptake",
      line.ingredientId,
      taskKind,
    );
    if (fryingRule)
      return deriveFryingOil(fail, ports, port, issue, recipe, line, fryingRule, expectGrams);
  } else {
    const fatRules = await cookingFatRules(ports, line.ingredientId, taskKind);
    const { cookingFat } = proposal;
    if (cookingFat?.use === "oven_baking" && !fatRules.has("oven_fat_estimate")) {
      return fail(
        "no_rule",
        'Ingen avgjort regel gir lov til å regne ut fett på mat som stekes i ovnen. Still spørsmålet med raise_clarification med et svarvalg som har grants: ["oven_fat_estimate"], og gi fra deg oppgaven med release_task (blocked).',
      );
    }
    if (fatRules.size > 0) {
      const fatRule = cookingFat && fatRules.get(cookingFatGrant(cookingFat.use));
      if (!cookingFat || !fatRule) return fail("quantity_not_in_source", COOKING_FAT_HINT);
      // Tallene gjelder fett maten tar opp. Bare en del av paneringen fester seg, så fettet ville blitt for lite.
      if (isMixedIntoCoating(line.coating)) {
        return fail(
          "quantity_not_in_source",
          "Fettet er blandet i paneringen, og reglene for stekefett gjelder ikke det. Gi fra deg oppgaven med release_task (blocked) og forklar.",
        );
      }
      const { use, positions } = cookingFat;
      if (use === "dish_drizzle") {
        const ruleRef = { id: fatRule.id, title: fatRule.title, answer: fatRule.answer };
        return deriveDishOil(fail, ports, taskKind, recipe, line, ruleRef, expectGrams);
      }
      return deriveCookingFat(
        fail,
        ports,
        port,
        taskKind,
        issue,
        recipe,
        line,
        fatRule,
        { use, positions },
        expectGrams,
      );
    }
  }

  // Regelen gjelder tilbehør. Det som går i selve retten, trenger en mengde fra kilden (#978).
  const alongside = isServedAlongside(
    line.name,
    [...lineTexts(issue, recipe), ...(line.sourceLines ?? [])],
    recipe.steps,
  );
  const side = await deriveSidePortion(
    fail,
    ports,
    taskKind,
    recipe,
    line,
    proposal,
    alongside,
    expectGrams,
  );
  if (side) return side;
  const [rule] = alongside
    ? await decidedRulesGranting(ports, "standard_portion", line.ingredientId, taskKind)
    : [];
  const facts = rule ? await port.portionMassFacts(line) : null;
  // Mengden er antall porsjoner × porsjonsvekt, så antallet må være avgjort først (#674).
  if (rule && hasUndecidedServings(recipe)) {
    return fail("reference_unsettled", SERVINGS_UNDECIDED_MESSAGE);
  }
  const portion = standardServingPortion(facts, recipe.servings);
  if (!rule || !facts || !portion) {
    const hint =
      coatingMaterial(line.name) === null
        ? ""
        : " Er det mel eller strø som fisk vendes i, legger du ved coatedFish: { positions: linjene med fisken }, så regner koden ut det som fester seg.";
    return fail("quantity_not_in_source", NOT_IN_SOURCE_MESSAGE + hint);
  }
  const ruleRef = { id: rule.id, title: rule.title, answer: rule.answer };
  const { foodName, borrowed, ...amounts } = portion;
  const sourceFoodName = foodName ?? facts.sourceFoodName;
  const wrong = expectGrams(
    ruleRef,
    portion.grams,
    `${recipe.servings} porsjoner × 1 ${portion.unitLabel} à ${portion.gramPerServing} g fra Matvaretabellen, «${sourceFoodName}»${borrowed ? " (lånt vekt)" : ""}`,
  );
  if (wrong) return wrong;
  return {
    rule: ruleRef,
    derived: {
      method: "standard_portion",
      ...amounts,
      sourceFoodName,
      ...(borrowed ? { borrowedWeight: true } : {}),
    },
    linePayload: {
      gramPerServing: portion.gramPerServing,
      note: standardPortionNote(proposal.note ?? line.note, sourceFoodName, borrowed),
    },
  };
}

/**
 * Tilbehør uten mengde med en avgjort porsjon per person (salat, kokebanan, svarte bønner; ADR 0184 pkt. 19–20).
 * Følger antallet porsjoner som en standardporsjon. `null` når varen ikke har en slik porsjon, når den ikke
 * serveres ved siden av retten, eller når ingen regel gir lov.
 */
async function deriveSidePortion(
  fail: TaskHelpers["fail"],
  ports: AgentApiPorts,
  taskKind: AgentTask["kind"],
  recipe: RecipeIssueRecipe,
  line: RecipeIssueRecipe["ingredients"][number],
  proposal: { note?: string | undefined },
  servedAlongside: boolean,
  expectGrams: (rule: RuleRef, grams: number, how: string) => ActionResult | null,
): Promise<
  | ActionResult
  | { rule: RuleRef; derived: DerivedQuantity; linePayload: Record<string, unknown> }
  | null
> {
  const side = sidePortionFor(line.name);
  if (!side || (side.needsServingText && !servedAlongside)) return null;
  const [rule] = await decidedRulesGranting(ports, side.grant, line.ingredientId, taskKind);
  if (!rule) return null;
  const note = proposal.note ?? line.note;
  if (mentionsDecoration([line.note ?? "", note ?? "", ...(line.sourceLines ?? [])])) {
    return fail(
      "quantity_not_in_source",
      `«${line.name}» er til pynt, og regelen gjelder tilbehør. Gi fra deg oppgaven med release_task (blocked) og forklar.`,
    );
  }
  if (hasUndecidedServings(recipe)) return fail("reference_unsettled", SERVINGS_UNDECIDED_MESSAGE);
  const { grant, gramPerServing, sourceId, citation } = side;
  const grams = gramsForServings(gramPerServing, recipe.servings);
  const ruleRef = { id: rule.id, title: rule.title, answer: rule.answer };
  return (
    expectGrams(
      ruleRef,
      grams,
      `${recipe.servings} porsjoner × ${gramPerServing} g «${line.name}». Gjelder det som spises ved siden av retten, ikke det som er en del av den`,
    ) ?? {
      rule: ruleRef,
      derived: {
        method: grant,
        grams,
        gramPerServing,
        servings: recipe.servings,
        sourceId,
        citation,
      },
      linePayload: { gramPerServing, note: sidePortionNote(side, note) },
    }
  );
}

const PACKAGE_WEIGHT_GAP_TEXT: Record<PackageWeightGap, string> = {
  missing_price:
    "Ingrediensen har ingen butikkpris ennå, så det finnes ingen vare å hente vekten fra. Fyll prishullet først, og ta oppgaven etterpå.",
  missing_density:
    "Varen selges i volum, og ingrediensen har ingen kildebelagt tetthet. Da kan vekten ikke regnes ut.",
  sold_by_piece: "Varen prisen bygger på, selges i stykk, så pakken har ingen vekt å hente.",
  multipack:
    "Varen prisen bygger på, er en flerpakning, og koden vet ikke hvor mye det er i hver pakke. Velg en vare som selges enkeltvis for prisen, og ta oppgaven etterpå.",
  unknown_edible_share:
    "Vi vet ikke hvor mye av varen som kan spises (skall, stein, skrell). Oppdater prisen med om varen er hel eller renset, og ta oppgaven etterpå.",
};

/** Kildens ord om linjen: kildelinjene, notatet og problemets kontekst. */
const sourceTextsFor = (
  issue: RecipeIssueView,
  recipe: RecipeIssueRecipe,
  line: RecipeIssueRecipe["ingredients"][number],
): string[] => [...(line.sourceLines ?? []), ...lineTexts(issue, recipe)];

/** Avslaget når kilden selv oppgir vekt eller volum. Den går foran vekten koden ellers henter. */
function statedAmountRefusal(
  fail: TaskHelpers["fail"],
  sourceTexts: string[],
  insteadOf: string,
): ActionResult | null {
  const stated = sourceTexts.find(statesMassOrVolume);
  return stated === undefined
    ? null
    : fail(
        "source_states_quantity",
        `Kilden oppgir selv vekt eller volum («${stated}»). Foreslå den mengden i stedet for ${insteadOf}.`,
      );
}

/**
 * «1 pakke» uten vekt i kilden får vekten av en vanlig norsk pakke når en avgjort regel gir lov (ADR 0184
 * pkt. 12). Agenten foreslår linjens mengde uendret; koden henter vekten fra butikkvaren og setter
 * notatet leseren ser. `null` når dette ikke er en slik linje, eller ingen regel gir lov.
 */
async function derivePackageWeight(
  fail: TaskHelpers["fail"],
  ports: AgentApiPorts,
  port: RecipeIssuePort,
  taskKind: AgentTask["kind"],
  issue: RecipeIssueView,
  recipe: RecipeIssueRecipe,
  line: RecipeIssueRecipe["ingredients"][number] | undefined,
  proposal: ResolutionFields,
): Promise<
  | ActionResult
  | { rule: RuleRef; derived: DerivedQuantity; linePayload: Record<string, unknown> }
  | null
> {
  if (proposal.action !== "set_quantity" || !line) return null;
  const { wholeItem } = proposal;
  const countedUnit = line.countedUnit ?? wholeItem?.countedUnit;
  const grant = packageWeightGrant(countedUnit);
  if (!countedUnit || !grant) return null;
  if (
    line.displayQuantity === null ||
    proposal.displayUnit !== line.displayUnit ||
    proposal.displayQuantity !== line.displayQuantity
  ) {
    return null;
  }
  const [rule] = await decidedRulesGranting(ports, grant, line.ingredientId, taskKind);
  if (!rule) return null;
  const sourceTexts = sourceTextsFor(issue, recipe, line);
  const refusal = statedAmountRefusal(fail, sourceTexts, "en vanlig norsk pakke");
  if (refusal) return refusal;
  if (wholeItem) {
    if (grant !== "whole_item_weight") {
      return fail(
        "whole_item_not_applicable",
        `wholeItem gjelder bare hele salgsenheter (${WholeItemUnit.options.join(", ")}). For «${countedUnit}» hentes vekten fra varen prisen bygger på.`,
      );
    }
    if (
      wholeItem.countedUnit !== undefined &&
      (wholeItem.countedUnit !== countedUnit ||
        !wholeItemsCountedInText(wholeItem.countedUnit, line.displayQuantity, sourceTexts))
    ) {
      return fail(
        "unit_not_in_source",
        `Kilden sier ikke at antallet teller hele «${wholeItem.countedUnit}» (skiver, biter og andre mål teller ikke).`,
      );
    }
  }
  const request: PackageWeightRequest = {
    ingredientId: line.ingredientId,
    countedUnit,
    ...(wholeItem?.lookupKey !== undefined ? { lookupKey: wholeItem.lookupKey } : {}),
  };
  const found = (await port.packageWeight?.(request)) ?? null;
  if (!found) {
    return fail("unavailable", "Koden fikk ikke lest butikkprisene nå. Prøv igjen senere.");
  }
  if ("invalidLookup" in found) return fail("invalid_lookup", found.invalidLookup);
  const { weight, product } = found;
  if (!weight.ok) {
    return fail("package_weight_unavailable", PACKAGE_WEIGHT_GAP_TEXT[weight.reason]);
  }
  const grams = line.displayQuantity * weight.grams;
  return {
    rule: { id: rule.id, title: rule.title, answer: rule.answer },
    derived: {
      method: "package_weight",
      grams,
      ...request,
      gramsPerPackage: weight.grams,
      weightOf: weight.kind,
      product,
    },
    linePayload: {
      canonicalQuantity: grams,
      canonicalUnit: "g",
      countedUnit,
      note: packageWeightNote(countedUnit, weight, proposal.note ?? line.note),
    },
  };
}

/**
 * Hele kyllingfileter uten vekt i kilden, etter regel (ADR 0184 pkt. 19): antallet står, og koden henter vekten
 * per filet fra matvareraden ingrediensen selv bruker. `null` når linjen ikke teller hele kyllingfileter, raden
 * mangler målet, eller ingen regel gir lov.
 */
async function deriveChickenFilletWeight(
  fail: TaskHelpers["fail"],
  ports: AgentApiPorts,
  port: RecipeIssuePort,
  taskKind: AgentTask["kind"],
  issue: RecipeIssueView,
  recipe: RecipeIssueRecipe,
  line: RecipeIssueRecipe["ingredients"][number] | undefined,
  proposal: ResolutionFields,
): Promise<
  | ActionResult
  | { rule: RuleRef; derived: DerivedQuantity; linePayload: Record<string, unknown> }
  | null
> {
  if (proposal.action !== "set_quantity" || !line || line.displayQuantity === null) return null;
  if (
    proposal.displayUnit !== line.displayUnit ||
    proposal.displayQuantity !== line.displayQuantity ||
    !countsWholeChickenFillets(line)
  ) {
    return null;
  }
  const portion = chickenFilletPortion((await port.portionMassFacts?.(line))?.servingPortion);
  if (!portion) return null;
  const [rule] = await decidedRulesGranting(
    ports,
    "chicken_fillet_weight",
    line.ingredientId,
    taskKind,
  );
  if (!rule) return null;
  const refusal = statedAmountRefusal(
    fail,
    sourceTextsFor(issue, recipe, line),
    "standardvekten av en kyllingfilet",
  );
  if (refusal) return refusal;
  const grams = line.displayQuantity * portion.grams;
  return {
    rule: { id: rule.id, title: rule.title, answer: rule.answer },
    derived: {
      method: "chicken_fillet_weight",
      grams,
      gramsPerFillet: portion.grams,
      sourceFoodName: portion.foodName,
    },
    linePayload: {
      canonicalQuantity: grams,
      canonicalUnit: "g",
      note: chickenFilletNote(portion.grams, proposal.note ?? line.note),
    },
  };
}

/** Er butikkvaren en pakkevekt ble hentet fra, byttet ut eller trukket tilbake siden forslaget? */
async function packageWeightChanged(
  port: RecipeIssuePort,
  derived: Record<string, unknown> | undefined,
): Promise<string | null> {
  if (derived?.method !== "package_weight") return null;
  const now = await port.packageWeight?.({
    ingredientId: String(derived.ingredientId),
    countedUnit: String(derived.countedUnit),
    ...(typeof derived.lookupKey === "string" ? { lookupKey: derived.lookupKey } : {}),
  });
  const before = derived.product as PackageWeightLookup["product"];
  return now &&
    "weight" in now &&
    now.weight.ok &&
    now.weight.grams === derived.gramsPerPackage &&
    // En valgt vare er bundet til koden; navnet kan variere mellom butikkene som selger den.
    (derived.lookupKey !== undefined || now.product?.name === before?.name) &&
    now.product?.ean === before?.ean
    ? null
    : "Butikkvaren vekten ble hentet fra, er endret siden forslaget ble laget.";
}

/** Kildelinjen med en mengde som er falt bort fra oppskriftslinjen, eller `undefined`. */
function lostSourceLineFor(
  recipe: RecipeIssueRecipe,
  line: RecipeIssueRecipe["ingredients"][number] | undefined,
): string | undefined {
  const index = line ? recipe.ingredients.indexOf(line) : -1;
  return index === -1 ? undefined : lostSourceQuantities(recipe.ingredients).get(index);
}

const lostQuantityMessage = (sourceLine: string): string =>
  `${lostSourceQuantityExplanation(sourceLine)} Foreslå set_quantity med kildens mengde: g, ml, ts og ss som de står, cups, oz og lignende regnet om til ml eller g (1 cup = 237 ml, 1 oz = 28 g, 1 lb = 454 g), og antall som stk. Oppgir kilden et intervall («2–3 cups»), regner vi med høyeste verdi (3 cups = 710 ml). Er linjen overflødig, kan remove være riktig.`;

/**
 * Oppskriftens egen tekst for linjen problemet gjelder: mengden linjen har, notatet, tekstverdiene i
 * problemets kontekst (f.eks. notatet pipelinen fant mengden i) og kildelinjen når mengden er tapt. Ikke
 * forklaringen eller agentforslaget, som er skrevet av systemet.
 */
function lineTexts(issue: RecipeIssueView, recipe: RecipeIssueRecipe): string[] {
  const line =
    issue.subject.linePosition === null
      ? undefined
      : recipe.ingredients.find((item) => item.position === issue.subject.linePosition);
  const contextTexts = Object.values(issue.context ?? {}).filter(
    (value): value is string => typeof value === "string",
  );
  const lostSourceLine = lostSourceLineFor(recipe, line);
  const rangeLine = line && rangeSourceLine(recipe.ingredients, recipe.ingredients.indexOf(line));
  const sourceTexts = [
    ...(line?.note ? [line.note] : []),
    ...contextTexts,
    ...(lostSourceLine !== undefined ? [lostSourceLine] : []),
    ...(rangeLine !== undefined ? [rangeLine] : []),
  ];
  // Mengden linjen allerede har (tolket av pipelinen og kryssjekket mot kilden, ADR 0101), f.eks. for
  // en valgfri ingrediens som skal beholdes med samme mengde. Står det et intervall i kilden («1–2 ss»),
  // teller ikke linjens mengde som kilde: da gjelder høyeste verdi i intervallet (#616).
  const current =
    line?.displayQuantity != null &&
    line.displayUnit &&
    !sourceTexts.some((text) => containsQuantityRange(text))
      ? [`${line.displayQuantity} ${line.displayUnit}`]
      : [];
  return [...current, ...sourceTexts];
}

/**
 * Gir løsningen linjen en vekt? En mengde må stå i oppskriftens tekst og kunne regnes om til gram med
 * kildebelagte tall. En ny kjøring hjelper bare når linjen alt har fått vekt. Kan det ikke leses, er
 * svaret nei.
 */
async function givesWeight(
  port: RecipeIssuePort,
  issue: RecipeIssueView,
  recipe: RecipeIssueRecipe,
  line: RecipeIssueRecipe["ingredients"][number] | undefined,
  proposal: ResolutionFields,
): Promise<boolean> {
  if (!line) return false;
  // Forhåndsvisningen avviser en underoppskrift som ikke gir linjen vekt (#758).
  if (proposal.action === "link_subrecipe") return true;
  if (proposal.action === "requeue") {
    const missing = await port.unresolvedWeightPositions?.(issue.candidateId);
    return missing != null && !missing.has(line.position);
  }
  if (
    proposal.action !== "set_quantity" ||
    !quantityFoundInText(lineTexts(issue, recipe), proposal)
  )
    return false;
  const facts = port.portionMassFacts ? await port.portionMassFacts(line) : null;
  return (
    lineGrams(
      {
        displayQuantity: proposal.displayQuantity,
        displayUnit: proposal.displayUnit,
        countedUnit: line.countedUnit,
      },
      facts,
    ) !== null
  );
}

/** Det kontrollen av et forslag la til: regelen som gir lov, mengden koden regnet ut, og felt på linjen. */
interface CheckedResolution {
  grantingRule?: RuleRef;
  derivedQuantity?: DerivedQuantity;
  linePayload?: Record<string, unknown>;
  /** Hele kildelinjen eller trinnet sitatet er hentet fra, til kontrolløren. */
  sourcePassage?: string;
  /** Hvordan den nye mengden følger av kildens ord, til kontrolløren. */
  sourceQuantity?: SourceQuantityBasis;
  /** Den spiselige andelen og hva den gir i gram, til kontrolløren. */
  edibleWeight?: Record<string, unknown>;
  /** Linjene i paneringen, og hvordan koden regner ut det som fester seg, til kontrolløren. */
  coating?: Record<string, unknown>;
}

const BARCODE = /^\d{8,14}$/;

/**
 * Hvor mye av linjens vekt som spises (#868, #910). Andelen leses fra Matvaretabellen, eller fra butikkvaren når
 * vekten er med væsken i boksen, så agenten oppgir aldri et tall. At varen er av samme slag som kilden mener,
 * og at vekten faktisk er med bein, skall eller væske, avgjør kontrolløren.
 */
async function checkEdibleWeight(
  fail: TaskHelpers["fail"],
  port: RecipeIssuePort,
  line: RecipeIssueRecipe["ingredients"][number] | undefined,
  { lookupKey, allEdible, pouredOff }: SetEdibleWeightFields,
): Promise<ActionResult | CheckedResolution> {
  if (line?.cookingWater !== undefined) {
    if (lookupKey !== undefined || (allEdible === undefined) === (pouredOff === undefined)) {
      return fail(
        "invalid_input",
        "Linjen er vann. Oppgi enten pouredOff: true (vannet helles av etter kokingen) eller allEdible: true (vannet blir igjen i retten).",
      );
    }
    const cookingWater: DecidedCookingWater = pouredOff ? "poured_off" : "stays";
    return { linePayload: { cookingWater }, edibleWeight: { cookingWater } };
  }
  if (pouredOff !== undefined) {
    return fail("invalid_input", "pouredOff gjelder bare vann som kan være kokevann.");
  }
  if (line?.canonicalGrams === undefined) {
    return fail("no_weight", "Linjen har ingen vekt i gram, så det er ingenting å regne om.");
  }
  if ((lookupKey === undefined) === (allEdible === undefined)) {
    return fail(
      "invalid_input",
      "Oppgi enten lookupKey (varen andelen hentes fra) eller allEdible: true (vekten er uten bein, skall og væske).",
    );
  }
  const statedGrams = line.canonicalGrams;
  if (lookupKey === undefined) {
    return {
      linePayload: { fraction: 1 },
      edibleWeight: { statedGrams, edibleGrams: statedGrams, allEdible: true },
    };
  }
  if (statesWeightWithLiquid(line)) {
    return checkDrainedWeight(fail, port, statedGrams, lookupKey.trim());
  }
  const foodId = nutritionSnapshotFoodId(lookupKey);
  if (foodId === null) {
    return fail("invalid_lookup", "lookupKey må være «mvt:<matvarekode>», f.eks. «mvt:03.332».");
  }
  const part = ediblePartFor(foodId);
  if (part === undefined || part.fraction === 1) {
    return fail(
      "invalid_lookup",
      part === undefined
        ? `Matvaretabellen oppgir ikke spiselig andel for ${foodId}. Velg en annen matvare; ediblePercent i nutrition_candidates viser andelen.`
        : `${foodId} er en vare der alt spises (100 %), så den sier ingenting om bein eller skall. Velg en matvare med bein eller skall, eller bruk allEdible: true når vekten er uten.`,
    );
  }
  return {
    linePayload: { fraction: part.fraction, foodId },
    edibleWeight: {
      statedGrams,
      edibleGrams: Math.round(statedGrams * part.fraction),
      foodId,
      ediblePercent: Math.round(part.fraction * 100),
      source: `Matvaretabellen, ${part.sourceDescription}`,
    },
  };
}

/** Vekten på linjen er med væsken i boksen (#910): andelen uten væske leses fra en butikkvare. */
async function checkDrainedWeight(
  fail: TaskHelpers["fail"],
  port: RecipeIssuePort,
  statedGrams: number,
  ean: string,
): Promise<ActionResult | CheckedResolution> {
  if (!BARCODE.test(ean)) {
    return fail(
      "invalid_lookup",
      "Vekten er trolig med væsken i boksen. lookupKey må være strekkoden (8–14 sifre) til en vanlig norsk butikkvare av samme slag; finn den med price_candidates.",
    );
  }
  const share = (await port.drainedShare?.(ean)) ?? null;
  if (!share) {
    return fail("unavailable", "Koden fikk ikke lest butikkvaren nå. Prøv igjen senere.");
  }
  if (!share.ok) return fail("invalid_lookup", share.message);
  const { fraction, basis, product } = share;
  return {
    linePayload: { fraction, productEan: product.ean },
    edibleWeight: {
      statedGrams,
      edibleGrams: Math.round(statedGrams * fraction),
      productEan: product.ean,
      ediblePercent: Math.round(fraction * 100),
      source: `Butikkvaren «${product.name}» i Kassalapp, ${
        basis === "stated"
          ? "avrent vekt delt på nettovekten"
          : "andelen produsenten oppgir i ingredienslisten"
      }`,
    },
  };
}

/**
 * Hvilke linjer som er panering (#869). Agenten oppgir bare linjene; koden regner ut hvor mye som fester seg.
 * For fisk finnes det kontrollerte andeler, og de brukes når en avgjort regel gir lov (`coating_adherence`).
 * For annen mat teller alt oppskriften oppgir, og leseren får vite det. At rollene stemmer med trinnene,
 * avgjør kontrolløren.
 */
async function checkCoating(
  fail: TaskHelpers["fail"],
  ports: AgentApiPorts,
  taskKind: AgentTask["kind"],
  issue: RecipeIssueView,
  recipe: RecipeIssueRecipe,
  {
    coated = [],
    flour = [],
    mixedInFlour = [],
    crumbs = [],
    mixedInCrumbs = [],
    notCoating,
  }: SetCoatingFields,
): Promise<ActionResult | CheckedResolution> {
  const withRole = (positions: readonly number[], role: CoatingRole) =>
    positions.map((position) => ({ position, role }));
  const roles = [
    ...withRole(coated, "coated"),
    ...withRole(flour, "flour"),
    ...withRole(mixedInFlour, "flour_mix"),
    ...withRole(crumbs, "crumb"),
    ...withRole(mixedInCrumbs, "crumb_mix"),
    ...(notCoating ? withRole([issue.subject.linePosition ?? 0], "none") : []),
  ];
  const problem = coatingProblem(roles);
  if (problem !== null) return fail("invalid_input", problem);
  const lines = roles.map(({ position, role }) => ({
    role,
    line: recipe.ingredients.find((item) => item.position === position),
  }));
  const assignments = lines.flatMap(({ role, line }) =>
    line ? [{ position: line.position, ingredientId: line.ingredientId, role }] : [],
  );
  if (assignments.length !== roles.length) {
    return fail("invalid_input", "En av linjene finnes ikke. Bruk position fra get_recipe_issue.");
  }
  const linePayload = { assignments };
  if (notCoating) return { linePayload, coating: { notCoating: true } };
  const withoutQuantity = lines.find(
    ({ role, line }) => !isMixedIntoCoating(role) && line?.unspecifiedQuantity,
  );
  if (withoutQuantity) {
    return fail(
      "no_weight",
      `«${withoutQuantity.line?.name}» har ingen mengde, så koden kan ikke regne ut hvor mye som fester seg. Mengden må avgjøres først; gi fra deg oppgaven med release_task (blocked) til den er på plass.`,
    );
  }
  const found = await fishCoatingRule(
    ports,
    taskKind,
    lines.flatMap(({ role, line }) => (role === "coated" && line ? [line.ingredientId] : [])),
  );
  const missing = "missing" in found ? found.missing : null;
  if (missing === "ingredient") return fail("unknown_ingredient", UNKNOWN_COATED_FOOD_MESSAGE);
  const names = lines.map(({ role, line }) => ({
    role,
    position: line!.position,
    name: line!.name,
  }));
  if (missing === "fish") {
    return {
      linePayload,
      coating: {
        lines: names,
        counted: "Alt oppskriften oppgir. Vi har bare kilde for fisk, og leseren får vite det.",
      },
    };
  }
  if ("missing" in found) return fail("no_rule", NO_COATING_RULE_MESSAGE);
  return {
    linePayload,
    grantingRule: found.rule,
    coating: {
      lines: names,
      counted:
        "Det som fester seg, regnet av rå fisk uten bein, og aldri mer enn oppskriften oppgir. Prisen gjelder alt.",
      gramsPer100gFish: {
        flour: FISH_COATING_ADHERENCE.flour * 100,
        crumbs:
          (flour.length > 0
            ? FISH_COATING_ADHERENCE.crumbOverFlour
            : FISH_COATING_ADHERENCE.crumb) * 100,
      },
      source: FISH_COATING_ADHERENCE.citation,
    },
  };
}

/**
 * Retting av et avvik fra kilden (#881). Kildens ord er de Dev har registrert på problemet, så agenten kan
 * ikke velge dem selv. Koden avgjør om tallene følger av ordene, og kontrolløren om teksten gjør det.
 */
function checkCorrection(
  fail: TaskHelpers["fail"],
  issue: RecipeIssueView,
  recipe: RecipeIssueRecipe,
  line: RecipeIssueRecipe["ingredients"][number] | undefined,
  { action: _action, ...correction }: CorrectFromSourceFields,
): ActionResult | CheckedResolution {
  const sourceText = issue.context?.sourceText;
  if (typeof sourceText !== "string") {
    return fail("not_in_source", "Problemet mangler kildens ord. Meld det til Dev i et Issue.");
  }
  const checked = checkSourceCorrection(correction, sourceText, recipe, line);
  if (!checked.ok) return fail("not_in_source", checked.problem);
  return {
    sourcePassage: sourceText,
    ...(checked.quantity ? { sourceQuantity: checked.quantity } : {}),
  };
}

const singleSpaced = (value: string): string => value.trim().replace(/\s+/gu, " ");

/**
 * En ny linje kilden har, men som mangler på listen (#769). Koden finner kildens ord ordrett i
 * ingredienslisten eller trinnene, og mengden må stå der eller regnes ut etter en avgjort regel, med samme
 * regler som for en linje som alt finnes. At ordene faktisk betyr ingrediensen, avgjør kontrolløren.
 */
async function checkAddedIngredient(
  fail: TaskHelpers["fail"],
  ports: AgentApiPorts,
  port: RecipeIssuePort,
  taskKind: AgentTask["kind"],
  issue: RecipeIssueView,
  recipe: RecipeIssueRecipe,
  fields: AddIngredientFields,
): Promise<ActionResult | CheckedResolution> {
  const row = findIngredient(ports, await ports.content.listIngredients(), fields.ingredientId);
  if (!row) return fail("unknown_ingredient", UNKNOWN_INGREDIENT_MESSAGE);
  const ingredientId = ingredientIdFor(ports, row);
  const section = fields.section ?? null;
  if (!recipe.ingredients.some((item) => item.section === section)) {
    const sections = [...new Set(recipe.ingredients.map((item) => item.section ?? "(ingen)"))];
    return fail(
      "unknown_section",
      `Oppskriften har ikke denne delen. Bruk en av: ${sections.join(", ")}.`,
    );
  }
  const same = (id: string) => canonicalIngredientIdFor(ports, id) === ingredientId;
  const existing = recipe.ingredients.find(
    (item) => item.section === section && same(item.ingredientId),
  );
  if (existing) {
    return fail(
      "already_listed",
      `«${existing.name}» står alt på linje ${existing.position} i samme del av oppskriften.`,
    );
  }
  if (recipe.removedIngredientIds?.some(same)) {
    return fail(
      "removed_before",
      "Ingrediensen er tatt ut av oppskriften etter en tidligere vurdering, og legges ikke til igjen her.",
    );
  }
  const [sourceLines, sourceSteps] = await Promise.all([
    port.sourceIngredientLines?.(issue.candidateId) ?? null,
    port.sourceSteps?.(issue.candidateId) ?? null,
  ]);
  if (sourceLines === null || sourceSteps === null) {
    return fail(
      "source_unavailable",
      "Koden fikk ikke lest kildens ingrediensliste og trinn, så den kan ikke sjekke at kilden nevner ingrediensen.",
    );
  }
  const quote = singleSpaced(fields.sourceText);
  const mentions = (passage: string) => singleSpaced(passage).includes(quote);
  const sourceLine = sourceLines.find(mentions);
  const sourcePassage = sourceLine ?? sourceSteps.find(mentions);
  if (sourcePassage === undefined) {
    return fail(
      "not_in_source",
      "Kilden inneholder ikke denne teksten. Skriv kildens ord ordrett, på kildens språk, fra ingredienslisten eller trinnene. Nevner ikke kilden ingrediensen, skal den ikke legges til.",
    );
  }
  const linePayload = {
    ingredientId,
    sourceText: quote,
    ...(sourceLine !== undefined ? { sourceLine } : {}),
  };
  // Linjen slik den blir, uten mengde, så reglene leser den som en linje i oppskriften.
  const position = Math.max(-1, ...recipe.ingredients.map((item) => item.position)) + 1;
  const line: RecipeIssueRecipe["ingredients"][number] = {
    position,
    ingredientId,
    name: row.canonicalName,
    displayQuantity: null,
    displayUnit: null,
    countedUnit: null,
    note: fields.note ?? null,
    optional: false,
    unspecifiedQuantity: true,
    section,
    ...(sourceLine !== undefined ? { sourceLines: [sourceLine] } : {}),
  };
  const withLine = { ...recipe, ingredients: [...recipe.ingredients, line] };
  const lineIssue: RecipeIssueView = {
    ...issue,
    subject: { ...issue.subject, linePosition: position, ingredientName: line.name },
    context: { sourceText: quote },
  };
  const quantityTexts = [quote, ...(sourceLine !== undefined ? [sourceLine] : [])];
  if (quantityFoundInText(quantityTexts, fields)) {
    const counted =
      fields.displayUnit === "stk"
        ? countedUnitCheck(quantityTexts, fields, row.canonicalName)
        : null;
    if (counted?.ok === false) {
      return fail("counted_unit_mismatch", countedUnitMessage(counted.expected));
    }
    return { linePayload, sourcePassage };
  }
  const derived = await deriveQuantity(
    fail,
    ports,
    port,
    taskKind,
    lineIssue,
    withLine,
    line,
    fields,
  );
  if (isActionResult(derived)) return derived;
  return {
    grantingRule: derived.rule,
    derivedQuantity: derived.derived,
    linePayload: { ...derived.linePayload, ...linePayload },
    sourcePassage,
  };
}

const countedUnitMessage = (expected: string[] | null): string =>
  expected === null
    ? "Kilden teller hele stykker, så countedUnit skal utelates."
    : expected.length > 0
      ? `Kilden teller ikke hele stykker. Legg ved countedUnit: ${expected.map((unit) => `«${unit}»`).join(" eller ")}.`
      : "Kilden teller en del av ingrediensen som koden ikke kjenner vekten av. Bruk g eller ml hvis kilden oppgir det, ellers gi fra deg oppgaven med release_task (blocked).";

const UNKNOWN_INGREDIENT_MESSAGE =
  "Fant ikke ingrediensen. Bruk id-en fra search; finnes den ikke, må den opprettes først.";

/** Reglene en agents løsning må følge før den går til kontroll. */
async function checkResolution(
  fail: TaskHelpers["fail"],
  ports: AgentApiPorts,
  port: RecipeIssuePort,
  taskKind: AgentTask["kind"],
  issue: RecipeIssueView,
  recipe: RecipeIssueRecipe,
  resolution: ResolutionFields,
): Promise<ActionResult | CheckedResolution> {
  const line = recipe.ingredients.find((item) => item.position === issue.subject.linePosition);
  if (resolution.action === "add_ingredient") {
    return checkAddedIngredient(fail, ports, port, taskKind, issue, recipe, resolution);
  }
  if (resolution.action === "set_edible_weight") {
    return checkEdibleWeight(fail, port, line, resolution);
  }
  if (resolution.action === "set_coating") {
    return checkCoating(fail, ports, taskKind, issue, recipe, resolution);
  }
  if (resolution.action === "correct_from_source") {
    return checkCorrection(fail, issue, recipe, line, resolution);
  }
  if (resolution.action === "choose_match") {
    const { variety } = resolution;
    const named =
      variety === undefined ||
      line?.sourceLines?.some((item) => item.toLowerCase().includes(variety.toLowerCase()));
    if (!named) {
      return fail(
        "variety_not_in_source",
        "Sorten (variety) må stå ordrett i linjens kildelinje. Utelat den ellers.",
      );
    }
    // Linjens egen ingrediens kan alltid bekreftes, også et utkast som ikke er i databasen ennå.
    if (resolution.matchedIngredientId === line?.ingredientId) return {};
    const row = findIngredient(
      ports,
      await ports.content.listIngredients(),
      resolution.matchedIngredientId,
    );
    return row
      ? { linePayload: { matchedIngredientId: ingredientIdFor(ports, row) } }
      : fail("unknown_ingredient", UNKNOWN_INGREDIENT_MESSAGE);
  }
  // Ris og pasta (#932): mengden står, og svaret er om den er målt før eller etter koking.
  const asksMeasuredForm = issue.kind === "uncertain_cooked_amount";
  if (resolution.action === "set_quantity" && asksMeasuredForm) {
    const { displayQuantity, displayUnit, measuredAs } = resolution;
    return measuredAs !== undefined &&
      displayQuantity === line?.displayQuantity &&
      displayUnit === line.displayUnit
      ? {}
      : fail(
          "measured_form_required",
          `Oppgi measuredAs («cooked» eller «dry») sammen med linjens mengde uendret (${line?.displayQuantity} ${line?.displayUnit}).`,
        );
  }
  if (resolution.action === "set_quantity" && resolution.measuredAs !== undefined) {
    return fail("not_applicable", "measuredAs gjelder bare problemet uncertain_cooked_amount.");
  }
  // Mangler linjen vekt (#582), må forslaget gi en. Samme mengde på nytt («1 pakke») gjør ikke det, og
  // reglene som regner ut mengder, gjelder linjer uten mengde. En ny kjøring uten ny vekt ville gitt
  // samme sak på nytt, skjult bak denne beslutningen.
  // Unntakene er «1 pakke» og hele kyllingfileter når en regel lar koden hente vekten.
  if (
    issue.kind === "missing_weight" &&
    !(await givesWeight(port, issue, recipe, line, resolution))
  ) {
    const estimated =
      (await derivePackageWeight(fail, ports, port, taskKind, issue, recipe, line, resolution)) ??
      (await deriveChickenFilletWeight(
        fail,
        ports,
        port,
        taskKind,
        issue,
        recipe,
        line,
        resolution,
      ));
    if (estimated === null) return fail("weight_still_missing", WEIGHT_STILL_MISSING_MESSAGE);
    if (isActionResult(estimated)) return estimated;
    return {
      grantingRule: estimated.rule,
      derivedQuantity: estimated.derived,
      linePayload: estimated.linePayload,
    };
  }
  // Prinsipp 9 / ADR 0101: mengden må kunne leses deterministisk ut av oppskriftens egen tekst.
  // Et anslag uten tall i oppskriften er et menneskelig valg. Unntak (ADR 0184 pkt. 8–9): en avgjort
  // regel gir lov til at koden regner ut mengden, og forslaget er nøyaktig kodens tall.
  if (
    resolution.action === "set_quantity" &&
    !quantityFoundInText(lineTexts(issue, recipe), resolution)
  ) {
    const derived = await deriveQuantity(
      fail,
      ports,
      port,
      taskKind,
      issue,
      recipe,
      line,
      resolution,
    );
    if (isActionResult(derived)) return derived;
    return {
      grantingRule: derived.rule,
      derivedQuantity: derived.derived,
      ...(derived.linePayload ? { linePayload: derived.linePayload } : {}),
    };
  }
  // ADR 0184: en linje kan bare godtas uten mengde når en avgjort regel som gjelder linjens
  // ingrediens, EKSPLISITT gir lov til det (grants på det valgte svaret). Svarteksten tolkes ikke.
  if (resolution.action === "accept_unspecified") {
    const lostSourceLine = lostSourceLineFor(recipe, line);
    if (lostSourceLine !== undefined) {
      return fail("source_states_quantity", lostQuantityMessage(lostSourceLine));
    }
    // Olje som dryppes over, har egne regler, som går foran den eldre om olje «til dryssing» (pkt. 16–18).
    if (
      line &&
      mentionsDrizzling([line.note ?? "", resolution.note ?? "", ...(line.sourceLines ?? [])])
    ) {
      const fatRules = await cookingFatRules(ports, line.ingredientId, taskKind);
      if (DRIZZLED_OIL_GRANTS.some((grant) => fatRules.has(grant))) {
        return fail(
          "no_rule",
          `Olje som dryppes over, skal ha en mengde: bruk set_quantity. ${COOKING_FAT_HINT}`,
        );
      }
    }
    const [rule] = line
      ? await decidedRulesGranting(ports, "accept_unspecified", line.ingredientId, taskKind)
      : [];
    if (!rule) {
      return fail(
        "no_rule",
        'Ingen avgjort regel fra redaksjonen gir lov til å godta denne ingrediensen uten mengde. Følg en regel som gjelder (den kan si noe annet), eller still spørsmålet med raise_clarification med et svarvalg som har grants: ["accept_unspecified"], og gi fra deg oppgaven med release_task (blocked).',
      );
    }
    return { grantingRule: { id: rule.id, title: rule.title, answer: rule.answer } };
  }
  return {};
}

/**
 * Agentens forslag slik kontrolloppgaven lagret det. `freeText` tas ikke med: ingen av handlingene
 * agentene har lov til å bruke, har fritekst (se `ResolutionFields`).
 */
function proposalFromTask(task: AgentTask): ProposedRecipeResolution | null {
  const resolution = task.payload.resolution;
  if (!resolution || typeof resolution !== "object") return null;
  const { action, structuredPayload } = resolution as Record<string, unknown>;
  if (typeof action !== "string") return null;
  return {
    issueId: task.subjectDetail,
    action: action as ReviewResolutionAction,
    ...(structuredPayload && typeof structuredPayload === "object"
      ? { structuredPayload: structuredPayload as Record<string, unknown> }
      : {}),
  };
}

function describeIssue(issue: RecipeIssueView) {
  return { ...issue, allowedActions: agentActionsForIssue(issue) };
}

/** Legger problemet tilbake i køen (eller i avklaringskøen) med kontrollens begrunnelse. */
function requeueResolve(
  ports: AgentApiPorts,
  createdBy: string,
  check: AgentTask,
  options: { reason: string; block?: boolean },
) {
  return ports.queue.enqueue({
    kind: "resolve_recipe_issue",
    subjectType: "candidate",
    subjectId: check.subjectId,
    subjectDetail: check.subjectDetail,
    payload: {
      recipeTitle: check.payload.recipeTitle ?? null,
      issueKind: (check.payload.issue as { kind?: unknown } | undefined)?.kind ?? null,
      rejected: { resolution: check.payload.resolution ?? null, reason: options.reason },
    },
    priority: 20,
    createdBy,
    ...(options.block ? { blocked: { reason: BLOCKED_BY_REVIEW, note: options.reason } } : {}),
  });
}

/** Svaret koden selv gir på en blokkert oppgave når vekten den ventet på, er på plass. */
const HAS_WEIGHT =
  "Linjen mangler ikke lenger vekt med dagens data, regler og kode. Foreslå requeue, så oppskriften kjøres på nytt.";
const ISSUE_GONE =
  "Problemet er ikke åpent lenger: det er avgjort, eller borte etter en ny kjøring.";

/**
 * Rydder i oppgavene som venter, så de ikke holder oppskriften fast til noen husker dem:
 * - Er problemet borte (avgjort, kjørt på nytt eller hentet på nytt fra kilden), avbrytes oppgaven. Reserverte
 *   oppgaver leverer agenten selv. Kommer problemet tilbake, lages en ny oppgave.
 * - Er vekten en blokkert oppgave ventet på, på plass, åpnes den igjen. Agenten og kontrollen avgjør som før.
 *   Svaret gis én gang per oppgave: blokkeres den igjen, er det av en annen grunn.
 */
async function settleWaitingTasks(
  ports: AgentApiPorts,
  port: RecipeIssuePort,
  caller: Caller,
  openIssues: readonly RecipeIssueView[],
  scope: z.infer<typeof CandidateScope>,
): Promise<{ reopened: number; cancelled: number }> {
  const waiting = (
    await listAllTasks(ports, { statuses: ["pending", "blocked"], kinds: ["resolve_recipe_issue"] })
  ).filter((task) => inScope(task.subjectId, scope));
  if (waiting.length === 0) return { reopened: 0, cancelled: 0 };
  const running = new Set((await port.listRerunsInProgress()).map((run) => run.candidateId));
  const issuesById = new Map(openIssues.map((issue) => [issue.issueId, issue]));
  let reopened = 0;
  let cancelled = 0;
  for (const task of waiting) {
    // Under en kjøring er problemlista utdatert.
    if (running.has(task.subjectId)) continue;
    const issue = issuesById.get(task.subjectDetail);
    if (!issue) {
      const { kind, subjectType, subjectId, subjectDetail } = task;
      cancelled += await ports.queue.cancelSubject({
        kind,
        subjectType,
        subjectId,
        subjectDetail,
        reason: ISSUE_GONE,
      });
      continue;
    }
    if (task.status !== "blocked" || wasAnswered(task, HAS_WEIGHT)) continue;
    if (issue.kind !== "missing_weight" || issue.subject.linePosition === null) continue;
    const missing = await port.unresolvedWeightPositions?.(issue.candidateId);
    if (!missing || missing.has(issue.subject.linePosition)) continue;
    if ((await ports.queue.answerBlocked(caller.keyId, task.id, HAS_WEIGHT)).ok) reopened += 1;
  }
  return { reopened, cancelled };
}

function wasAnswered(task: AgentTask, answer: string): boolean {
  const { clarifications } = task.payload;
  return (
    Array.isArray(clarifications) &&
    clarifications.some((item: { answer?: unknown } | null) => item?.answer === answer)
  );
}

export function recipeIssueActions(helpers: TaskHelpers): ActionDefinition[] {
  const { ok, fail } = helpers;
  const holdTask = createTaskHolder(helpers);

  const portOrFail = (ports: AgentApiPorts): RecipeIssuePort | ActionResult =>
    ports.recipeIssues ?? fail("unavailable", "Spørsmål på oppskrifter er ikke tilgjengelig her.");

  const activeReviews = (ports: AgentApiPorts) => listActiveReviews(ports, undefined, REVIEW_WITH);

  const listInput = z.object({}).strict();
  const list: ActionDefinition<typeof listInput> = {
    name: "list_recipe_issues",
    description:
      "Åpne problemer i oppskrifter som venter på vurdering (uklar mengde, manglende vekt, valgfri ingrediens, ubrukt utstyr, feilplassert steg …), med lovlige handlinger og om et forslag alt venter på kontroll. Datahull (miljø, pris, dyrevelferd, næring) står ikke her; de fylles med fill_gap.",
    roles: ["les", "kunnskap", "kontroll", "koordinator"],
    input: listInput,
    handler: async (ports) => {
      const port = portOrFail(ports);
      if (isActionResult(port)) return port;
      const [issues, reviews] = await Promise.all([port.listOpenIssues(), activeReviews(ports)]);
      const underReview = new Set(reviews.map((task) => task.subjectDetail));
      const handled = issues.filter((issue) => AGENT_RECIPE_ISSUE_KINDS.includes(issue.kind));
      return ok({
        issues: handled.map((issue) => ({
          ...describeIssue(issue),
          awaitingReview: underReview.has(issue.issueId),
        })),
        notHandledHere: issues.length - handled.length,
      });
    },
  };

  const enqueueInput = z
    .object({
      limit: z.number().int().min(1).max(200).default(50),
      candidateIds: CandidateScope,
    })
    .strict();
  const enqueue: ActionDefinition<typeof enqueueInput> = {
    name: "enqueue_recipe_issue_tasks",
    description:
      "Legg åpne oppskriftsproblemer inn i køen som resolve_recipe_issue-oppgaver (kun koordinator). Blokkerende problemer får høyere prioritet. Idempotent: problemer som alt har en aktiv oppgave eller et forslag som venter på kontroll, hoppes over. En blokkert oppgave åpnes igjen (reopened) når linjen nå har fått vekt. En oppgave som venter på et problem som ikke er åpent lenger, avbrytes (cancelled). candidateIds avgrenser til disse oppskriftene.",
    roles: ["koordinator"],
    input: enqueueInput,
    handler: async (ports, caller, input) => {
      const port = portOrFail(ports);
      if (isActionResult(port)) return port;
      const [issues, reviews] = await Promise.all([port.listOpenIssues(), activeReviews(ports)]);
      const underReview = new Set(reviews.map((task) => task.subjectDetail));
      const handled = issues.filter(
        (issue) =>
          AGENT_RECIPE_ISSUE_KINDS.includes(issue.kind) &&
          inScope(issue.candidateId, input.candidateIds),
      );
      const open = handled.filter((issue) => !underReview.has(issue.issueId));
      let created = 0;
      let considered = 0;
      for (const issue of open) {
        if (created >= input.limit) break;
        considered += 1;
        const result = await ports.queue.enqueue({
          kind: "resolve_recipe_issue",
          subjectType: "candidate",
          subjectId: issue.candidateId,
          subjectDetail: issue.issueId,
          payload: {
            recipeTitle: issue.recipeTitle,
            issueKind: issue.kind,
            severity: issue.severity,
            explanation: issue.explanation,
          },
          priority: issue.severity === "blocker" ? 10 : 0,
          createdBy: caller.label,
        });
        if (result.created) created += 1;
      }
      const settled = await settleWaitingTasks(ports, port, caller, issues, input.candidateIds);
      return ok({
        openIssues: handled.length,
        awaitingReview: handled.length - open.length,
        considered,
        created,
        ...settled,
        alreadyQueued: considered - created,
        remaining: open.length - considered,
      });
    },
  };

  const getInput = z.object({ issueId: text.max(300) }).strict();
  const get: ActionDefinition<typeof getInput> = {
    name: "get_recipe_issue",
    description:
      "Ett oppskriftsproblem med hele oppskriften (ingredienslinjer med posisjon, mengde og notat, utstyr og steg), kilden og de lovlige handlingene. Bruk den før du foreslår en løsning.",
    roles: ["les", "kunnskap", "kontroll", "koordinator"],
    input: getInput,
    handler: async (ports, _caller, input) => {
      const port = portOrFail(ports);
      if (isActionResult(port)) return port;
      const found = await port.getIssue(input.issueId);
      if (found && "rerunInProgress" in found) {
        return fail("rerun_in_progress", RERUN_IN_PROGRESS_MESSAGE);
      }
      if (!found) return fail("not_found", "Fant ikke et åpent problem med denne id-en.");
      return ok({ issue: describeIssue(found.issue), recipe: found.recipe });
    },
  };

  const resolveInput = z
    .object({
      taskId: z.guid(),
      claimToken: z.guid(),
      resolution: ResolutionFields,
      rationale: z.string().trim().min(10).max(2000),
      attempts: z.array(z.string().trim().min(1).max(500)).max(20).default([]),
    })
    .strict();
  const resolve: ActionDefinition<typeof resolveInput> = {
    name: "resolve_recipe_issue",
    description: `Foreslå en løsning på en resolve_recipe_issue-oppgave du har reservert, med en av de lovlige handlingene: accept_unspecified (godta linjen uten mengde, valgfri note «etter smak»/«til dryssing»/«til servering»/«til pynt» som erstatter et tomt notat og ellers settes foran det eksisterende; en valgfri linje forblir valgfri; bare når en avgjort regel som gjelder ingrediensen, gir lov til det (grants), ellers no_rule. En valgfri linje uten mengde skal ikke fjernes: den vises som «valgfritt» og regnes ikke med; oppgir kilden selv en mengde for linjen, avvises det med source_states_quantity, og mengden skal hentes fra kildelinjen), set_quantity (displayQuantity + displayUnit g/ml/ts/ss/stk, valgfri note; en stk-linje med countedUnit («fedd») beholder den, så mengden teller delene; mengden må stå i linjens notat eller kontekst, også som cups, oz eller lb regnet om til ml eller g, ellers avvises den med quantity_not_in_source; unntak: gir en avgjort regel grants standard_portion (én porsjon per person, bare for tilbehør «til servering»), relative_quantity eller frying_oil_uptake (olje «til frityr»: kildebelagt oljeopptak for retten eller nærmeste lignende rett × vekten av det som stekes; koden velger linjene som stekes og navngir dem i svaret, så les stegene og gi fra deg oppgaven som blocked hvis de er feil) for ingrediensen, foreslår du mengden i gram som koden regner ut (not_derived_quantity oppgir tallet); gir regelen grants side_salad_portion (salat som tilbehør uten mengde, ikke til pynt eller blader i retten), regner koden ut Helsedirektoratets porsjon per person på samme måte; gir regelen grants side_vegetable_portion (kokebanan eller svarte bønner som serveres ved siden av retten uten mengde, ikke til pynt eller i selve retten), regner koden ut 50 g per person; gir regelen grants cooking_fat_estimate (smør eller olje til steking i panne, i eggerøre eller på brødskiver), legger du ved cookingFat: { use: pan_frying | scrambled_eggs | bread_spread, positions: linjene som stekes i fettet eller smøres, ikke valgfrie linjer }. Gir regelen grants bread_oil_estimate (olje som helles eller ringles over brød), gjør du det samme med use: bread_drizzle og brødet i positions. Gir regelen grants dish_oil_estimate (olje som dryppes eller ringles over en salat eller en annen ferdig rett, ikke brød), bruker du use: dish_drizzle uten positions, og koden regner en fast mengde per porsjon. Ikke bruk accept_unspecified på olje som dryppes over. Mel eller strø uten mengde, som fisk vendes i, løses med coatedFish: { positions: linjene med fisken } når en regel har grants coating_adherence: koden regner ut det som fester seg (not_derived_quantity oppgir tallet). Vendes fisken også i mel før strøet, legger du ved overFlour: true på strøet. Det gjelder bare fisk, og ikke mel til deig eller saus. Les hva som stekes i stegene: ${FRIED_LINES_RULE}. Les stegene først, og sjekk at de ikke oppgir mengden, og at ikke noe annet fett i oppskriften går i samme panne (tallet gjelder alt stekefettet samlet; da gir du fra deg oppgaven som blocked). Gir regelen grants oven_fat_estimate (olje eller smør som smøres på eller blandes med mat som stekes i ovnen), bruker du use: oven_baking og maten i positions. ${COATED_FOOD_RULE} Gjelder ikke frityr eller fett til å smøre en form; en relativ mengde («¾ av tomatens vekt») krever relativeToPosition = linjen teksten viser til, og avvises med reference_unsettled så lenge den linjen selv har et åpent eller vedtatt, ikke innført mengdeproblem), et problem av typen missing_weight (linjen har en mengde, men ingen vekt) krever en mengde som gir vekt, f.eks. gram fra kildelinjen. Sier kilden bare «1 pakke», «1 boks» eller lignende, og en avgjort regel har grants package_weight, foreslår du linjens mengde uendret (stk), og koden henter vekten av en vanlig norsk pakke fra butikkvaren prisen bygger på; package_weight_unavailable sier hva som mangler. Med grants whole_item_weight gjelder det samme for ${WholeItemUnit.options.map((unit) => `«1 ${unit}»`).join(", ")}. Der kan du legge ved wholeItem: countedUnit når linjen mangler enheten («helt brød»), og lookupKey («strekkode:${PRICE_ITEM_FORM_LABELS.edible}» eller «strekkode:${PRICE_ITEM_FORM_LABELS.whole}») når varen prisen bygger på, ikke er av typen kilden beskriver; finn en slik vare med price_candidates. Med grants chicken_fillet_weight gjelder det samme for hele kyllingfileter («4 kyllingfileter»): foreslå linjens mengde uendret, og koden henter vekten per filet fra Matvaretabellen. Det gjelder ikke små fileter, strimler, biter eller andre fugler. Urter oppgitt i blader («12 basilikumblader») trenger ikke vekt når en regel har grants herb_leaves_without_weight, og hele krydder, timiankvister («4 sprigs of thyme») og safrantråder i stykk trenger det ikke når en regel har grants counted_spice_without_weight: foreslå requeue, så vises de med antallet uten å telle i skårene. Mangler ingrediensen vekt per volum eller stykk, kan den lånes med propose_borrowed_weight. Ellers: requeue når ingrediensen har fått en kildebelagt vekt eller tetthet; ellers avvises det med weight_still_missing. For uncertain_cooked_amount (ris eller pasta som kan være målt før eller etter koking): oppgi linjens mengde uendret og measuredAs: cooked når kilden måler den ferdig kokte varen («2 cups day-old rice» til stekt ris), eller dry når den måler den tørre varen som så kokes. Les kildelinjen og stegene (kokes varen i oppskriften, er mengden vanligvis tørr), og sjekk i rationale at mengden per porsjon er rimelig: vanligvis 50–100 g tørr eller 150–300 g kokt. Avgjør ikke kilden det, gi fra deg oppgaven med release_task (blocked)), add_ingredient (bare for missing_ingredient: ingrediensen kilden bruker, men som mangler på listen: ingredientId (må finnes; bruk search), section når oppskriften er delt opp, sourceText = kildens ord om ingrediensen, ordrett og på kildens språk, fra ingredienslisten eller trinnene, displayQuantity og displayUnit, countedUnit når en stk-linje teller deler eller pakninger («fedd», «skive», «boks»), valgfri note. Mengden må stå i kildens ord, ellers må en avgjort regel la koden regne den ut som for set_quantity, med cookingFat for stekefett. Sier kilden at maten stekes i panne, men ikke i hva («sautéed plantains»), siterer du de ordene i sourceText og velger et nøytralt fett regelen gjelder, som ikke alt står i samme del av oppskriften. Avvis problemet hvis maten stekes uten fett, i sitt eget fett eller i fett som alt er i pannen. Valgfrie ingredienser uten mengde kan ikke legges til her, men med et stegutkast i data/pipeline/step-drafts/), remove (fjern linjen eller utstyret), edit_steps (hele den rettede fremgangsmåten, ett steg per element, valgfri rettet utstyrsliste), choose_match (matchedIngredientId: ingrediensen linjen skal ha. Er koblingen i et uncertain_ingredient_match-problem alt riktig, velg linjens egen ingredientId for å bekrefte den, og begrunn med kildelinjen og hvilke andre ingredienser du vurderte. variety er sorten kilden navngir, ordrett, når ingrediensen er mer generell), set_edible_weight (bare for uncertain_edible_weight: vekten på linjen kan være med bein, skall eller væsken i boksen, mens næring og klima gjelder det som spises. Les kildens ord og stegene. Er vekten med bein eller skall, oppgir du lookupKey «mvt:<matvarekode>» for matvaren med samme stykningsdel og samme skinn eller uten; finn den med nutrition_candidates, der ediblePercent viser hvor mye som spises. Koden regner om, og prisen følger fortsatt vekten man kjøper. Er vekten med væsken i boksen («1 can (15 oz) beans, drained»), oppgir du i stedet lookupKey med strekkoden til en vanlig norsk butikkvare av samme slag, funnet med price_candidates; koden regner ut andelen uten væske av varens avrente vekt eller andelen produsenten oppgir. Varierer andelen mellom varene, velger du en vanlig vare nær midten og skriver spennet i rationale. Er vekten uten bein, skall og væske, eller spises alt, oppgir du allEdible: true. Det gjelder også når vekten på boksen trolig er avrent, som for amerikansk hermetisk sopp og oliven. Er linjen vann (cookingWater i get_recipe_issue), gjelder spørsmålet om vannet helles av etter kokingen: oppgi pouredOff: true når det helles av, eller allEdible: true når det blir igjen i retten eller trekker inn i maten. Helles bare noe av det av, gi fra deg oppgaven med release_task (blocked). Skriv i rationale hvilke ord i kilden du bygger på, og hvilke andre matvarer du vurderte. Sier ikke kilden nok til å avgjøre det, gi fra deg oppgaven med release_task (blocked)), set_coating (bare for uncertain_coating: maten ser ut til å vendes i mel eller strø, og bare det som fester seg, spises. Les stegene, og oppgi linjenumrene (position): coated = maten som paneres, flour = melet, mixedInFlour = salt, pepper og annet som blandes i melet før maten vendes i det, crumbs = strøet (panko, griljermel, kavring, også urter og nøtter som males sammen med det), mixedInCrumbs = olje, smør, salt og annet som ifølge stegene blandes i strøet før maten vendes i det. Det som er blandet inn, teller med samme andel som strøet. Egg og sitronsaft er ikke med, og heller ikke olje på fisken, i pannen eller i formen. Salt og pepper som strøs rett på maten, er heller ikke med. Koden regner ut hvor mye som fester seg, så oppgi aldri et tall. For fisk kreves en avgjort regel med grants coating_adherence, ellers no_rule. For annen mat teller alt, med en merknad til leseren. Er det ikke panering (melet er til deigen eller sausen), oppgir du bare notCoating: true. Vendes ulik mat i ulikt mel, gi fra deg oppgaven med release_task (blocked) og forklar), correct_from_source (bare for source_deviation: et avvik fra kilden som Dev har registrert, med kildens ord ordrett i problemets context.sourceText. Rett det avviket gjelder, samlet i ett forslag: note (hele det nye notatet på linjen; tomt fjerner det), displayQuantity med displayUnit, og/eller steps (hele den rettede fremgangsmåten). Utelatte felt endres ikke. Mengden må stå i kildens ord, eller følge av en andel der («half and half», «halvparten»), og da regner koden den ut av linjens mengde. Andre tall i notatet og stegene må stå i kildens ord eller i oppskriften. Ellers avvises det med not_in_source. Er det registrerte avviket feil, gi fra deg oppgaven med release_task (blocked) og forklar), link_subrecipe (subRecipeId: id-en til en publisert oppskrift, fra matchedRecipeId i problemets kontekst eller oppskriftslista i avvisningen; når «ingrediensen» er en egen rett vi har oppskrift på, som pico de gallo i guacamole. Koden regner ut vekten av linjen fra oppskriften på den, og råvarene teller i skårene. Mangler noe i underoppskriften vekt, avvises det til vekten er på plass der), set_servings (servings: helt tall; bare når kilden ikke oppgir antall porsjoner. Anslå hvor mange porsjoner oppskriften gir ut fra hva slags rett det er, og vekten og energien til hele retten i recipe.servingsBasis fra get_recipe_issue, og skriv regnestykket i rationale. Leseren ser antallet som et anslag. Står det likevel et antall eller et intervall («6–8») i kilden, gi fra deg oppgaven med release_task (blocked) og skriv kildens ord. Linjer med gramPerServing har én standardporsjon per person; koden regner dem om til det nye antallet), set_portions (bare for unreviewed_portions: vurder standardporsjonen. ${PORTION_DECISION_RULE}), dismiss (ingen endring trengs – begrunn; ikke lov for blokkerende problemer) eller requeue (ny kjøring). Koden validerer forslaget og viser hva det gjør med oppskriften. Ingenting lagres ennå: forslaget går til uavhengig kontroll, og oppgaven leveres. Er du usikker, gi fra deg oppgaven med release_task (blocked) og forklar.`,
    roles: ["kunnskap", "koordinator"],
    input: resolveInput,
    handler: async (ports, caller, input) => {
      const port = portOrFail(ports);
      if (isActionResult(port)) return port;
      const task = await holdTask(
        ports,
        caller,
        input,
        (candidate) =>
          candidate.kind === "resolve_recipe_issue" && candidate.subjectType === "candidate",
        "Dette er ikke en resolve_recipe_issue-oppgave.",
      );
      if (isActionResult(task)) return task;

      const found = await port.getIssue(task.subjectDetail);
      if (found && "rerunInProgress" in found) {
        return fail("rerun_in_progress", RERUN_IN_PROGRESS_MESSAGE);
      }
      if (!found) {
        return fail(
          "not_open",
          "Problemet er ikke åpent lenger (avgjort av en redaktør, eller oppskriften er kjørt på nytt). Lever oppgaven med complete_task.",
        );
      }
      const allowed = agentActionsForIssue(found.issue);
      if (!allowed.includes(input.resolution.action)) {
        return fail(
          "invalid_action",
          `Handlingen ${input.resolution.action} er ikke lov for dette problemet. Lovlige: ${allowed.join(", ")}.`,
        );
      }
      const checked = await checkResolution(
        fail,
        ports,
        port,
        task.kind,
        found.issue,
        found.recipe,
        input.resolution,
      );
      if (isActionResult(checked)) return checked;
      const {
        grantingRule,
        derivedQuantity,
        linePayload,
        sourcePassage,
        sourceQuantity,
        edibleWeight,
        coating,
      } = checked;
      const reviews = await activeReviews(ports);
      if (reviews.some((review) => review.subjectDetail === task.subjectDetail)) {
        return fail(
          "proposal_pending",
          "Et forslag for dette problemet venter allerede på kontroll. Lever oppgaven med complete_task.",
        );
      }
      const proposal = toProposal(task.subjectDetail, input.resolution);
      if (linePayload) {
        proposal.structuredPayload = { ...proposal.structuredPayload, ...linePayload };
      }
      const preview = await port.preview(proposal);
      if (!preview.ok) return fail(preview.code, preview.message);

      const review = await ports.queue.enqueue({
        kind: "quality_check",
        subjectType: "candidate",
        subjectId: task.subjectId,
        subjectDetail: task.subjectDetail,
        payload: {
          reviewWith: REVIEW_WITH,
          resolveTaskId: task.id,
          proposedBy: caller.label,
          recipeTitle: found.issue.recipeTitle,
          issue: {
            kind: found.issue.kind,
            severity: found.issue.severity,
            explanation: found.issue.explanation,
            subject: found.issue.subject,
          },
          resolution: {
            action: proposal.action,
            structuredPayload: proposal.structuredPayload ?? null,
          },
          // Regelen som gir lov (ADR 0184), så kontrolløren kan se at den faktisk sier dette.
          ...(grantingRule ? { grantingRule } : {}),
          // Mengden koden regnet ut, og grunnlaget (ADR 0184 pkt. 8–9), til kontrolløren.
          ...(derivedQuantity ? { derivedQuantity } : {}),
          // Kildens ord forslaget bygger på (add_ingredient, correct_from_source), til kontrolløren.
          ...(sourcePassage !== undefined ? { sourcePassage } : {}),
          ...(sourceQuantity ? { sourceQuantity } : {}),
          // Andelen som spises, og grammene før og etter, til kontrolløren (#868).
          ...(edibleWeight ? { edibleWeight } : {}),
          // Linjene i paneringen, og hvor mye som regnes med (#869).
          ...(coating ? { coating } : {}),
          rationale: input.rationale,
          preview: preview.preview,
          fingerprint: preview.fingerprint,
        },
        priority: found.issue.severity === "blocker" ? 10 : 0,
        createdBy: caller.label,
      });
      const completed = await ports.queue.complete(caller.keyId, input.taskId, input.claimToken, {
        summary: `Foreslått ${proposal.action}; venter på kontroll.`,
        attempts: input.attempts,
        references: [],
        decision: { resolution: input.resolution, rationale: input.rationale },
      });
      return ok({
        action: proposal.action,
        preview: preview.preview,
        qualityCheckTaskId: review.task.id,
        completed: completed.ok,
      });
    },
  };

  const reviewInput = z
    .object({
      taskId: z.guid(),
      claimToken: z.guid(),
      verdict: z.enum(["approve", "reject"]),
      reason: z.string().trim().min(10).max(2000),
      block: z.boolean().default(false),
    })
    .strict()
    .refine((input) => !input.block || input.verdict === "reject", {
      message: "block kan bare brukes sammen med reject.",
      path: ["block"],
    });
  const review: ActionDefinition<typeof reviewInput> = {
    name: REVIEW_WITH,
    description: `Uavhengig kontroll av et forslag til løsning på et oppskriftsproblem (kun kontrollør), i en quality_check-oppgave du har reservert (payload.reviewWith = review_recipe_issue). Sjekk forslaget mot get_recipe_issue og forhåndsvisningen i payload.preview. Er vekten hentet fra en vanlig norsk pakke (payload.derivedQuantity.method = package_weight), sjekk at butikkvaren er samme type vare som linjen (frossen eller fersk, i lake eller tørr) og selges i samme slags pakke. Er lookupKey satt, har agenten valgt en annen vare enn prisvaren: sjekk at den er en vanlig vare av typen kilden beskriver. Er vekten regnet per kyllingfilet (payload.derivedQuantity.method = chicken_fillet_weight), les kildelinjen: sjekk at antallet teller hele, vanlige fileter uten skinn og bein, ikke små fileter, strimler eller hele bryst med to fileter, og at kilden ikke oppgir vekten noe sted. Er mengden salat regnet per person (payload.derivedQuantity.method = side_salad_portion), les stegene: sjekk at salaten spises ved siden av retten og ikke bare er noen blader i eller på den. Er mengden kokebanan eller svarte bønner regnet per person (payload.derivedQuantity.method = side_vegetable_portion), sjekk i kildelinjen og stegene at varen serveres ved siden av retten og ikke er en del av den, og at kilden ikke oppgir mengden noe sted. Er mengden olje tatt opp i frityr (payload.derivedQuantity.method = frying_oil_uptake), les stegene: sjekk at friedLines er nettopp det som ligger i oljen (${FRIED_LINES_RULE}; resten står i notCounted), at kilden ikke oppgir mengden, og, når standIn er satt, at den lignende retten passer. Er mengden olje som helles over brød (payload.derivedQuantity.use = bread_drizzle), les stegene og sjekk at usedOn er brødet oljen helles over, at kilden ikke oppgir mengden, og at ingenting i otherFats også går på brødet. Er det olje som dryppes over en ferdig rett (payload.derivedQuantity.use = dish_drizzle), les stegene og sjekk at oljen faktisk dryppes over retten til slutt, og ikke brukes til steking, i en dressing eller på brød, at kilden ikke oppgir mengden, og at ingenting i otherFats også dryppes over. Er mengden ellers anslått stekefett (payload.derivedQuantity.method = cooking_fat_estimate), les stegene og kilden selv: sjekk at fettet brukes slik use sier (pan_frying i panne, oven_baking på eller blandet med mat som stekes i ovnen, aldri til å smøre en form eller i frityr), at usedOn er nettopp det som stekes i fettet eller smøres (${FRIED_LINES_RULE}; det som er utelatt, står i notCounted; er maten panert, viser usedOn grammene som fester seg), at kilden ikke oppgir mengden noe sted, og at ingen av varene i otherFats går i samme panne eller på den samme maten i ovnen ifølge stegene (olje blandet i strøet står i usedOn, er en del av maten og regnes ikke dobbelt; for annet fett ville mengden blitt regnet dobbelt: reject med block=true). Er mengden mel eller strø det som fester seg på fisk (payload.derivedQuantity.method = coating_adherence), les stegene: sjekk at fisken i coated faktisk vendes i nettopp dette, at melet ikke også brukes i en saus eller deig, at kilden ikke oppgir mengden, og at overFlour bare er satt når fisken vendes i mel først. For link_subrecipe: sjekk at oppskriften er samme rett som kildelinjen mener, og at vekten og råvarene i preview.subRecipe er rimelige. For choose_match: les kildelinjen og søk selv (search) etter en ingrediens som passer bedre; det gjelder også når forslaget bekrefter ingrediensen linjen alt har. For set_servings: gjør ditt eget anslag først, og godkjenn bare når gram og kcal per porsjon i forhåndsvisningen er rimelig for retten og kilden ikke oppgir noe antall. For set_portions: ${PORTION_REVIEW_RULE} approve lagrer løsningen (bare hvis problemet fortsatt er åpent); koordinatoren ber om ny kjøring med request_recipe_reruns etter runden. reject legger problemet tilbake i køen med begrunnelsen din; med block=true venter det i avklaringskøen i stedet. For add_ingredient: les hele kildeteksten i payload.sourcePassage og kildens trinn, og sjekk at ordene i sourceText faktisk betyr ingrediensen (for stekefett kilden ikke nevner: at ordene sier at akkurat den maten stekes i panne, at den trenger fett, og at ikke noe annet fett i oppskriften er til den), at den ikke alt er med på en annen linje, at delen er riktig, og at mengden er kildens eller regnet ut etter regelen. For set_edible_weight: les kildelinjen og stegene før begrunnelsen, og avgjør selv om vekten er med bein eller skall slik varen vanligvis selges. Søk så med nutrition_candidates: passer en annen stykningsdel bedre (med eller uten skinn, lår eller hel fugl)? Er vekten med væsken i boksen, sjekk med price_candidates at butikkvaren er av samme slag, og at andelen ikke avviker fra andre vanlige varer uten at det står i begrunnelsen. For amerikansk hermetisk sopp og oliven er vekten på boksen vanligvis alt uten væske. payload.edibleWeight viser andelen og grammene før og etter. Er linjen vann (payload.edibleWeight.cookingWater), les alle stegene i kilden før begrunnelsen, og avgjør selv om vannet helles av (poured_off) eller blir igjen i retten (stays). For measuredAs (uncertain_cooked_amount): les kildelinjen og stegene før begrunnelsen, avgjør selv om mengden er målt før eller etter koking, og sjekk at gram og kcal per porsjon i forhåndsvisningen er rimelig. For set_coating: les alle stegene før begrunnelsen, og avgjør selv hvilke linjer som er maten som paneres, melet, strøet og det som er blandet i melet eller strøet; sammenlign med payload.coating.lines. Mel til deig eller saus er ikke panering, og salt og pepper som strøs rett på maten, er ikke blandet i melet. Olje hører bare til strøet når stegene sier at den blandes i det, ikke når den dryppes over maten eller er i pannen eller formen. Er noe utelatt eller feil, underkjenn. payload.coating viser andelene koden regner med, og payload.grantingRule regelen som gir lov. For correct_from_source: les kildens ord i payload.sourcePassage og selve kilden, sjekk at notatet, mengden og stegene sier det kilden sier, og verken mer eller mindre, og at resten av stegene er uendret. payload.sourceQuantity viser hvordan mengden følger av ordene; sjekk at en andel gjelder nettopp denne ingrediensen. For variety: sjekk at det er sorten kilden navngir, og at ordet kan stå i en norsk oppskrift. Leverer kontrolloppgaven.`,
    roles: ["kontroll"],
    input: reviewInput,
    handler: async (ports, caller, input) => {
      const port = portOrFail(ports);
      if (isActionResult(port)) return port;
      const task = await holdTask(
        ports,
        caller,
        input,
        (candidate) =>
          candidate.kind === "quality_check" &&
          candidate.subjectType === "candidate" &&
          candidate.payload.reviewWith === REVIEW_WITH,
        "Dette er ikke en kontrolloppgave for et oppskriftsproblem.",
      );
      if (isActionResult(task)) return task;
      const proposal = proposalFromTask(task);
      if (!proposal) return fail("wrong_task", "Kontrolloppgaven mangler agentens forslag.");

      let outcome: Record<string, unknown>;
      if (input.verdict === "approve") {
        const rationale = typeof task.payload.rationale === "string" ? task.payload.rationale : "";
        // En utregnet mengde lagres bare når linjene den er regnet fra, fortsatt er stabile, uansett
        // rekkefølgen forslagene kontrolleres i. Ellers er forslaget utdatert og legges i kø igjen.
        const derived = task.payload.derivedQuantity as Record<string, unknown> | undefined;
        const dependsOn = Array.isArray(derived?.dependsOnPositions)
          ? derived.dependsOnPositions.filter((item): item is number => typeof item === "number")
          : typeof derived?.relativeToPosition === "number"
            ? [derived.relativeToPosition]
            : [];
        const unsettled =
          dependsOn.length > 0
            ? await referenceLineUnsettled(port, task.subjectId, dependsOn, task.subjectDetail)
            : await packageWeightChanged(port, derived);
        const recorded = unsettled
          ? { ok: false as const, code: "stale_proposal" as const, message: unsettled }
          : await port.record({
              ...proposal,
              reviewedBy: `${String(task.payload.proposedBy ?? "agent")} (kontrollert av ${caller.label})`,
              notes: `${rationale} Kontroll: ${input.reason}`.slice(0, 4000),
              fingerprint:
                typeof task.payload.fingerprint === "string" ? task.payload.fingerprint : "",
            });
        if (!recorded.ok && recorded.code === "stale_proposal") {
          // Grunnlaget er endret: forslaget er ikke nødvendigvis galt, bare utdatert. Nytt forslag i køen.
          const next = await requeueResolve(ports, caller.label, task, {
            reason: recorded.message,
          });
          const completed = await ports.queue.complete(
            caller.keyId,
            input.taskId,
            input.claimToken,
            {
              summary: "Utdatert: oppskriften er endret, så problemet er lagt tilbake i køen.",
              attempts: [],
              references: [],
              review: { verdict: "stale", reason: recorded.message },
            },
          );
          return ok({
            verdict: "stale",
            requeuedTaskId: next.task.id,
            message: recorded.message,
            completed: completed.ok,
          });
        }
        if (!recorded.ok && recorded.code === "rerun_in_progress") {
          // Oppskriften er sendt til en ny kjøring som lager problemlista på nytt. Lagres løsningen nå,
          // blir den foreldreløs. Problemet legges i kø igjen etter kjøringen hvis det fortsatt finnes.
          const completed = await ports.queue.complete(
            caller.keyId,
            input.taskId,
            input.claimToken,
            {
              summary: "Ikke lagret: oppskriften er sendt til en ny kjøring som ikke er ferdig.",
              attempts: [],
              references: [],
              review: { verdict: "stale", reason: recorded.message },
            },
          );
          return ok({ verdict: "stale", message: recorded.message, completed: completed.ok });
        }
        if (!recorded.ok) {
          return fail(
            recorded.code,
            `${recorded.message} Ingenting ble lagret. Underkjenn med reject hvis forslaget ikke holder, eller lever oppgaven med complete_task hvis problemet er avgjort.`,
          );
        }
        // Ingen ny kjøring her: hver kjøring blir en egen PR, så koordinatoren ber om én samlet kjøring
        // med request_recipe_reruns når runden er ferdig.
        outcome = { verdict: "approve", action: proposal.action, awaitingRerun: true };
      } else if (!isOpenIssue(await port.getIssue(task.subjectDetail))) {
        // Avgjort av en redaktør imens (eller oppskriften er kjørt på nytt), eller kjøringen pågår (da
        // legges problemet i kø igjen etter kjøringen hvis det fortsatt finnes): ingenting å legge i kø.
        outcome = { verdict: "reject", requeued: false };
      } else {
        const next = await requeueResolve(ports, caller.label, task, {
          reason: input.reason,
          block: input.block,
        });
        const blocked = input.block && next.task.status === "blocked";
        outcome = {
          verdict: "reject",
          ...(blocked ? { blocked: true, blockedTaskId: next.task.id } : {}),
          ...(blocked ? {} : { requeuedTaskId: next.task.id }),
        };
      }
      const completed = await ports.queue.complete(caller.keyId, input.taskId, input.claimToken, {
        summary:
          input.verdict === "approve"
            ? "Kontrollert og godkjent; løsningen er lagret."
            : outcome.blocked
              ? "Underkjent og blokkert: problemet venter på avklaring."
              : "Underkjent: problemet er lagt tilbake i køen.",
        attempts: [],
        references: [],
        review: { ...outcome, reason: input.reason },
      });
      return ok({ ...outcome, completed: completed.ok });
    },
  };

  const rerunInput = z
    .object({
      codeFix: z
        .object({
          pullRequest: z.number().int().positive(),
          candidateIds: z.array(text.max(200)).min(1).max(100),
        })
        .strict()
        .optional(),
      refetchSource: z
        .object({
          candidateIds: z.array(text.max(200)).min(1).max(MAX_REFETCH_PER_ORDER),
          codeFixPullRequest: z.number().int().positive().optional(),
        })
        .strict()
        .optional(),
      stepsOnly: z
        .object({ candidateIds: z.array(text.max(200)).min(1).max(100) })
        .strict()
        .optional(),
    })
    .strict();
  const rerun: ActionDefinition<typeof rerunInput> = {
    name: "request_recipe_reruns",
    description:
      "Be om ÉN ny pipelinekjøring for alle oppskrifter med godkjente løsninger eller beslutninger (forkastet/godkjent) som ikke er tatt i bruk ennå, og for oppskrifter som ble holdt tilbake av manglende ingrediensdata og nå har det de trenger (dataComplete) (kun koordinator). Kall den én gang når en runde med løsninger og kontroller er ferdig – ikke per løsning. codeFix tar i tillegg med oppskrifter som er til vurdering (needs_review) eller ferdige (published), og ikke har noe annet nytt enn at en feil i koden er rettet: pullRequest = PR-en med rettelsen (merget og rullet ut), candidateIds = oppskriftene den gjelder. De skåres på nytt og går gjennom den samme publiseringsgaten; en ferdig oppskrift kan derfor bli holdt tilbake, og versjonen som alt er synlig på nettstedet, endres ikke av kjøringen. Kan en av dem ikke kjøres på nytt, bestilles ingenting (not_rerunnable, med grunnen). refetchSource henter i tillegg kildesiden på nytt for oppskrifter der siden er endret etter at vi hentet den (candidateIds, høyst ti; bare kilder crawleren kan hente, og eierens egne oppskrifter når nye svar fra eieren ligger på main i data/pipeline/own-recipes/). Er teksten endret, leses oppskriften på nytt fra den med samme id og går gjennom hele kontrollen; tidligere løsninger og beslutninger på den gjelder ikke lenger, og dagens versjon på nettstedet står til en redaktør gjør den nye synlig. Er siden uendret, endres ikke oppskriften, med mindre codeFixPullRequest er oppgitt (PR-en, merget og rullet ut, som rettet en feil i koden som leser kilden): da leses den på nytt uansett. Kan en av dem ikke hentes, bestilles ingenting (not_refetchable). stepsOnly skriver bare fremgangsmåten og utstyret på nytt for oppskrifter som er ferdige eller til vurdering, uten ny skåring: skårer, bilder og id er uendret, og oppskriften går gjennom kontrollen og publiseringsgaten etterpå. Ligger det et utkast i data/pipeline/step-drafts/ på main, brukes teksten der ordrett (docs/runbooks/stegutkast.md); ellers skriver kjøringen den etter gjeldende regler. Oppskrifter med en kjøring som ikke er ferdig (kjørings-PR-en er ikke merget), er låst: de kommer ikke med (runningRecipes), og løsninger på dem lagres ikke før kjøringen er tatt i bruk. Pågår en annen kjøring, bestilles ingenting (already_running). advance_recipe_flow gjør dette og leddene før i ett kall, unntatt codeFix, refetchSource og stepsOnly.",
    roles: ["koordinator"],
    input: rerunInput,
    handler: async (ports, _caller, { codeFix, refetchSource, stepsOnly }) => {
      const port = portOrFail(ports);
      if (isActionResult(port)) return port;
      const [allAwaiting, running, codeFixChecks, refetchChecks, stepsChecks] = await Promise.all([
        port.listAwaitingRerun(),
        port.listRerunsInProgress(),
        codeFix ? port.checkCodeFix([...new Set(codeFix.candidateIds)]) : [],
        refetchSource ? port.checkRefetch([...new Set(refetchSource.candidateIds)]) : [],
        stepsOnly ? port.checkCodeFix([...new Set(stepsOnly.candidateIds)]) : [],
      ]);
      const notRefetchable = refetchChecks.filter((item) => item.problem !== null);
      if (notRefetchable.length > 0) {
        return fail(
          "not_refetchable",
          `Kilden kan ikke hentes på nytt for ${notRefetchable.map((item) => `${item.candidateId}: ${item.problem}`).join(" ")}`,
        );
      }
      const readerFix = refetchSource?.codeFixPullRequest;
      const runningIds = new Set(running.map((item) => item.candidateId));
      const refetches = refetchChecks.filter((item) => !runningIds.has(item.candidateId));
      // Leses oppskriften på nytt fra kilden, er det ikke noe annet å ta i bruk på den.
      const refetchIds = new Set(refetches.map((item) => item.candidateId));
      const awaiting = allAwaiting.filter((item) => !refetchIds.has(item.candidateId));
      const awaitingIds = new Set(awaiting.map((item) => item.candidateId));
      const codeFixIds = new Set(codeFixChecks.map((item) => item.candidateId));
      const notRerunnable = [
        ...codeFixChecks,
        ...stepsChecks.map((item) =>
          codeFixIds.has(item.candidateId)
            ? { ...item, problem: "Står i både codeFix og stepsOnly. Velg én av dem." }
            : item,
        ),
      ].filter((item) => item.problem !== null);
      if (notRerunnable.length > 0) {
        return fail(
          "not_rerunnable",
          `Kan ikke kjøres på nytt: ${notRerunnable.map((item) => `${item.candidateId}: ${item.problem}`).join(" ")}`,
        );
      }
      const fixed = codeFixChecks.filter(
        ({ candidateId: id }) => !awaitingIds.has(id) && !runningIds.has(id) && !refetchIds.has(id),
      );
      // Skal oppskriften skåres på nytt uansett, lages stegene også på nytt. Bestillingen følger med for utkastets skyld.
      const rewritten = stepsChecks.filter(
        ({ candidateId: id }) => !runningIds.has(id) && !refetchIds.has(id),
      );
      const isRerunAnyway = new Set([...awaitingIds, ...fixed.map((item) => item.candidateId)]);
      const stepsAlone = rewritten.filter((item) => !isRerunAnyway.has(item.candidateId));
      if (awaiting.length + fixed.length + refetches.length + stepsAlone.length === 0) {
        return ok({ outcome: "nothing_to_run", recipes: [], runningRecipes: running });
      }
      const checks = await activeReviews(ports);
      const reasons = [
        ...(awaiting.length > 0
          ? [
              `${awaiting.length} oppskrift(er) er klare for en ny kjøring: problemer er løst, oppskriften er avgjort, eller manglende ingrediensdata er på plass.`,
            ]
          : []),
        ...(codeFix && fixed.length > 0
          ? [
              `${fixed.length} oppskrift(er) kjøres på nytt fordi koden er rettet i PR ${codeFix.pullRequest}.`,
            ]
          : []),
        ...(stepsAlone.length > 0
          ? [`${stepsAlone.length} oppskrift(er) skal bare få nye steg, uten ny skåring.`]
          : []),
        ...(refetches.length > 0
          ? [
              `${refetches.length} oppskrift(er) leses på nytt fra kilden fordi ${readerFix ? `koden som leser den, er rettet i PR ${readerFix}` : "siden er endret"}.`,
            ]
          : []),
      ];
      const result = await port.requestRerun(
        [...awaitingIds, ...fixed.map((item) => item.candidateId)],
        reasons.join(" "),
        {
          refetchIds: [...refetchIds],
          rereadUnchanged: readerFix !== undefined,
          stepsOnlyIds: rewritten.map((item) => item.candidateId),
        },
      );
      return ok({
        outcome: result.outcome,
        recipes: [
          ...awaiting.map(({ ingredientIds: _ingredientIds, ...item }) => item),
          ...fixed.map(({ candidateId, recipeTitle }) => ({
            candidateId,
            recipeTitle,
            codeFix: codeFix?.pullRequest,
          })),
          ...stepsAlone.map(({ candidateId, recipeTitle }) => ({
            candidateId,
            recipeTitle,
            stepsOnly: true,
          })),
          ...refetches.map(({ candidateId, recipeTitle }) => ({
            candidateId,
            recipeTitle,
            refetchSource: true,
            ...(readerFix ? { codeFix: readerFix } : {}),
          })),
        ].filter((item) => !result.alreadyRunning?.includes(item.candidateId)),
        // Oppskrifter med en kjøring som ikke er ferdig, er låst og kommer ikke med.
        runningRecipes: running,
        // Forslag som fortsatt venter på kontroll, kommer ikke med i denne kjøringen.
        stillAwaitingReview: checks.length,
      });
    },
  };

  return [list, enqueue, get, resolve, review, rerun] as unknown as ActionDefinition[];
}
