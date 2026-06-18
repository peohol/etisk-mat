import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  CanonicalUnit,
  CompletionFieldKey,
  type IngredientCompletionTask,
} from "@etisk-mat/domain";
import { validateOrThrow } from "@etisk-mat/validation";
import { fetchFoodsCatalogue, type MatchableFood } from "@etisk-mat/matvaretabellen";
import { createFilePipelineStores, ensurePipelineDirs } from "./fileStores";
import {
  deriveCompletionQueue,
  missingFieldSummary,
} from "./ingredientCompletionQueue";
import type { PipelineStores } from "./steps";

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
  /** Ingrediens-id for mal-skriving. */
  ingredientId?: string;
  now?: () => Date;
  createId?: () => string;
  /** Injiserbare stores (test); default: fil-baserte. */
  stores?: PipelineStores;
  /** Injiserbar Matvaretabellen-katalog (test); default: live `fetchFoodsCatalogue`. */
  foods?: readonly MatchableFood[];
}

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
