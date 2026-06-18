import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  AttributeProvenance,
  CanonicalUnit,
  CompletionFieldKey,
  EvidenceItem,
  IngredientCompletionDecision,
  Recipe,
  type CompletionFieldDecision,
  type CompletionUnitDefinition,
  type IngredientCompletionTask,
  type SourceDimension,
} from "@etisk-mat/domain";
import { validateOrThrow } from "@etisk-mat/validation";
import {
  buildFoodCompletionEvidence,
  fetchFoodsCatalogue,
  type ApiFood,
  type MatchableFood,
} from "@etisk-mat/matvaretabellen";
import { findSourceRecord } from "@etisk-mat/sources";
import {
  clearDownstreamResponses,
  createFilePipelineStores,
  ensurePipelineDirs,
  listCandidates,
} from "./fileStores";
import {
  deriveCompletionQueue,
  missingFieldSummary,
} from "./ingredientCompletionQueue";
import { assessIngredientReadiness } from "./ingredientReadiness";
import {
  saveAppliedCompletion,
  type AppliedCompletion,
} from "./ingredientCompletionStore";
import { advanceCandidate, type PipelineStores } from "./steps";

/**
 * Admin-review-kø for UFULLSTENDIGE INGREDIENSER (ADR 0099, fase 3): `pnpm pipeline
 * complete-ingredients`.
 *
 *   --list                       lister køen (utledet) med antall manglende felt per ingrediens.
 *   --ingredient <id>            skriver en beslutnings-mal (ingredient-completions/<id>.json) med
 *                                mangellista, Matvaretabellen-kandidater (radio) og redigerbare felt.
 *
 * Fil-køen er `data/pipeline/ingredient-completions/`. Realiseringen (`--apply` + KI-standardisering)
 * bygges i slice 3c. Samme fil-håndtrykk-mønster som `fill-in` (ADR 0095).
 */

export const COMPLETIONS_SUBDIR = "ingredient-completions";

export interface CompleteIngredientsResult {
  ok: boolean;
  message: string;
}

export interface CompleteIngredientsOptions {
  /** List køen (default når ingen ingredient er gitt). */
  list?: boolean;
  /** Ingrediens-id for mal-skriving / apply. */
  ingredientId?: string;
  /** Realiser den utfylte mala (KI-standardisering + frigi tilbakeholdte oppskrifter). */
  apply?: boolean;
  now?: () => Date;
  createId?: () => string;
  /** Injiserbare stores (test); default: fil-baserte. */
  stores?: PipelineStores;
  /** Injiserbar Matvaretabellen-katalog (test); default: live `fetchFoodsCatalogue`. */
  foods?: readonly MatchableFood[];
}

/**
 * KI-standardiseringssvaret (fil-håndtrykk, ADR 0099 §4): modellen leser admins fritekst og svarer med
 * KUN validerte domeneobjekter. Hvert bevis MÅ peke på en GODKJENT kilde (kilde-renhet) – ellers
 * avvises det (ingen oppdiktede data).
 */
export const CompletionResponse = z.object({
  evidence: z.array(EvidenceItem).default([]),
  attributeProvenance: z.array(AttributeProvenance).default([]),
});
export type CompletionResponse = z.infer<typeof CompletionResponse>;

/**
 * Én redigerbar rad i beslutnings-mala (ett manglende felt). `decision`/`freeText`/`rationale` er
 * `null` til admin fyller dem. Speiler `FillInEntry` (ADR 0095): løs template-type, strammes til
 * domeneskjemaet ved apply (slice 3c).
 */
export const CompletionFieldEntry = z.object({
  key: CompletionFieldKey,
  dimension: z.string(),
  label: z.string(),
  /** Nåværende status i mangellista (informativt). */
  status: z.string(),
  /** Admin velger «fritekst» (skriv data+kilde) eller «ikke_mulig», eller lar stå (null). */
  decision: z.enum(["fritekst", "ikke_mulig"]).nullable().default(null),
  /** fritekst: admins rådata + kilde + forklaring (KI standardiserer ved apply). */
  freeText: z.string().min(1).nullable().default(null),
  /** Valgfri begrunnelse (særlig ved «ikke_mulig»). */
  rationale: z.string().min(1).nullable().default(null),
});
export type CompletionFieldEntry = z.infer<typeof CompletionFieldEntry>;

/** Admins definisjon av en udefinert enhet (klype → g/ml), template-form. */
export const CompletionUnitEntry = z.object({
  unit: z.string().min(1),
  canonicalUnit: CanonicalUnit.nullable().default(null),
  amount: z.number().positive().nullable().default(null),
  rationale: z.string().min(1).nullable().default(null),
});
export type CompletionUnitEntry = z.infer<typeof CompletionUnitEntry>;

export const CompletionTemplate = z.object({
  ingredientId: z.string().min(1),
  name: z.string().min(1),
  instructions: z.string().optional(),
  /** Read-only kontekst (mangellista + kandidater + blokkerte oppskrifter); ignoreres ved apply. */
  task: z.unknown(),
  /**
   * Ernærings-radioen: sett til en av `task.candidates[].foodId` for å fylle ALLE ni næringsfeltene
   * fra Matvaretabellen, eller la stå (null) og bruk fritekst per næringsfelt.
   */
  nutritionChoiceFoodId: z.string().min(1).nullable().default(null),
  nutritionChoiceRationale: z.string().min(1).nullable().default(null),
  /** Per-felt beslutninger (fritekst / ikke mulig). */
  fieldEntries: z.array(CompletionFieldEntry).default([]),
  /** Enhetsdefinisjoner for udefinerte enheter (klype → g/ml). */
  unitEntries: z.array(CompletionUnitEntry).default([]),
});
export type CompletionTemplate = z.infer<typeof CompletionTemplate>;

function templatePath(baseDir: string, ingredientId: string): string {
  return path.join(baseDir, COMPLETIONS_SUBDIR, `${ingredientId}.json`);
}

const TEMPLATE_INSTRUCTIONS =
  "Fyll ut for å løse den ufullstendige ingrediensen. ERNÆRING: sett nutritionChoiceFoodId til en av " +
  "task.candidates[].foodId for å fylle alle næringsfeltene fra Matvaretabellen, ELLER skriv fritekst " +
  "per næringsfelt (decision='fritekst', freeText=data+kilde+forklaring). For miljø/pris/tetthet: " +
  "decision='fritekst' med freeText, eller decision='ikke_mulig' når ingen kilde finnes. Udefinerte " +
  "enheter defineres i unitEntries (g ELLER ml). Ingen oppdiktede data – mangler kilde ⇒ 'ikke_mulig'. " +
  "Realiseres i neste byggesteg med: pnpm pipeline complete-ingredients --ingredient <id> --apply";

/** Bygger beslutnings-mala fra en utledet task. Ren funksjon. */
export function buildCompletionTemplate(task: IngredientCompletionTask): CompletionTemplate {
  return {
    ingredientId: task.ingredientId,
    name: task.name,
    instructions: TEMPLATE_INSTRUCTIONS,
    task,
    nutritionChoiceFoodId: null,
    nutritionChoiceRationale: null,
    fieldEntries: task.fields
      .filter((field) => field.status === "mangler")
      .map((field) => ({
        key: field.key,
        dimension: field.dimension,
        label: field.label,
        status: field.status,
        decision: null,
        freeText: null,
        rationale: null,
      })),
    unitEntries: task.unknownUnits.map((unknown) => ({
      unit: unknown.unit,
      canonicalUnit: null,
      amount: null,
      rationale: null,
    })),
  };
}

/** Lister hele køen (utledet) med en kort mangel-oppsummering per ingrediens. */
async function listQueue(
  baseDir: string,
  stores: PipelineStores,
  foods: readonly MatchableFood[],
): Promise<CompleteIngredientsResult> {
  const tasks = await deriveCompletionQueue(baseDir, { stores, foods });
  if (tasks.length === 0) {
    return { ok: true, message: "Ingen ufullstendige ingredienser i køen." };
  }
  const lines = tasks.map((task) => {
    const blocked = task.blockedRecipeIds.length
      ? ` – holder tilbake: ${task.blockedRecipeIds.join(", ")}`
      : "";
    const candidates = task.candidates.length
      ? ` – ${task.candidates.length} Matvaretabellen-kandidat(er)`
      : " – ingen Matvaretabellen-kandidater";
    return `  - ${task.ingredientId} («${task.name}»): mangler ${missingFieldSummary(task)}${candidates}${blocked}`;
  });
  return {
    ok: true,
    message:
      `${tasks.length} ufullstendig(e) ingrediens(er):\n${lines.join("\n")}\n` +
      "  Neste: pnpm pipeline complete-ingredients --ingredient <id> (skriver beslutnings-mal).",
  };
}

export async function handleCompleteIngredients(
  baseDir: string,
  options: CompleteIngredientsOptions = {},
): Promise<CompleteIngredientsResult> {
  await ensurePipelineDirs(baseDir);
  const stores =
    options.stores ?? createFilePipelineStores(baseDir, { now: options.now, createId: options.createId });

  if (options.list || options.ingredientId === undefined) {
    // Lista trenger ikke kandidater; unngå et live katalog-kall med mindre vi har en injisert katalog.
    return listQueue(baseDir, stores, options.foods ?? []);
  }

  const ingredientId = options.ingredientId;

  if (options.apply) {
    return applyCompletion(baseDir, ingredientId, stores, options);
  }

  const foods = options.foods ?? (await fetchFoodsCatalogue());
  const tasks = await deriveCompletionQueue(baseDir, { stores, foods });
  const task = tasks.find((entry) => entry.ingredientId === ingredientId);
  if (task === undefined) {
    return {
      ok: false,
      message: `Fant ikke «${ingredientId}» i køen av ufullstendige ingredienser. Kjør «complete-ingredients --list».`,
    };
  }

  const template = buildCompletionTemplate(task);
  const file = templatePath(baseDir, ingredientId);
  await writeFile(file, `${JSON.stringify(template, null, 2)}\n`, "utf8");
  const candidateNote = task.candidates.length
    ? `\n  Ernærings-kandidater (radio): ${task.candidates.map((c) => `${c.foodId} «${c.foodName}»`).join(", ")}.`
    : "\n  Ingen Matvaretabellen-kandidater – bruk fritekst per næringsfelt eller merk «ikke_mulig».";
  return {
    ok: true,
    message:
      `Skrev beslutnings-mal: ${file}\n` +
      `  Mangler ${missingFieldSummary(task)}.${candidateNote}\n` +
      `  Fyll ut mala og kjør: pnpm pipeline complete-ingredients --ingredient ${ingredientId} --apply (neste byggesteg).`,
  };
}

function promptPath(baseDir: string, ingredientId: string): string {
  return path.join(baseDir, COMPLETIONS_SUBDIR, `${ingredientId}.prompt.md`);
}
function responsePath(baseDir: string, ingredientId: string): string {
  return path.join(baseDir, COMPLETIONS_SUBDIR, `${ingredientId}.response.json`);
}
function decisionPath(baseDir: string, ingredientId: string): string {
  return path.join(baseDir, COMPLETIONS_SUBDIR, `${ingredientId}.decision.json`);
}

/** Bygger den lagrede {@link IngredientCompletionDecision} fra den utfylte mala. */
export function templateToDecision(
  template: CompletionTemplate,
  createId: () => string,
  now: () => Date,
): IngredientCompletionDecision {
  const fieldDecisions: CompletionFieldDecision[] = template.fieldEntries
    .filter((entry) => entry.decision !== null)
    .map((entry) => ({
      key: entry.key,
      kind: entry.decision as "fritekst" | "ikke_mulig",
      ...(entry.freeText !== null ? { freeText: entry.freeText } : {}),
      ...(entry.rationale !== null ? { rationale: entry.rationale } : {}),
    }));
  const unitDefinitions: CompletionUnitDefinition[] = template.unitEntries
    .filter((entry) => entry.canonicalUnit !== null && entry.amount !== null && entry.rationale !== null)
    .map((entry) => ({
      unit: entry.unit,
      canonicalUnit: entry.canonicalUnit!,
      amount: entry.amount!,
      rationale: entry.rationale!,
    }));
  const ts = now().toISOString();
  return validateOrThrow(
    IngredientCompletionDecision,
    {
      id: createId(),
      ingredientId: template.ingredientId,
      ...(template.nutritionChoiceFoodId !== null
        ? {
            nutritionChoice: {
              foodId: template.nutritionChoiceFoodId,
              ...(template.nutritionChoiceRationale !== null
                ? { rationale: template.nutritionChoiceRationale }
                : {}),
            },
          }
        : {}),
      fieldDecisions,
      unitDefinitions,
      createdAt: ts,
      updatedAt: ts,
    },
    "IngredientCompletionDecision",
  );
}

/** Skriver KI-standardiseringsprompten for fritekst-feltene (fil-håndtrykk, ADR 0099 §4). */
function buildFreeTextPrompt(
  template: CompletionTemplate,
  freeText: readonly CompletionFieldEntry[],
): string {
  const lines = freeText.map(
    (entry) =>
      `- felt «${entry.key}» (${entry.dimension}, ${entry.label}): admins fritekst: «${entry.freeText}»`,
  );
  return [
    `# KI-standardisering for ufullstendig ingrediens: ${template.ingredientId} («${template.name}»)`,
    "",
    "Du er modellen i fil-håndtrykket (ADR 0053/0099). Les admins fritekst per felt og standardisér",
    "til VALIDERTE domeneobjekter. Svar med KUN JSON i <id>.response.json på formen:",
    "",
    '  { "evidence": EvidenceItem[], "attributeProvenance": AttributeProvenance[] }',
    "",
    "Krav (ufravikelige):",
    `- Hvert EvidenceItem: subjectType="ingredient", subjectId="${template.ingredientId}".`,
    "- dimension=\"health\" for ernæring, \"environment\" for miljø. value + valueUnit + valueBasis for tallbevis.",
    "- source MÅ peke på en GODKJENT kilde i kilderegisteret (source.sourceRecordId). INGEN oppdiktede",
    "  data: finner du ikke en reell, etterprøvbar kilde i admins tekst, UTELAT feltet (admin merker det",
    "  «ikke mulig» i stedet). confidence settes etter rubrikken i docs/scoring/principles.md.",
    "",
    "Felt som skal standardiseres:",
    ...lines,
    "",
    `Deretter: pnpm pipeline complete-ingredients --ingredient ${template.ingredientId} --apply`,
  ].join("\n");
}

/**
 * Validerer KI-svaret + håndhever kilde-renhet: riktig subjekt, STØTTET dimensjon (kun health/
 * environment), og at kilden er godkjent (full) FOR NETTOPP den dimensjonen beviset gjelder
 * (`allowedForDimensions`). Bevis i andre dimensjoner (pris/velferd/…) eller mot en kilde som ikke er
 * godkjent for dimensjonen avvises – ingenting smugles inn i nærings-/miljøbunten (Codex P1/P2).
 */
function ingestFreeTextResponse(
  response: CompletionResponse,
  ingredientId: string,
): { nutrition: EvidenceItem[]; environment: EvidenceItem[]; attributeProvenance: AttributeProvenance[]; rejected: string[] } {
  const nutrition: EvidenceItem[] = [];
  const environment: EvidenceItem[] = [];
  const rejected: string[] = [];
  for (const item of response.evidence) {
    if (item.subjectId !== ingredientId) {
      rejected.push(`Bevis ${item.id}: subjectId «${item.subjectId ?? "(mangler)"}» ≠ «${ingredientId}».`);
      continue;
    }
    // Kun ernærings- (health) og miljø-bevis (environment) støttes her; alt annet avvises eksplisitt
    // (ellers kunne f.eks. pris/velferd-bevis tilfredsstille nærings-gaten, Codex P1).
    const routing: { target: "nutrition" | "environment"; requiredDimension: SourceDimension } | undefined =
      item.dimension === "health"
        ? { target: "nutrition", requiredDimension: "nutrition" }
        : item.dimension === "environment"
          ? { target: "environment", requiredDimension: "environment" }
          : undefined;
    if (routing === undefined) {
      rejected.push(
        `Bevis ${item.id}: dimensjon «${item.dimension ?? "(mangler)"}» støttes ikke her (kun health/environment) – avvist.`,
      );
      continue;
    }
    const sourceRecordId = item.source.sourceRecordId;
    const record = sourceRecordId !== undefined ? findSourceRecord(sourceRecordId) : undefined;
    // Kilden må være godkjent (full) OG godkjent for NETTOPP denne dimensjonen (Codex P2): en kilde som
    // bare er godkjent for «recipe» (f.eks. src-wikibooks-cookbook) skal ikke kunne belegge ernæring/miljø.
    if (
      record === undefined ||
      record.approvalStatus !== "approved" ||
      record.allowedUse !== "full" ||
      !record.allowedForDimensions.includes(routing.requiredDimension)
    ) {
      rejected.push(
        `Bevis ${item.id}: kilden «${sourceRecordId ?? "(mangler)"}» er ikke godkjent (full) for ${routing.requiredDimension} – avvist (kilde-renhet).`,
      );
      continue;
    }
    if (routing.target === "environment") environment.push(item);
    else nutrition.push(item);
  }
  return { nutrition, environment, attributeProvenance: response.attributeProvenance, rejected };
}

/** Frigir tilbakeholdte oppskrifter når ingen ufullstendige ingredienser gjenstår (blocked → canonicalized). */
async function releaseBlockedRecipes(baseDir: string, stores: PipelineStores): Promise<string[]> {
  const released: string[] = [];
  for (const candidate of await listCandidates(baseDir)) {
    if (candidate.status !== "blocked_on_ingredients") continue;
    const recipePath = path.join(baseDir, "work", candidate.id, "recipe.json");
    if (!existsSync(recipePath)) continue;
    const recipe = validateOrThrow(Recipe, JSON.parse(await readFile(recipePath, "utf8")), "Recipe");
    const readiness = await assessIngredientReadiness(recipe, stores);
    if (readiness.viable && readiness.incompleteIngredients.length === 0) {
      await advanceCandidate(candidate, "canonicalized", {}, stores);
      await clearDownstreamResponses(baseDir, candidate.id);
      released.push(candidate.id);
    }
  }
  return released;
}

/** Realiserer admins beslutning: KI-standardisering + kildebelagt innskriving + frigiving (ADR 0099 §3c). */
async function applyCompletion(
  baseDir: string,
  ingredientId: string,
  stores: PipelineStores,
  options: CompleteIngredientsOptions,
): Promise<CompleteIngredientsResult> {
  const template = await loadCompletionTemplate(baseDir, ingredientId).catch(() => undefined);
  if (template === undefined) {
    return {
      ok: false,
      message: `Fant ingen beslutnings-mal for «${ingredientId}». Kjør «complete-ingredients --ingredient ${ingredientId}» først og fyll den ut.`,
    };
  }
  const now = options.now ?? (() => new Date());
  const createId = options.createId ?? (() => `compl-${ingredientId}-${now().getTime()}`);

  // Persistér den durable beslutningen.
  const decision = templateToDecision(template, createId, now);
  await writeFile(decisionPath(baseDir, ingredientId), `${JSON.stringify(decision, null, 2)}\n`, "utf8");

  const nutrition: EvidenceItem[] = [];
  const environment: EvidenceItem[] = [];
  const attributeProvenance: AttributeProvenance[] = [];
  let densityGramPerMl: number | undefined;
  let gramPerPiece: number | undefined;
  const notes: string[] = [];

  // 1) Ernæring via Matvaretabellen-valg (kilde-rent, knyttet til DENNE ingrediens-id-en).
  if (template.nutritionChoiceFoodId !== null) {
    const foods = (options.foods as ApiFood[] | undefined) ?? (await fetchFoodsCatalogue());
    const food = foods.find((entry) => entry.foodId === template.nutritionChoiceFoodId);
    if (food === undefined) {
      return {
        ok: false,
        message: `Fant ikke matvarekode «${template.nutritionChoiceFoodId}» i Matvaretabellen-katalogen.`,
      };
    }
    const built = buildFoodCompletionEvidence(food, ingredientId, now().toISOString());
    nutrition.push(...built.evidence);
    attributeProvenance.push(...built.attributeProvenance);
    densityGramPerMl = built.densityGramPerMl;
    gramPerPiece = built.gramPerPiece;
    notes.push(`Ernæring fra Matvaretabellen-matvare ${food.foodId} («${food.foodName}»).`);
  }

  // 2) Fritekst → KI-standardisering (fil-håndtrykk).
  const freeText = template.fieldEntries.filter(
    (entry) => entry.decision === "fritekst" && entry.freeText !== null,
  );
  if (freeText.length > 0) {
    const respPath = responsePath(baseDir, ingredientId);
    if (!existsSync(respPath)) {
      await writeFile(promptPath(baseDir, ingredientId), `${buildFreeTextPrompt(template, freeText)}\n`, "utf8");
      return {
        ok: true,
        message:
          `KI-standardisering kreves for ${freeText.length} fritekst-felt.\n` +
          `  Les ${promptPath(baseDir, ingredientId)}, svar med KUN JSON i ${respPath},\n` +
          `  og kjør «complete-ingredients --ingredient ${ingredientId} --apply» på nytt.`,
      };
    }
    const response = validateOrThrow(
      CompletionResponse,
      JSON.parse(await readFile(respPath, "utf8")),
      "CompletionResponse",
    );
    const ingested = ingestFreeTextResponse(response, ingredientId);
    nutrition.push(...ingested.nutrition);
    environment.push(...ingested.environment);
    attributeProvenance.push(...ingested.attributeProvenance);
    if (ingested.rejected.length > 0) notes.push(...ingested.rejected);
  }

  // 3) «Ikke mulig» for ernæring: avklar gaten ærlig (ingen data) KUN når HELE ernæringsdimensjonen er
  // umulig – dvs. ingen næringsbevis ble produsert OG hvert gjenstående næringsfelt er merket «ikke
  // mulig». Ett enkelt felt merket umulig (mens andre står uavklart) skal IKKE frigi retten (Codex P1).
  const nutritionEntries = template.fieldEntries.filter((entry) => entry.dimension === "ernæring");
  const nutritionImpossible =
    nutrition.length === 0 &&
    nutritionEntries.length > 0 &&
    nutritionEntries.every((entry) => entry.decision === "ikke_mulig");

  const applied: AppliedCompletion = {
    ingredientId,
    nutrition,
    environment,
    attributeProvenance,
    ...(densityGramPerMl !== undefined ? { densityGramPerMl } : {}),
    ...(gramPerPiece !== undefined ? { gramPerPiece } : {}),
    nutritionImpossible,
    unitDefinitions: decision.unitDefinitions,
  };
  await saveAppliedCompletion(baseDir, applied);

  // 4) Frigi tilbakeholdte oppskrifter som nå er avklart.
  const released = await releaseBlockedRecipes(baseDir, stores);

  const summary = [
    `Realiserte beslutning for «${ingredientId}»:`,
    `  Ernæring: ${nutrition.length} bevis${nutritionImpossible ? " (merket «ikke mulig» – ærlig opplyst)" : ""}.`,
    `  Miljø: ${environment.length} bevis.`,
    densityGramPerMl !== undefined ? `  Tetthet: ${densityGramPerMl} g/ml.` : null,
    notes.length > 0 ? `  Merknader:\n    - ${notes.join("\n    - ")}` : null,
    released.length > 0
      ? `  Frigitt (→ canonicalized): ${released.join(", ")}. Kjør «submit --step evidence» på dem.`
      : "  Ingen tilbakeholdte oppskrifter ble frigitt (gjenstående hull eller ingen blokkert kandidat).",
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
  return { ok: true, message: summary };
}

/** Leser en (ev. utfylt) beslutnings-mal fra fil-køen. Eksportert for apply-steget (slice 3c). */
export async function loadCompletionTemplate(
  baseDir: string,
  ingredientId: string,
): Promise<CompletionTemplate> {
  return validateOrThrow(
    CompletionTemplate,
    JSON.parse(await readFile(templatePath(baseDir, ingredientId), "utf8")),
    "CompletionTemplate",
  );
}
