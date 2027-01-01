import { z } from "zod";
import {
  type AgentRole,
  AgentTaskCompletion,
  AgentTaskKind,
  AgentTaskReleaseReason,
  AgentTaskStatus,
  AgentTaskSubjectType,
  IngredientCategory,
  IngredientGapDimension,
  NutritionMatch,
  welfareAnimalRejection,
  type WelfareAnimalSubject,
  WelfareSourceAnimal,
  parseMarkedPriceLookupKey,
  PRICE_LOOKUP_KEY_MAX_LENGTH,
  type AgentTask,
  type EvidenceItem,
  type Ingredient,
  type Recipe,
} from "@etisk-mat/domain";
import {
  agribalyseLookupKey,
  isCompleteEnvironmentLookup,
  pooreNemecekProducts,
  searchAgribalyseProducts,
  suggestPooreNemecekProduct,
} from "@etisk-mat/impact";
import {
  MATVARETABELLEN_TABLE,
  NUTRITION_LENDERS,
  nutritionTableLookup,
  USDA_TABLE,
} from "@etisk-mat/matvaretabellen";
import type {
  AgentApiPorts,
  Caller,
  DataUnavailable,
  EnqueueInput,
  GapPort,
  IngredientCurrentNutrition,
  NutritionUnavailable,
  OpenGap,
  QueueOutcome,
} from "./ports";
import {
  ingredientKeysForBarcodeQuery,
  ingredientPriceForAgent,
  PRICE_ACTIONS,
  PRICE_GAP_OPTIONS_NOTE,
  PRICE_LOOKUP_KEY_RULE,
  PriceSearchTerm,
} from "./priceActions";
import {
  DEFAULT_LISTED_GAP_STATES,
  describeGapState,
  gapKey,
  GapState,
  cancelTasksWithoutGap,
  loadMarksByGap,
  notApplicableActions,
} from "./notApplicable";
import type { GapNotApplicableMark } from "@etisk-mat/domain";
import {
  applicableRulesForIngredient,
  BLOCKED_BY_REVIEW,
  clarificationActions,
  rulesForTask,
} from "./clarification";
import { findIngredient, ingredientIdFor, ingredientKeys } from "./ingredientLookup";
import { searchTermsFor } from "./ingredientNames";
import { borrowedWeightActions } from "./borrowedWeight";
import {
  getImageBriefAction,
  listImageCandidatesAction,
  listMissingImagesAction,
  submitImageAction,
} from "./images";
import { newIngredientActions } from "./newIngredients";
import { recipeDecisionActions } from "./recipeDecisions";
import { recipeFlowActions } from "./recipeFlow";
import { recipeImportActions } from "./recipeImports";
import { recipeIssueActions } from "./recipeIssues";
import { recipeMenuFactsActions } from "./recipeMenuFacts";
import { listAllTasks } from "./taskHold";
import { effectiveRecipeForAgent } from "./recipeOverrides";

/**
 * Handlingslisten (ADR 0177): ÉN lukket liste, eksponert likt over HTTP/CLI og senere MCP.
 *
 * Hver handling har et strengt Zod-skjema (ukjente felt avvises – et ukjent felt er en
 * misforståelse, ikke noe å ignorere), en liste over roller som får bruke den, og en handler som er
 * et tynt omslag rundt eksisterende kode. Køens tilstandsoverganger og rollekontroll håndheves i
 * tillegg i databasen.
 */

export type ActionResult =
  { ok: true; data: unknown } | { ok: false; code: string; message: string; details?: unknown };

export interface ActionDefinition<S extends z.ZodTypeAny = z.ZodTypeAny> {
  name: string;
  /** Norsk beskrivelse for agenten: hva handlingen gjør og når den skal brukes. */
  description: string;
  roles: readonly AgentRole[];
  input: S;
  /** Køhandlinger logges i databasen i samme transaksjon; lesehandlinger logges av dispatch. */
  loggedByQueue?: boolean;
  /** Hva hendelsesloggen skal ha med om utfallet. Aldri nøkler, kildetekst eller nedlastingsadresser. */
  auditDetail?: (result: ActionResult) => Record<string, unknown>;
  /** Ekstra opplysninger MCP-klienter får om verktøyet. Med `output` svarer det også med strukturerte data. */
  mcp?: {
    title: string;
    annotations: { readOnlyHint: boolean; destructiveHint: boolean; openWorldHint: boolean };
    output: z.ZodTypeAny;
    meta?: Record<string, unknown>;
  };
  handler: (ports: AgentApiPorts, caller: Caller, input: z.output<S>) => Promise<ActionResult>;
}

function defineAction<S extends z.ZodTypeAny>(
  definition: ActionDefinition<S>,
): ActionDefinition<S> {
  return definition;
}

/** Rollene som arbeider med kunnskapsinnholdet. `bilder` er utelatt: den har bare bildeverktøyene. */
const ALL_ROLES = [
  "les",
  "kunnskap",
  "kontroll",
  "koordinator",
] as const satisfies readonly AgentRole[];
const WORKER_ROLES = [
  "kunnskap",
  "kontroll",
  "koordinator",
] as const satisfies readonly AgentRole[];

const ok = (data: unknown): ActionResult => ({ ok: true, data });
const fail = (code: string, message: string, details?: unknown): ActionResult => ({
  ok: false,
  code,
  message,
  details,
});

/** Norske forklaringer av køens avvisningskoder, så agenten vet hva den skal gjøre videre. */
const QUEUE_REJECTION_MESSAGES: Record<string, string> = {
  forbidden: "Nøkkelen din har ikke lov til dette.",
  not_found: "Fant ingen oppgave med denne id-en.",
  not_claimed: "Oppgaven er ikke reservert lenger. Hent en ny med claim_task.",
  stale_claim: "Håndtaket er utdatert (oppgaven er tatt ut på nytt). Ikke lever på denne oppgaven.",
  lease_expired: "Leien har gått ut. Ta oppgaven ut på nytt med claim_task før du leverer.",
  invalid_reason:
    "Ugyldig grunn. Bruk blocked, could_not_complete, out_of_time eller not_attempted.",
  not_blocked: "Oppgaven er ikke blokkert lenger, så det er ingenting å svare på.",
  invalid_answer: "Svaret må ha tekst (høyst 2000 tegn).",
};

function fromQueue<T>(outcome: QueueOutcome<T>, map: (value: T) => unknown): ActionResult {
  if (!outcome.ok) {
    return fail(outcome.code, QUEUE_REJECTION_MESSAGES[outcome.code] ?? "Avvist av køen.");
  }
  return ok(map(outcome.value));
}

/**
 * Fjerner interne felt før en oppgave sendes ut: håndtaket i resultatet, og håndtaket for et aktivt
 * uttak når kalleren ikke er den som har uttaket (ellers kunne andre levere i dens navn).
 */
function presentTask(task: AgentTask, caller: Caller): AgentTask {
  const ownsClaim = task.claimedBy !== null && task.claimedBy === caller.keyId;
  let result = task.result;
  if (result && "_claim_token" in result) {
    const { _claim_token: _omit, ...rest } = result;
    result = rest;
  }
  return { ...task, result, claimToken: ownsClaim ? task.claimToken : null };
}

/** Normaliserer tekst for enkel, forutsigbar søking (små bokstaver, NFKC, ett mellomrom). */
export function normalizeSearchText(value: string): string {
  return value.normalize("NFKC").toLocaleLowerCase("nb-NO").replace(/\s+/g, " ").trim();
}

const Lookup = z.string().trim().min(1).max(200);

function findByIdOrSlug<T extends { id: string; slug: string }>(
  items: T[],
  key: string,
): T | undefined {
  return items.find((item) => item.id === key || item.slug === key);
}

function summarizeRecipe(recipe: Recipe) {
  return { id: recipe.id, slug: recipe.slug, title: recipe.title, status: recipe.status };
}

function summarizeIngredient(ports: AgentApiPorts, ingredient: Ingredient, aliases: string[]) {
  return {
    id: ingredientIdFor(ports, ingredient),
    databaseId: ingredient.id,
    slug: ingredient.slug,
    name: ingredient.canonicalName,
    category: ingredient.category,
    aliases,
  };
}

/** Grupperer bevis per dimensjon med kilde og confidence – det agenten trenger for å se hull. */
function summarizeEvidence(evidence: EvidenceItem[]) {
  const byDimension = new Map<string, EvidenceItem[]>();
  for (const item of evidence) {
    const key = item.dimension ?? "beskrivende";
    byDimension.set(key, [...(byDimension.get(key) ?? []), item]);
  }
  return [...byDimension.entries()].map(([dimension, items]) => ({
    dimension,
    count: items.length,
    sources: [...new Set(items.map((item) => item.source.title))],
    minConfidence: Math.min(...items.map((item) => item.confidence)),
    items: items.slice(0, 50).map((item) => ({
      id: item.id,
      claim: item.claim,
      value: item.value,
      valueUnit: item.valueUnit,
      valueBasis: item.valueBasis,
      confidence: item.confidence,
      source: item.source.title,
      retrievedAt: item.retrievedAt,
    })),
  }));
}

/**
 * Dimensjonene agenter kan fylle selv i piloten (ADR 0177, trinn A): oppslaget er et valg i et versjonert
 * kildesnapshot i repoet, og tallene bygges deterministisk av koden. Næring fylles som datalån fra en
 * korpus-ingrediens med egne Matvaretabellen-tall. For pris velger agenten varer i Kassalapp
 * (strekkoder), og koden henter dem på nytt og lagrer en versjonert prisrad (`priceActions.ts`).
 */
export const AGENT_FILLABLE_GAP_DIMENSIONS = [
  "environment",
  "welfare",
  "nutrition",
  "price",
] as const;
const FillableGapDimension = z.enum(AGENT_FILLABLE_GAP_DIMENSIONS);
type FillableGapDimension = z.infer<typeof FillableGapDimension>;

const GAP_NOT_FILLABLE_REASON: Record<string, string> = {};

const GAP_LEASE_SECONDS = 900;

function gapPortOrFail(ports: AgentApiPorts): GapPort | ActionResult {
  return ports.gaps ?? fail("unavailable", "Hull-oversikten er ikke tilgjengelig her.");
}

function isActionResult(value: unknown): value is ActionResult {
  return typeof value === "object" && value !== null && "ok" in value;
}

/** Hvorfor en agent ikke kan fylle hullet, eller null når den kan. Én regel for list_gaps og enqueue. */
function gapBlockedReason(gap: OpenGap): string | null {
  if (!(AGENT_FILLABLE_GAP_DIMENSIONS as readonly string[]).includes(gap.dimension)) {
    return GAP_NOT_FILLABLE_REASON[gap.dimension] ?? "Ikke støttet ennå.";
  }
  return gap.agentBlockedReason ?? null;
}

/** Rollen kan ta ut oppgaven (samme regel som `agent_claim_task` i databasen). */
function canClaim(role: AgentRole, kind: AgentTaskKind): boolean {
  return role !== "les" && (role === "kontroll") === (kind === "quality_check");
}

/** Oppgaven er ledig: venter, eller leien er utløpt, og har forsøk igjen (samme regel som databasen). */
function isClaimable(task: AgentTask, now: number): boolean {
  const leaseExpired =
    task.status === "claimed" &&
    task.leaseExpiresAt !== null &&
    Date.parse(task.leaseExpiresAt) < now;
  return (task.status === "pending" || leaseExpired) && task.attempts < task.maxAttempts;
}

/**
 * Hva kalleren kan ta ut nå, samlet per type. `subjectDetail` er hulltypen («price») eller
 * «new_ingredient» for ingredienser; for oppskrifter er den en intern id og utelates.
 */
async function summarizeReadyTasks(ports: AgentApiPorts, caller: Caller) {
  const kinds = AgentTaskKind.options.filter((kind) => canClaim(caller.role, kind));
  if (kinds.length === 0) return [];
  const now = Date.now();
  const tasks = (await listAllTasks(ports, { statuses: ["pending", "claimed"], kinds })).filter(
    (task) => isClaimable(task, now),
  );
  const groups = new Map<
    string,
    { kind: AgentTaskKind; subjectDetail?: string; count: number; oldestCreatedAt: string }
  >();
  for (const task of tasks) {
    const subjectDetail = task.subjectType === "ingredient" ? task.subjectDetail : "";
    const key = `${task.kind}|${subjectDetail}`;
    const group = groups.get(key) ?? {
      kind: task.kind,
      ...(subjectDetail ? { subjectDetail } : {}),
      count: 0,
      oldestCreatedAt: task.createdAt,
    };
    group.count += 1;
    if (task.createdAt < group.oldestCreatedAt) group.oldestCreatedAt = task.createdAt;
    groups.set(key, group);
  }
  return [...groups.values()];
}

function presentGap(gap: OpenGap, mark: GapNotApplicableMark | undefined) {
  const { agentBlockedReason: _omit, ...rest } = gap;
  return { ...rest, ...describeGapState(gapBlockedReason(gap), mark) };
}

/**
 * Lovlige oppslag per dimensjon: produktkategorier i P&N-snapshotet (miljø), kildedyr i velferdsregisteret
 * (dyrevelferd) eller id-en til en ingrediens med egne Matvaretabellen-tall å låne næring fra (næring).
 */
function gapLookupOptions(
  dimension: FillableGapDimension,
  ingredient: WelfareAnimalSubject = {},
): string[] {
  if (dimension === "price") return []; // Ingen fast liste: strekkoder fra price_candidates.
  if (dimension === "environment") return pooreNemecekProducts.map((product) => product.product);
  if (dimension === "nutrition") return NUTRITION_LENDERS.map((lender) => lender.id);
  return WelfareSourceAnimal.options.filter(
    (animal) => welfareAnimalRejection(ingredient, animal) === null,
  );
}

/** Er oppslaget lovlig for dimensjonen? Koden henter tallene; ukjente oppslag avvises før noe skrives. */
function isValidGapLookup(dimension: FillableGapDimension, lookupKey: string): boolean {
  if (dimension === "price") return parseMarkedPriceLookupKey(lookupKey) !== null;
  if (dimension === "environment") return isCompleteEnvironmentLookup(lookupKey);
  if (gapLookupOptions(dimension).includes(lookupKey)) return true;
  return dimension === "nutrition" && nutritionTableLookup(lookupKey) !== null;
}

/** Hva agenten skal gjøre når oppslaget ikke er lovlig. */
const INVALID_LOOKUP_MESSAGES: Record<FillableGapDimension, string> = {
  price: PRICE_LOOKUP_KEY_RULE,
  nutrition:
    "Ukjent oppslag. Gi id-en til en utlåner fra gap_options, eller «mvt:<matvarekode>» fra nutrition_candidates. Mangler Matvaretabellen matvaren: «fdc:<id>» fra nutrition_candidates med source «usda».",
  environment:
    "Oppslaget er ukjent eller ufullstendig. Poore & Nemecek har ikke økotoksisitet, så gi «<kategori>+agb:<kode>»: kategorien fra gap_options og raden for samme vare (eller nærmeste) fra environment_candidates, f.eks. «Cheese+agb:19590». Passer ingen kategori, gi bare «agb:<kode>».",
  welfare: "Ukjent oppslag. Velg et av valgene fra gap_options.",
};

/** Klimavalgene med tall, så et valg kan vurderes uten å fylle hullet først. */
const POORE_NEMECEK_OPTIONS = pooreNemecekProducts.map((product) => ({
  lookupKey: product.product,
  kgCo2ePerKg: product.kgCo2ePerKg,
  m2LandPerKg: product.m2LandPerKg,
  lWaterScarcityPerKg: product.lWaterScarcityPerKg,
}));

const NUTRITION_MATCH_RULE =
  "Næring krever match: «same_food» når matvaren er samme matvare som ingrediensen (samme råvare og bearbeiding, eventuelt under et annet navn), ellers «proxy» (stedfortreder). En stedfortreder lagres med lavere sikkerhet. Er du i tvil, bruk proxy.";

const USDA_LAST_RESORT_RULE =
  "USDA («fdc:») kan bare brukes når Matvaretabellen mangler matvaren. Søk der først med flere ord, og skriv i attempts hvilke ord du prøvde og hvorfor treffene ikke passet. Kontrolløren ser listen.";

export const ACTIONS = [
  defineAction({
    name: "overview",
    description:
      "Kort oversikt: hvem du er (rolle), hvor mye som venter i agentkøen per type og status, hva du kan ta ut nå (ready: type, subjectDetail, antall og hvor lenge den eldste har ventet) og hvor mye innhold som finnes. Start hver økt med denne. Kontrollør: ready viser hva som venter på kontroll; tom liste betyr ingenting.",
    roles: ALL_ROLES,
    input: z.object({}).strict(),
    handler: async (ports, caller) => {
      const [counts, ready, recipes, ingredients] = await Promise.all([
        ports.queue.counts(),
        summarizeReadyTasks(ports, caller),
        ports.content.listRecipes(),
        ports.content.listIngredients(),
      ]);
      return ok({
        caller: { label: caller.label, role: caller.role },
        queue: counts,
        ready,
        content: {
          recipes: recipes.length,
          publishedRecipes: recipes.filter((recipe) => recipe.status === "published").length,
          ingredients: ingredients.length,
        },
      });
    },
  }),
  defineAction({
    name: "search",
    description:
      "Søk i oppskrifter (tittel/slug) og ingredienser (navn/slug/aliaser, eller strekkode på en vare prisen bygger på). Bruk før du oppretter noe nytt, så du ikke lager duplikater.",
    roles: ALL_ROLES,
    input: z
      .object({
        query: z.string().trim().min(1).max(200),
        type: z.enum(["all", "recipe", "ingredient"]).default("all"),
        limit: z.number().int().min(1).max(100).default(20),
      })
      .strict(),
    handler: async (ports, _caller, input) => {
      const needle = normalizeSearchText(input.query);
      const matches = (values: string[]) =>
        values.some((value) => normalizeSearchText(value).includes(needle));
      const [recipes, ingredients, aliases, barcodeKeys] = await Promise.all([
        input.type === "ingredient" ? Promise.resolve([]) : ports.content.listRecipes(),
        input.type === "recipe" ? Promise.resolve([]) : ports.content.listIngredients(),
        input.type === "recipe" ? Promise.resolve([]) : ports.content.listAliases(),
        input.type === "recipe"
          ? Promise.resolve(new Set<string>())
          : ingredientKeysForBarcodeQuery(ports, input.query),
      ]);
      const aliasesByIngredient = groupAliases(aliases);
      return ok({
        recipes: recipes
          .filter((recipe) => matches([recipe.title, recipe.slug]))
          .slice(0, input.limit)
          .map(summarizeRecipe),
        ingredients: ingredients
          .filter(
            (ingredient) =>
              ingredientKeys(ports, ingredient).some((key) => barcodeKeys.has(key)) ||
              matches([
                ingredient.canonicalName,
                ingredient.slug,
                ...(aliasesByIngredient.get(ingredient.id) ?? []),
              ]),
          )
          .slice(0, input.limit)
          .map((ingredient) =>
            summarizeIngredient(ports, ingredient, aliasesByIngredient.get(ingredient.id) ?? []),
          ),
      });
    },
  }),
  defineAction({
    name: "get_recipe",
    description:
      "Hent én oppskrift (id eller slug) med ingredienslinjer, steg, kategorier (måltid, serveringsrolle og rettstype), kilde og status, slik leseren får den: har redaktøren endret oppskriften, er endringen lagt på, og editorOverride sier hva som er endret og viser ingredienslinjene før endringen. editorOverride null = ingen redaktørendring; unavailable = endringene kunne ikke leses, og da kan nettstedet vise en annen versjon.",
    roles: ALL_ROLES,
    input: z.object({ recipe: Lookup }).strict(),
    handler: async (ports, _caller, input) => {
      const recipe = findByIdOrSlug(await ports.content.listRecipes(), input.recipe);
      if (!recipe) return fail("not_found", `Fant ingen oppskrift «${input.recipe}». Bruk search.`);
      return ok(await effectiveRecipeForAgent(ports, recipe));
    },
  }),
  defineAction({
    name: "get_ingredient",
    description:
      "Hent én ingrediens (id eller slug) med aliaser (synonymer), searchTerms (ord som bare brukes i prissøket), gjeldende pris (kr/kg, vare, strekkoder og søkeordet den ble funnet med), gjeldende næringstall per 100 g med kilde (egen rad, versjonert Matvaretabellen-rad eller lån; bruk dem når du kontrollerer en næringsfylling; null = ingen næring; unavailable = kunne ikke leses, da gir du fra deg oppgaven med release_task i stedet for å underkjenne), environment og welfare: gjeldende klima- og dyrevelferdstall med kilde, confidence og begrunnelsen for valget, også når de er fylt gjennom køen (welfare.classification viser kildedyret og hvorfor det ble valgt; bruk dem når du kontrollerer en fylling; null = ingen tall; unavailable som for næring), mass: vekten som gjør ts, ss, dl og stk om til gram i oppskriftene (tetthet i g/ml, gram per stykk og gram per skive) med kilde, grunnlag og om den er lest av en stedfortreder (null = ingen slik vekt, unavailable = kunne ikke leses), øvrige bevis gruppert per dimensjon (kilde, confidence, verdier) og rules: repo-eiers avgjørelser som gjelder ingrediensen (følg dem). id er den samme som i hull, oppgaver (subjectId) og på ingredienssiden; databaseId er bare lagring.",
    roles: ALL_ROLES,
    input: z.object({ ingredient: Lookup }).strict(),
    handler: async (ports, _caller, input) => {
      const ingredient = findIngredient(
        ports,
        await ports.content.listIngredients(),
        input.ingredient,
      );
      if (!ingredient) {
        return fail(
          "not_found",
          `Fant ingen ingrediens «${input.ingredient}». Bruk id-en fra hullet eller oppgaven (subjectId), eller search. Er den helt ny fra en kjøring, må koordinatoren først kalle enqueue_new_ingredient_tasks, som legger den i databasen.`,
        );
      }
      const id = ingredientIdFor(ports, ingredient);
      const [aliases, searchTerms, evidence, price, nutrition, impact, mass, rules] =
        await Promise.all([
          ports.content.listAliases(),
          searchTermsFor(ports, ingredient.id),
          ports.content.listEvidenceForSubject(ingredient.id),
          ingredientPriceForAgent(ports, { id, slug: ingredient.slug }),
          ingredientNutritionForAgent(ports, { id, slug: ingredient.slug }),
          ingredientImpactForAgent(ports, { id, slug: ingredient.slug }),
          ingredientMassForAgent(ports, ingredient),
          applicableRulesForIngredient(ports, ingredient),
        ]);
      return ok({
        ingredient: { ...ingredient, id, databaseId: ingredient.id },
        aliases: groupAliases(aliases).get(ingredient.id) ?? [],
        searchTerms,
        price,
        nutrition,
        ...impact,
        ...mass,
        evidence: summarizeEvidence(evidence),
        ...rules,
      });
    },
  }),
  defineAction({
    name: "list_tasks",
    description:
      "List oppgaver i agentkøen. Standard: ledige og blokkerte. Bruk claim_task for å ta en oppgave – list_tasks reserverer ingenting.",
    roles: ALL_ROLES,
    input: z
      .object({
        statuses: z.array(AgentTaskStatus).min(1).default(["pending", "blocked"]),
        kinds: z.array(AgentTaskKind).min(1).optional(),
        limit: z.number().int().min(1).max(200).default(50),
      })
      .strict(),
    handler: async (ports, caller, input) =>
      ok((await ports.queue.list(input)).map((task) => presentTask(task, caller))),
  }),
  defineAction({
    name: "get_task",
    description:
      "Hent én oppgave med all kontekst (payload, forsøk, siste merknad, resultat) og rules: repo-eiers avgjørelser som gjelder oppgaven (følg dem).",
    roles: ALL_ROLES,
    input: z.object({ taskId: z.string().uuid() }).strict(),
    handler: async (ports, caller, input) => {
      const task = await ports.queue.get(input.taskId);
      return task
        ? ok({ ...presentTask(task, caller), ...(await rulesForTask(ports, task)) })
        : fail("not_found", QUEUE_REJECTION_MESSAGES.not_found ?? "");
    },
  }),
  defineAction({
    name: "claim_task",
    description:
      'Ta ut neste ledige oppgave med leie (standard 15 min). kinds og subjectDetails avgrenser hva du får, f.eks. kinds ["fill_gap"] med subjectDetails ["price"] for prishull, eller subjectDetails ["new_ingredient"] for kontroll av nye ingredienser (ready i overview viser hva som finnes). Du får et håndtak (claimToken) som må brukes ved forlengelse, frigivelse og levering, og rules: repo-eiers avgjørelser som gjelder oppgaven (følg dem). Ingen ledige: claimed=false.',
    roles: WORKER_ROLES,
    loggedByQueue: true,
    input: z
      .object({
        kinds: z.array(AgentTaskKind).min(1).optional(),
        subjectDetails: z.array(z.string().trim().min(1).max(200)).min(1).max(20).optional(),
        leaseSeconds: z.number().int().min(60).max(7200).default(900),
      })
      .strict(),
    handler: async (ports, caller, input) => {
      const outcome = await ports.queue.claim(
        caller.keyId,
        input.kinds ?? null,
        input.leaseSeconds,
        input.subjectDetails,
      );
      const rules =
        outcome.ok && outcome.value.task ? await rulesForTask(ports, outcome.value.task) : {};
      return fromQueue(outcome, (value) => ({
        claimed: value.claimed,
        task: value.task ? presentTask(value.task, caller) : undefined,
        ...(value.task ? rules : {}),
      }));
    },
  }),
  defineAction({
    name: "heartbeat_task",
    description: "Forleng leien på en oppgave du jobber med.",
    roles: WORKER_ROLES,
    loggedByQueue: true,
    input: z
      .object({
        taskId: z.string().uuid(),
        claimToken: z.string().uuid(),
        leaseSeconds: z.number().int().min(60).max(7200).default(900),
      })
      .strict(),
    handler: async (ports, caller, input) =>
      fromQueue(
        await ports.queue.heartbeat(
          caller.keyId,
          input.taskId,
          input.claimToken,
          input.leaseSeconds,
        ),
        (task) => presentTask(task, caller),
      ),
  }),
  defineAction({
    name: "release_task",
    description:
      "Gi fra deg en oppgave du ikke fullfører. Grunn: blocked (trenger avklaring/avhengighet), could_not_complete (prøvd uten hell), out_of_time (påbegynt, men ikke ferdig) eller not_attempted (ikke prøvd, eller må vente litt; bruker ikke opp et forsøk). De andre grunnene teller mot maks forsøk. Oppgaven går bakerst i køen. Skriv i note hva du prøvde, eller hva den venter på.",
    roles: WORKER_ROLES,
    loggedByQueue: true,
    input: z
      .object({
        taskId: z.string().uuid(),
        claimToken: z.string().uuid(),
        reason: AgentTaskReleaseReason,
        note: z.string().trim().min(1).max(2000),
      })
      .strict(),
    handler: async (ports, caller, input) =>
      fromQueue(
        await ports.queue.release(
          caller.keyId,
          input.taskId,
          input.claimToken,
          input.reason,
          input.note,
        ),
        (task) => presentTask(task, caller),
      ),
  }),
  defineAction({
    name: "complete_task",
    description:
      "Lever en oppgave du har reservert, med oppsummering, forsøk og referanser. Idempotent: samme levering to ganger registreres bare én gang.",
    roles: WORKER_ROLES,
    loggedByQueue: true,
    input: z
      .object({
        taskId: z.string().uuid(),
        claimToken: z.string().uuid(),
        result: AgentTaskCompletion,
      })
      .strict(),
    handler: async (ports, caller, input) =>
      fromQueue(
        await ports.queue.complete(caller.keyId, input.taskId, input.claimToken, input.result),
        (value) => ({
          alreadyRecorded: value.alreadyRecorded,
          task: presentTask(value.task, caller),
        }),
      ),
  }),
  defineAction({
    name: "enqueue_task",
    description:
      "Legg en oppgave i køen (kun koordinator). Idempotent: finnes en aktiv oppgave av samme type på samme gjenstand, returneres den.",
    roles: ["koordinator"],
    input: z
      .object({
        kind: AgentTaskKind,
        subjectType: AgentTaskSubjectType,
        subjectId: z.string().trim().min(1).max(200),
        subjectDetail: z.string().trim().max(200).default(""),
        payload: z.record(z.string(), z.unknown()).default({}),
        priority: z.number().int().min(-100).max(100).default(0),
      })
      .strict(),
    handler: async (ports, caller, input) => {
      const { created, task } = await ports.queue.enqueue({ ...input, createdBy: caller.label });
      return ok({ created, task: presentTask(task, caller) });
    },
  }),
  defineAction({
    name: "list_gaps",
    description:
      "Åpne hull: ingredienser som mangler klima-/miljøtall, dyrevelferd, pris eller næring, målt likt med ingredienssiden. state skiller hullene: fillable (du kan fylle det selv), needs_human (agenter kan ikke fylle det; whyNot forklarer), awaiting_review (merket «ikke aktuelt», venter på kontroll) og not_applicable (godkjent som ikke aktuelt, vises bare når du ber om det med states). openInRecipes: hullet er godkjent som ikke aktuelt i små mengder, men disse oppskriftene bruker mer enn 1 ss, så næringen må fylles. counts teller alle tilstandene.",
    roles: ALL_ROLES,
    input: z
      .object({
        dimension: IngredientGapDimension.optional(),
        states: z
          .array(GapState)
          .min(1)
          .default([...DEFAULT_LISTED_GAP_STATES]),
        limit: z.number().int().min(1).max(500).default(100),
      })
      .strict(),
    handler: async (ports, _caller, input) => {
      const gaps = gapPortOrFail(ports);
      if (isActionResult(gaps)) return gaps;
      const all = await gaps.listOpenGaps();
      const marks = await loadMarksByGap(ports, all);
      const presented = all
        .filter((gap) => !input.dimension || gap.dimension === input.dimension)
        .map((gap) => presentGap(gap, marks.get(gapKey(gap.ingredientId, gap.dimension))));
      const counts = Object.fromEntries(
        GapState.options.map((state) => [
          state,
          presented.filter((gap) => gap.state === state).length,
        ]),
      );
      const wanted = new Set<string>(input.states);
      const listed = presented.filter((gap) => wanted.has(gap.state));
      return ok({ total: listed.length, counts, gaps: listed.slice(0, input.limit) });
    },
  }),
  defineAction({
    name: "gap_options",
    description:
      "Lovlige valg når du fyller et hull: produktkategoriene i Poore & Nemecek-snapshotet (miljø; products viser tallene per kg. lookupKey er «<kategori>+agb:<kode>», der koden er raden fra environment_candidates som gir økotoksisiteten. Passer ingen kategori forsvarlig, gi bare «agb:<kode>»), kildedyrene i velferdsregisteret (dyrevelferd), ingrediensene med egne Matvaretabellen-tall som næring kan lånes fra (næring; bruk id-en som lookupKey, navnene står i lenders; passer ingen, søk med nutrition_candidates og gi «mvt:<matvarekode>», eller «fdc:<id>» når Matvaretabellen mangler matvaren) eller hvordan du velger varer i Kassalapp (pris). Gi ingrediensnavnet for å få kodens forslag som startpunkt – vurder det selv, det kan være feil.",
    roles: ALL_ROLES,
    input: z
      .object({
        dimension: FillableGapDimension,
        ingredientName: z.string().trim().min(1).max(200).optional(),
        category: IngredientCategory.optional(),
      })
      .strict(),
    handler: async (_ports, _caller, input) => {
      const suggested =
        input.dimension === "environment" && input.ingredientName
          ? (suggestPooreNemecekProduct(input.ingredientName, input.category) ?? null)
          : null;
      return ok({
        dimension: input.dimension,
        options: gapLookupOptions(input.dimension, {
          category: input.category,
          canonicalName: input.ingredientName,
        }),
        ...(input.dimension === "nutrition" ? { lenders: NUTRITION_LENDERS } : {}),
        ...(input.dimension === "environment" ? { products: POORE_NEMECEK_OPTIONS } : {}),
        suggested,
        ...(input.dimension === "price" ? PRICE_GAP_OPTIONS_NOTE : {}),
      });
    },
  }),
  defineAction({
    name: "environment_candidates",
    description:
      "Søk i AGRIBALYSE 3.2. Raden brukes på to måter i fill_gap: til økotoksisiteten, som Poore & Nemecek ikke har («<P&N-kategori>+agb:<kode>», f.eks. «Cheese+agb:19590»), eller til alle tallene når P&N ikke har en forsvarlig kategori («agb:<kode>»). Velg samme vare, eller den nærmeste, og si i begrunnelsen når den er en stedfortreder. Navnene er franske og engelske, så søk med «mustard», «maple syrup» eller «miel». Du får lookupKey («agb:<kode>») og tallene per kg. Bruk AGRIBALYSE alene bare når ingen P&N-kategori passer, eller når den nærmeste beslektede ingrediensen alt bruker AGRIBALYSE (så like varer måles likt), og skriv hvorfor i begrunnelsen. Tallene lagres med lavere sikkerhet (0,5). Sammenlign med nære rader: avviker ett av tallene mye fra en nesten lik vare, si fra i begrunnelsen. dqr er kildens egen datakvalitet (1 best, 5 dårligst).",
    roles: ALL_ROLES,
    input: z.object({ query: z.string().trim().min(2).max(100) }).strict(),
    handler: async (_ports, _caller, input) =>
      ok({
        query: input.query,
        candidates: searchAgribalyseProducts(input.query).map((product) => ({
          lookupKey: agribalyseLookupKey(product),
          name: product.product,
          nameEn: product.productEn,
          group: product.group,
          dqr: product.dqr,
          kgCo2ePerKg: product.kgCo2ePerKg,
          ctuePerKg: product.ctuePerKg,
          lWaterScarcityPerKg: Math.round(product.m3WaterScarcityPerKg * 1000),
        })),
      }),
  }),
  defineAction({
    name: "nutrition_candidates",
    description:
      "Søk i Matvaretabellens katalog etter matvarer som passer en ingrediens (prøv flere søkeord: «mozzarella», «ost, mozzarella»). Du får matvarekode, navn og hovedtallene per 100 g (nutrientsPer100g; null = ikke oppgitt i kilden) målene kilden har vekt for (portions, «1 dl = 55 g») og hvor mye av varen som spises (ediblePercent, uten bein, skall og skrell; null = ikke oppgitt), rangert. Har en matvare lenderId, finnes den alt i korpuset: lån næringen med lookupKey = lenderId. Ellers fyller du næringshullet med fill_gap og lookupKey «mvt:<matvarekode>»; koden henter matvaren fra Matvaretabellen og lagrer tallene. Velg den mest generiske, rå basisvaren som tilsvarer ingrediensen, og oppgi i match om den er samme matvare eller en stedfortreder. Mangler Matvaretabellen matvaren, søk med source «usda» og engelske ord («hot sauce»): du får rader fra USDA FoodData Central med lookupKey «fdc:<id>», bare til næring. Det er amerikanske varer: unngå berikede («enriched», «fortified») og merkevarer når det finnes en vanlig.",
    roles: ["kunnskap", "kontroll", "koordinator"],
    input: z
      .object({
        query: z.string().trim().min(2).max(100),
        source: z.enum(["matvaretabellen", "usda"]).default("matvaretabellen"),
      })
      .strict(),
    handler: async (ports, _caller, input) => {
      const gaps = gapPortOrFail(ports);
      if (isActionResult(gaps)) return gaps;
      if (!gaps.nutritionCandidates) {
        return fail("unavailable", "Søk i næringstabellene er ikke tilgjengelig her.");
      }
      const table = input.source === "usda" ? USDA_TABLE : MATVARETABELLEN_TABLE;
      const result = await gaps.nutritionCandidates(input.query, input.source);
      return result.ok
        ? ok({
            query: input.query,
            source: table.title,
            candidates: result.candidates.map((candidate) => ({
              lookupKey: candidate.lenderId ?? `${table.lookupPrefix}${candidate.foodId}`,
              ...candidate,
            })),
          })
        : fail(result.code, result.message);
    },
  }),
  defineAction({
    name: "enqueue_gap_tasks",
    description:
      "Legg åpne hull som agenten kan fylle (agentCanFill) inn i køen som fill_gap-oppgaver (kun koordinator). Idempotent: hull som alt har en aktiv oppgave, hoppes over. Ledige oppgaver for hull som ikke finnes lenger, avbrytes (cancelled).",
    roles: ["koordinator"],
    input: z
      .object({
        dimensions: z
          .array(FillableGapDimension)
          .min(1)
          .default([...AGENT_FILLABLE_GAP_DIMENSIONS]),
        limit: z.number().int().min(1).max(200).default(50),
      })
      .strict(),
    handler: async (ports, caller, input) => {
      const gaps = gapPortOrFail(ports);
      if (isActionResult(gaps)) return gaps;
      const wanted = new Set<string>(input.dimensions);
      // Bare hull agenten faktisk kan fylle; ærlige hull og ikke-kvalifiserte ingredienser blir hos mennesker.
      const all = await gaps.listOpenGaps();
      const marks = await loadMarksByGap(ports, all);
      const open = all.filter(
        (gap) =>
          wanted.has(gap.dimension) &&
          gapBlockedReason(gap) === null &&
          !marks.has(gapKey(gap.ingredientId, gap.dimension)),
      );
      const cancelled = await cancelTasksWithoutGap(ports, input.dimensions, all, marks);
      // Hull med en aktiv oppgave (også blokkerte) teller ikke mot grensen, så de ikke stenger for resten.
      let created = 0;
      let considered = 0;
      for (const gap of open) {
        if (created >= input.limit) break;
        considered += 1;
        const result = await ports.queue.enqueue({
          kind: "fill_gap",
          subjectType: "ingredient",
          subjectId: gap.ingredientId,
          subjectDetail: gap.dimension,
          payload: {
            name: gap.name,
            slug: gap.slug,
            category: gap.category,
            ...(gap.openInRecipes ? { openInRecipes: gap.openInRecipes } : {}),
          },
          priority: 0,
          createdBy: caller.label,
        });
        if (result.created) created += 1;
      }
      return ok({
        considered,
        created,
        alreadyQueued: considered - created,
        remaining: open.length - considered,
        cancelled,
      });
    },
  }),
  defineAction({
    name: "fill_gap",
    description:
      "Fyll hullet i en fill_gap-oppgave du har reservert: velg oppslag fra gap_options og begrunn valget. Koden bygger tallene fra kildesnapshotet, lagrer dem, leverer oppgaven og legger en kontrolloppgave til en uavhengig kontrollør. For næring: oppgi også match, «same_food» (samme matvare) eller «proxy» (stedfortreder, lagres med lavere sikkerhet). Tall fra USDA («fdc:<id>») krever attempts: søkene som viser at Matvaretabellen mangler matvaren. For pris: oppgi også searchTerm, ordet som fant varen (matchedTerms i price_candidates). Avvises valget, beholder du oppgaven og kan prøve et annet oppslag eller gi den fra deg.",
    roles: ["kunnskap", "koordinator"],
    input: z
      .object({
        taskId: z.string().uuid(),
        claimToken: z.string().uuid(),
        lookupKey: z.string().trim().min(1).max(PRICE_LOOKUP_KEY_MAX_LENGTH),
        rationale: z.string().trim().min(10).max(2000),
        match: NutritionMatch.optional(),
        searchTerm: PriceSearchTerm.optional(),
        attempts: z.array(z.string().trim().min(1).max(500)).max(20).default([]),
      })
      .strict(),
    handler: async (ports, caller, input) => {
      const gaps = gapPortOrFail(ports);
      if (isActionResult(gaps)) return gaps;
      const task = await ports.queue.get(input.taskId);
      if (!task)
        return fail("not_found", QUEUE_REJECTION_MESSAGES.not_found ?? "Fant ikke oppgaven.");
      const dimension = FillableGapDimension.safeParse(task.subjectDetail);
      if (task.kind !== "fill_gap" || task.subjectType !== "ingredient" || !dimension.success) {
        return fail(
          "wrong_task",
          "Dette er ikke en fill_gap-oppgave for et hull agenter kan fylle.",
        );
      }
      if (input.searchTerm !== undefined && dimension.data !== "price") {
        return fail("invalid_input", "searchTerm gjelder bare pris.");
      }
      if (input.match !== undefined && dimension.data !== "nutrition") {
        return fail("invalid_input", "match gjelder bare næring.");
      }
      if (!isValidGapLookup(dimension.data, input.lookupKey)) {
        return fail("invalid_lookup", INVALID_LOOKUP_MESSAGES[dimension.data], {
          dimension: dimension.data,
        });
      }
      if (input.match === undefined && dimension.data === "nutrition") {
        return fail("invalid_input", NUTRITION_MATCH_RULE);
      }
      if (
        dimension.data === "nutrition" &&
        nutritionTableLookup(input.lookupKey)?.table === USDA_TABLE &&
        input.attempts.length === 0
      ) {
        return fail("invalid_input", USDA_LAST_RESORT_RULE);
      }
      // Bekreft (og forleng) uttaket før noe skrives, så bare den som har oppgaven kan fylle hullet.
      const held = await ports.queue.heartbeat(
        caller.keyId,
        input.taskId,
        input.claimToken,
        GAP_LEASE_SECONDS,
      );
      if (!held.ok) return fromQueue(held, () => null);

      const filled = await gaps.fillGap({
        ingredientId: task.subjectId,
        dimension: dimension.data,
        lookupKey: input.lookupKey,
        rationale: input.rationale,
        filledBy: caller.label,
        ...(input.match !== undefined ? { nutritionMatch: input.match } : {}),
        ...(input.searchTerm !== undefined ? { searchTerm: input.searchTerm } : {}),
      });
      const orderReview = (payload: Record<string, unknown>) =>
        ports.queue.enqueue({
          kind: "quality_check",
          subjectType: "ingredient",
          subjectId: task.subjectId,
          subjectDetail: dimension.data,
          // Navn og slug følger med, så en underkjent fylling som legges i kø på nytt fortsatt kan vises
          // og lenkes for redaktøren.
          payload: {
            fillTaskId: task.id,
            filledBy: caller.label,
            name: task.payload.name ?? null,
            slug: task.payload.slug ?? null,
            ...payload,
          },
          priority: 0,
          createdBy: caller.label,
        });

      if (!filled.ok) {
        if (filled.code === "already_covered") {
          // Et tidligere forsøk på denne oppgaven kan ha lagret uten å rekke å bestille kontroll.
          // Bestillingen er idempotent per ingrediens og dimensjon, så vi sikrer den alltid her.
          const review = await orderReview({
            note: "Hullet var allerede fylt da oppgaven ble prøvd på nytt.",
          });
          return fail(filled.code, filled.message, { qualityCheckTaskId: review.task.id });
        }
        return fail(filled.code, filled.message);
      }

      const fill = {
        dimension: dimension.data,
        lookupKey: input.lookupKey,
        rationale: input.rationale,
        ...(input.match !== undefined ? { match: input.match } : {}),
        ...(input.searchTerm !== undefined ? { searchTerm: input.searchTerm } : {}),
        stored: filled.stored,
      };
      // Bestill uavhengig kontroll FØR oppgaven leveres, så en feilet levering aldri etterlater en
      // fylling uten kontroll.
      // Oppsummeringen sier hvilken rad oppslaget er (navn på matvare eller AGRIBALYSE-rad).
      const review = await orderReview({
        ...fill,
        summary: filled.summary,
        ...(input.attempts.length > 0 ? { attempts: input.attempts } : {}),
      });
      const completed = await ports.queue.complete(caller.keyId, input.taskId, input.claimToken, {
        summary: filled.summary,
        attempts: input.attempts,
        references: [],
        fill,
      });
      return ok({
        stored: filled.stored,
        summary: filled.summary,
        completed: completed.ok,
        ...(completed.ok
          ? {}
          : {
              completionProblem:
                QUEUE_REJECTION_MESSAGES[completed.code] ?? "Oppgaven kunne ikke leveres.",
            }),
        qualityCheckTaskId: review.task.id,
      });
    },
  }),
  defineAction({
    name: "review_fill",
    description:
      "Uavhengig kontroll av en agentfylling (kun kontrollør), i en quality_check-oppgave du har reservert. approve godkjenner valget. Gjelder det pris, kontroller også at hver vare i lookupKey er riktig merket hel eller renset (get_ingredient viser prisen per spiselig kilo), og at koder skilt med «+» er samme slags vare (summary i payload viser navn og pris per butikk). Gjelder det næring, kontroller også match i payload: «same_food» gir full sikkerhet og skal bare brukes når det faktisk er samme matvare. Er tallene fra USDA (lookupKey «fdc:<id>»), søk selv i Matvaretabellen med nutrition_candidates, og underkjenn når den har matvaren eller en like god stedfortreder. Sammenlign også tallene med det kilden eller varedeklarasjonen tilsier. reject fjerner det som ble lagret, legger hullet tilbake i køen som ny fill_gap med begrunnelsen din, og leverer kontrolloppgaven. Med block=true (bare sammen med reject) legges hullet IKKE ut på nytt: det får en blokkert fill_gap med begrunnelsen din, som venter på at koordinatoren avklarer den (bruk det når et nytt forsøk sannsynligvis gjør samme feil, eller spørsmålet trenger en faglig avgjørelse).",
    roles: ["kontroll"],
    input: z
      .object({
        taskId: z.string().uuid(),
        claimToken: z.string().uuid(),
        verdict: z.enum(["approve", "reject"]),
        reason: z.string().trim().min(10).max(2000),
        block: z.boolean().default(false),
      })
      .strict()
      .refine((input) => !input.block || input.verdict === "reject", {
        message: "block kan bare brukes sammen med reject.",
        path: ["block"],
      }),
    handler: async (ports, caller, input) => {
      const gaps = gapPortOrFail(ports);
      if (isActionResult(gaps)) return gaps;
      const task = await ports.queue.get(input.taskId);
      if (!task)
        return fail("not_found", QUEUE_REJECTION_MESSAGES.not_found ?? "Fant ikke oppgaven.");
      const dimension = FillableGapDimension.safeParse(task.subjectDetail);
      if (
        task.kind !== "quality_check" ||
        task.subjectType !== "ingredient" ||
        !dimension.success
      ) {
        return fail("wrong_task", "Dette er ikke en kontrolloppgave for en agentfylling.");
      }
      const held = await ports.queue.heartbeat(
        caller.keyId,
        input.taskId,
        input.claimToken,
        GAP_LEASE_SECONDS,
      );
      if (!held.ok) return fromQueue(held, () => null);

      let requeuedTaskId: string | null = null;
      let blockedTaskId: string | null = null;
      if (input.verdict === "reject") {
        const { lookupKey, rationale } = task.payload;
        if (typeof lookupKey !== "string" || typeof rationale !== "string") {
          // Ukjent opphav (f.eks. hullet var fylt av andre da agenten prøvde på nytt): vi sletter ikke
          // noe vi ikke vet at en agent la inn.
          return fail(
            "unknown_origin",
            "Kontrolloppgaven sier ikke hvilket valg agenten gjorde, så ingenting kan fjernes trygt. Gi fra deg oppgaven med release_task (blocked) og beskriv hva som er galt.",
          );
        }
        const blockGap = input.block && task.payload.update !== true;
        // En agent som allerede har reservert hullet, ville fylt det på nytt uten å se begrunnelsen, og en
        // reservert oppgave kan ikke blokkeres. Avvis før noe fjernes, så kontrolloppgaven kan tas igjen.
        if (blockGap && (await hasClaimedFillTask(ports, task.subjectId, dimension.data))) {
          return fail(
            "fill_in_progress",
            "En agent jobber med dette hullet akkurat nå, så det kan ikke blokkeres. Ingenting er endret. Gi fra deg kontrolloppgaven med release_task (not_attempted) og prøv igjen senere.",
          );
        }
        const reverted = await gaps.revertFill({
          ingredientId: task.subjectId,
          dimension: dimension.data,
          lookupKey,
          rationale,
        });
        if (!reverted.ok) return fail(reverted.code, reverted.message);
        // Hullet er åpent igjen: ny fill_gap med kontrollørens begrunnelse, så neste forsøk velger annerledes.
        // Med block venter den blokkert på avklaring i stedet for å bli tatt ut av en agent med en gang.
        // En underkjent prisoppdatering (update_price) lar forrige versjon gjelde igjen: ingen ny fill_gap.
        if (task.payload.update !== true) {
          const next = await ports.queue.enqueue({
            ...rejectedFillTask({
              ingredientId: task.subjectId,
              dimension: dimension.data,
              payload: task.payload,
              rejected: { lookupKey, reason: input.reason },
              createdBy: caller.label,
            }),
            ...(blockGap ? { blocked: { reason: BLOCKED_BY_REVIEW, note: input.reason } } : {}),
          });
          // Rapporter bare blokkert når oppgaven faktisk står blokkert (en agent kan ha reservert hullet
          // mellom sjekken over og nå; da er den en vanlig oppgave i arbeid).
          if (next.task.status === "blocked" && blockGap) blockedTaskId = next.task.id;
          else requeuedTaskId = next.task.id;
        }
      }
      const completed = await ports.queue.complete(caller.keyId, input.taskId, input.claimToken, {
        summary:
          input.verdict === "approve"
            ? "Kontrollert og godkjent."
            : blockedTaskId
              ? "Underkjent og blokkert: fyllingen er fjernet, og hullet venter på avklaring."
              : "Underkjent: fyllingen er fjernet og hullet lagt tilbake i køen.",
        attempts: [],
        references: [],
        review: {
          verdict: input.verdict,
          reason: input.reason,
          requeuedTaskId,
          ...(blockedTaskId ? { blocked: true, blockedTaskId } : {}),
        },
      });
      return ok({
        verdict: input.verdict,
        requeuedTaskId,
        ...(blockedTaskId ? { blocked: true, blockedTaskId } : {}),
        completed: completed.ok,
        ...(completed.ok
          ? {}
          : {
              completionProblem:
                QUEUE_REJECTION_MESSAGES[completed.code] ?? "Oppgaven kunne ikke leveres.",
            }),
      });
    },
  }),
  ...PRICE_ACTIONS,
  ...borrowedWeightActions({ ok, fail, fromQueue }),
  listMissingImagesAction,
  getImageBriefAction,
  submitImageAction,
  listImageCandidatesAction,
  ...notApplicableActions({ blockedReason: gapBlockedReason, fail, ok, fromQueue }),
  ...clarificationActions({ ok, fail, fromQueue, presentTask }),
  ...newIngredientActions({ ok, fail, fromQueue }),
  ...recipeIssueActions({ ok, fail, fromQueue }),
  ...recipeMenuFactsActions({ ok, fail, fromQueue }),
  ...recipeDecisionActions({ ok, fail, fromQueue }),
  ...recipeImportActions({ ok, fail, fromQueue }),
  ...recipeFlowActions({ ok, fail, fromQueue }, callAction),
] as const;

/** Gjeldende næringstall for get_ingredient. Null når oppslaget ikke finnes her eller ingrediensen
 * ikke har næring; `unavailable` når tallene ikke kunne leses. */
async function ingredientNutritionForAgent(
  ports: AgentApiPorts,
  ingredient: { id: string; slug: string },
): Promise<IngredientCurrentNutrition | NutritionUnavailable | null> {
  if (!ports.gaps?.currentNutrition) return null;
  try {
    return await ports.gaps.currentNutrition(ingredient);
  } catch {
    return NUTRITION_UNAVAILABLE;
  }
}

/**
 * Klima- og dyrevelferdstallene for get_ingredient, på samme form som `evidence`, med begrunnelsen for
 * valget (`notes`). Null når ingrediensen ikke har tall; feltene mangler når oppslaget ikke finnes her.
 */
async function ingredientImpactForAgent(
  ports: AgentApiPorts,
  ingredient: { id: string; slug: string },
) {
  if (!ports.gaps?.currentImpact) return {};
  const impact = await ports.gaps.currentImpact(ingredient).catch(() => IMPACT_UNAVAILABLE);
  if ("unavailable" in impact) return { environment: impact, welfare: impact };
  const present = (items: EvidenceItem[]) => {
    const [summary] = summarizeEvidence(items);
    return summary ? { ...summary, notes: uniqueNotes(items) } : null;
  };
  const welfare = present(impact.welfare);
  return {
    environment: present(impact.environment),
    welfare:
      welfare && impact.welfareSource
        ? { ...welfare, classification: impact.welfareSource }
        : welfare,
  };
}

/** Vektene for get_ingredient (#700). Feltet mangler når oppslaget ikke finnes her. */
async function ingredientMassForAgent(ports: AgentApiPorts, ingredient: Ingredient) {
  if (!ports.gaps?.currentMass) return {};
  return { mass: await ports.gaps.currentMass(ingredient).catch(() => MASS_UNAVAILABLE) };
}

const uniqueNotes = (items: readonly EvidenceItem[]) => [
  ...new Set(items.flatMap((item) => (item.notes ? [item.notes] : []))),
];

/** Svaret når vektene ikke kunne leses (felles for agent-API-et og web-porten). */
export const MASS_UNAVAILABLE: DataUnavailable = {
  unavailable: true,
  message: "Vektene kunne ikke leses nå. Det betyr ikke at de mangler. Prøv igjen senere.",
};

/** Svaret når klima- og dyrevelferdstallene ikke kunne leses (felles for agent-API-et og web-porten). */
export const IMPACT_UNAVAILABLE: DataUnavailable = {
  unavailable: true,
  message:
    "Klima- og dyrevelferdstallene kunne ikke leses nå. Kontrollerer du en fylling: gi fra deg oppgaven med release_task (not_attempted) og prøv senere, ikke underkjenn.",
};

/** Svaret når næringstallene ikke kunne leses (felles for agent-API-et og web-porten). */
export const NUTRITION_UNAVAILABLE: NutritionUnavailable = {
  unavailable: true,
  message:
    "Næringstallene kunne ikke leses nå. Kontrollerer du en næringsfylling: gi fra deg oppgaven med release_task (not_attempted) og prøv senere, ikke underkjenn.",
};

/**
 * Oppgaven et hull får når en fylling er underkjent av kontrollen eller fjernet av redaktøren: ny
 * fill_gap med det forkastede valget og grunnen i `payload.rejected`, så neste forsøk velger annerledes.
 */
export function rejectedFillTask(input: {
  ingredientId: string;
  dimension: IngredientGapDimension;
  payload: Record<string, unknown>;
  rejected: { lookupKey: string | null; reason: string };
  createdBy: string;
}): EnqueueInput {
  return {
    kind: "fill_gap",
    subjectType: "ingredient",
    subjectId: input.ingredientId,
    subjectDetail: input.dimension,
    payload: { ...input.payload, rejected: input.rejected },
    priority: 20,
    createdBy: input.createdBy,
  };
}

/** Om en agent har reservert en fill_gap for hullet akkurat nå (få samtidig, så én side er nok). */
async function hasClaimedFillTask(
  ports: AgentApiPorts,
  ingredientId: string,
  dimension: string,
): Promise<boolean> {
  const claimed = await ports.queue.list({
    statuses: ["claimed"],
    kinds: ["fill_gap"],
    limit: 200,
  });
  return claimed.some(
    (item) => item.subjectId === ingredientId && item.subjectDetail === dimension,
  );
}

function groupAliases(
  aliases: Array<{ ingredientId: string; alias: string }>,
): Map<string, string[]> {
  const grouped = new Map<string, string[]>();
  for (const { ingredientId, alias } of aliases) {
    grouped.set(ingredientId, [...(grouped.get(ingredientId) ?? []), alias]);
  }
  return grouped;
}

export type ActionName = (typeof ACTIONS)[number]["name"];

const ACTIONS_BY_NAME = new Map<string, ActionDefinition>(
  ACTIONS.map((action) => [action.name, action as unknown as ActionDefinition]),
);

/** Kaller en annen handling i lista med dens egen inputregel (oppskriftsflyten kjeder flere). */
async function callAction(
  name: string,
  ports: AgentApiPorts,
  caller: Caller,
  input: Record<string, unknown>,
): Promise<ActionResult> {
  const action = findAction(name);
  if (!action) return fail("unknown_action", `Ukjent handling «${name}».`);
  return action.handler(ports, caller, action.input.parse(input));
}

export function findAction(name: string): ActionDefinition | undefined {
  return ACTIONS_BY_NAME.get(name);
}
