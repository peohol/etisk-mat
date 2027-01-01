import { z } from "zod";
import type { Recipe } from "@etisk-mat/domain";
import { listImportedRecipes, saveRecipeAndWorkCopy } from "./fileStores";

/** Svaret fra en kommando som setter noe på oppskrifter som alt er importert. */
export interface SetRecipeFieldResult {
  ok: boolean;
  message: string;
}

/** Det kommandoen setter: verdien i fila (én per oppskrift-id), og hva den gjør med oppskriften. */
export interface RecipeFieldSetter<Value> {
  /** Hva som settes, i flertall («kategorier»). */
  what: string;
  schema: z.ZodType<Value, z.ZodTypeDef, unknown>;
  /** Det som gjør at verdien ikke passer oppskriften. Da skrives ingenting. */
  problems?: (recipe: Recipe, value: Value) => string[];
  apply: (recipe: Recipe, value: Value) => Recipe;
  describe: (next: Recipe, before: Recipe) => string;
  /** Status for alle oppskriftene etterpå. */
  summary: (recipes: readonly Recipe[]) => string[];
}

const failed = (problems: string[]): SetRecipeFieldResult => ({
  ok: false,
  message: ["Ingenting ble skrevet:", ...problems.map((problem) => `  - ${problem}`)].join("\n"),
});

/**
 * Setter et felt i oppskriftsfila og arbeidskopien samtidig, så det overlever en ny kjøring. Alt valideres først; er én
 * verdi ugyldig, skrives ingenting.
 */
export async function setRecipeField<Value>(
  baseDir: string,
  input: unknown,
  { what, schema, problems = () => [], apply, describe, summary }: RecipeFieldSetter<Value>,
  { dryRun = false }: { dryRun?: boolean } = {},
): Promise<SetRecipeFieldResult> {
  const parsed = z.record(schema).safeParse(input);
  if (!parsed.success) {
    return failed(
      parsed.error.issues.map(({ path, message }) => `${path.join(".") || "fila"}: ${message}`),
    );
  }
  const imported = new Map(
    (await listImportedRecipes(baseDir)).map((entry) => [entry.recipe.id, entry]),
  );
  const unknown = Object.keys(parsed.data).filter((id) => !imported.has(id));
  if (unknown.length > 0) {
    return failed(unknown.map((id) => `${id}: finnes ikke i data/pipeline/recipes/`));
  }

  const misfits = Object.entries(parsed.data).flatMap(([id, value]) =>
    problems(imported.get(id)!.recipe, value as Value).map((problem) => `${id}: ${problem}`),
  );
  if (misfits.length > 0) return failed(misfits);

  const lines: string[] = [];
  for (const [id, value] of Object.entries(parsed.data)) {
    const entry = imported.get(id)!;
    const next = apply(entry.recipe, value as Value);
    if (!dryRun) await saveRecipeAndWorkCopy(baseDir, entry.candidateId, next);
    imported.set(id, { ...entry, recipe: next });
    lines.push(`  - ${next.title}: ${describe(next, entry.recipe)}`);
  }
  return {
    ok: true,
    message: [
      `${dryRun ? "TØRRKJØRING – ville satt" : "Satte"} ${what} på ${lines.length} oppskrift(er):`,
      ...lines,
      ...summary([...imported.values()].map(({ recipe }) => recipe)),
      "Neste: pnpm sync:reference, og commit begge deler.",
    ].join("\n"),
  };
}
