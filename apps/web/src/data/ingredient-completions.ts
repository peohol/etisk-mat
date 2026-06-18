import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import {
  IngredientCompletionTask,
  type CanonicalUnit,
  type CompletionFieldKey,
  type Ingredient,
  type IngredientCompletionTask as IngredientCompletionTaskType,
} from "@etisk-mat/domain";
import { findPipelineDir } from "./pipeline-admin";

/**
 * Web-lesing av admin-review-køen for UFULLSTENDIGE INGREDIENSER (ADR 0099, fase 3d). Leser fil-køen
 * (`data/pipeline/ingredient-completions/`) som CLI-en genererer, slik at admin kan fylle ut
 * beslutningen i nettleseren. Realiseringen (KI-standardisering + frigiving) skjer i CLI-ens
 * `--apply` (fil-håndtrykk), siden KI-leddet krever modellen.
 *
 * Ingen Supabase, ingen live API her – ren fil-lesing (robust mot manglende katalog/ugyldig JSON).
 * Domeneskjemaet validerer den utledede `task`; de redigerbare feltene parses defensivt (web bruker
 * domeneskjemaer, ikke rå zod).
 */

const COMPLETIONS_SUBDIR = "ingredient-completions";

/** Én redigerbar rad i beslutnings-mala (speiler CLI-ens template-form). */
export interface CompletionFieldEntryFile {
  key: CompletionFieldKey;
  dimension: string;
  label: string;
  status: string;
  decision: "fritekst" | "ikke_mulig" | null;
  freeText: string | null;
  rationale: string | null;
}

export interface CompletionUnitEntryFile {
  unit: string;
  canonicalUnit: CanonicalUnit | null;
  amount: number | null;
  rationale: string | null;
}

/** Beslutnings-mala slik den ligger på disk (skrevet av CLI-en, redigeres av web-laget). */
export interface CompletionTemplateFile {
  ingredientId: string;
  name: string;
  instructions?: string;
  task: IngredientCompletionTaskType;
  nutritionChoiceFoodId: string | null;
  nutritionChoiceRationale: string | null;
  fieldEntries: CompletionFieldEntryFile[];
  unitEntries: CompletionUnitEntryFile[];
}

function completionsDir(baseDir: string): string {
  return path.join(baseDir, COMPLETIONS_SUBDIR);
}

function readJson(file: string): unknown {
  if (!existsSync(file)) return undefined;
  try {
    return JSON.parse(readFileSync(file, "utf8")) as unknown;
  } catch {
    return undefined;
  }
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function parseFieldEntry(value: unknown): CompletionFieldEntryFile | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const raw = value as Record<string, unknown>;
  if (typeof raw.key !== "string") return undefined;
  const decision = raw.decision === "fritekst" || raw.decision === "ikke_mulig" ? raw.decision : null;
  return {
    key: raw.key as CompletionFieldKey,
    dimension: typeof raw.dimension === "string" ? raw.dimension : "",
    label: typeof raw.label === "string" ? raw.label : raw.key,
    status: typeof raw.status === "string" ? raw.status : "mangler",
    decision,
    freeText: asString(raw.freeText),
    rationale: asString(raw.rationale),
  };
}

function parseUnitEntry(value: unknown): CompletionUnitEntryFile | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const raw = value as Record<string, unknown>;
  if (typeof raw.unit !== "string") return undefined;
  return {
    unit: raw.unit,
    canonicalUnit: raw.canonicalUnit === "g" || raw.canonicalUnit === "ml" ? raw.canonicalUnit : null,
    amount: typeof raw.amount === "number" ? raw.amount : null,
    rationale: asString(raw.rationale),
  };
}

/** Parser en mal-fil. `undefined` ved ugyldig fil/manglende utledet task. */
export function parseTemplateFile(value: unknown): CompletionTemplateFile | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const raw = value as Record<string, unknown>;
  if (typeof raw.ingredientId !== "string" || typeof raw.name !== "string") return undefined;
  const task = IngredientCompletionTask.safeParse(raw.task);
  if (!task.success) return undefined;
  return {
    ingredientId: raw.ingredientId,
    name: raw.name,
    ...(typeof raw.instructions === "string" ? { instructions: raw.instructions } : {}),
    task: task.data,
    nutritionChoiceFoodId: asString(raw.nutritionChoiceFoodId),
    nutritionChoiceRationale: asString(raw.nutritionChoiceRationale),
    fieldEntries: Array.isArray(raw.fieldEntries)
      ? raw.fieldEntries.map(parseFieldEntry).filter((e): e is CompletionFieldEntryFile => e !== undefined)
      : [],
    unitEntries: Array.isArray(raw.unitEntries)
      ? raw.unitEntries.map(parseUnitEntry).filter((e): e is CompletionUnitEntryFile => e !== undefined)
      : [],
  };
}

/** Statusen til én ufullstendig ingrediens i køen (driver lista). */
export type CompletionStatus = "mal_mangler" | "til_vurdering" | "beslutning_lagret" | "realisert";

export interface IncompleteIngredientView {
  ingredientId: string;
  name: string;
  status: CompletionStatus;
  /** Antall manglende felt (når en mal finnes). */
  missingFieldCount?: number;
}

const STATUS_LABELS: Record<CompletionStatus, string> = {
  mal_mangler: "Mal mangler (kjør CLI)",
  til_vurdering: "Til vurdering",
  beslutning_lagret: "Beslutning lagret",
  realisert: "Realisert",
};

export function completionStatusLabel(status: CompletionStatus): string {
  return STATUS_LABELS[status];
}

/** Et tomt ingrediens-utkast (ingen næringsbevis) regnes som ufullstendig (ADR 0098/0099). */
function isEmptyDraft(value: unknown): value is Pick<Ingredient, "id" | "canonicalName"> {
  if (typeof value !== "object" || value === null) return false;
  const draft = value as Partial<Ingredient>;
  return (
    typeof draft.id === "string" &&
    typeof draft.canonicalName === "string" &&
    Array.isArray(draft.evidenceIds) &&
    draft.evidenceIds.length === 0 &&
    draft.canonicalName.toLowerCase() !== "vann"
  );
}

/** Leser køen av ufullstendige ingredienser (tomme utkast + ev. mal/beslutning/realisering). */
export function loadIncompleteIngredients(baseDir = findPipelineDir()): {
  available: boolean;
  items: IncompleteIngredientView[];
} {
  if (!baseDir || !existsSync(baseDir)) return { available: false, items: [] };

  const dir = completionsDir(baseDir);
  const templateById = new Map<string, CompletionTemplateFile>();
  const hasDecision = new Set<string>();
  const hasApplied = new Set<string>();
  if (existsSync(dir)) {
    for (const name of readdirSync(dir).sort()) {
      const full = path.join(dir, name);
      if (name.endsWith(".decision.json")) {
        hasDecision.add(name.replace(/\.decision\.json$/, ""));
      } else if (name.endsWith(".applied.json")) {
        hasApplied.add(name.replace(/\.applied\.json$/, ""));
      } else if (name.endsWith(".json")) {
        const template = parseTemplateFile(readJson(full));
        if (template) templateById.set(template.ingredientId, template);
      }
    }
  }

  // Grunnlag: tomme ingrediens-utkast (ufullstendige). Slå sammen med mal-/beslutnings-status.
  const ingredientsDir = path.join(baseDir, "ingredients");
  const ids = new Map<string, string>(); // id → navn
  if (existsSync(ingredientsDir)) {
    for (const name of readdirSync(ingredientsDir).sort()) {
      if (!name.endsWith(".json")) continue;
      const value = readJson(path.join(ingredientsDir, name));
      if (isEmptyDraft(value)) ids.set(value.id, value.canonicalName);
    }
  }
  // Ingredienser som bare har en mal (uten utkast) tas også med.
  for (const [id, template] of templateById) if (!ids.has(id)) ids.set(id, template.name);

  const items: IncompleteIngredientView[] = [];
  for (const [ingredientId, name] of [...ids.entries()].sort()) {
    const template = templateById.get(ingredientId);
    const status: CompletionStatus = hasApplied.has(ingredientId)
      ? "realisert"
      : hasDecision.has(ingredientId)
        ? "beslutning_lagret"
        : template
          ? "til_vurdering"
          : "mal_mangler";
    items.push({
      ingredientId,
      name,
      status,
      ...(template
        ? { missingFieldCount: template.task.fields.filter((f) => f.status === "mangler").length }
        : {}),
    });
  }
  return { available: true, items };
}

/** Leser én ingrediens' beslutnings-mal (review-siden). `undefined` når mala mangler. */
export function loadCompletionReview(
  ingredientId: string,
  baseDir = findPipelineDir(),
): CompletionTemplateFile | undefined {
  if (!baseDir) return undefined;
  return parseTemplateFile(readJson(path.join(completionsDir(baseDir), `${ingredientId}.json`)));
}

/** Sti til mal-fila (brukt av server-action ved skriving). */
export function completionTemplatePath(ingredientId: string, baseDir: string): string {
  return path.join(completionsDir(baseDir), `${ingredientId}.json`);
}
