import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { Recipe } from "@etisk-mat/domain";
import { validateOrThrow } from "@etisk-mat/validation";
import { assessIngredientReadiness, type IngredientGap } from "./ingredientReadiness";
import { advanceCandidate, type PipelineStores } from "./steps";
import {
  createFilePipelineStores,
  ensurePipelineDirs,
  listCandidates,
  loadCandidate,
} from "./fileStores";

/**
 * Admin-utfylling for tilbakeholdte oppskrifter (ADR 0095): `pnpm pipeline fill-in`.
 *
 *   --list                      lister tilbakeholdte kandidater (blocked_on_ingredients) + arbeidsliste.
 *   --candidate <id>            skriver en utfyllingsmal (work/<id>/fill-in.json) med hver hull-linje.
 *   --candidate <id> --apply    leser den utfylte mala, setter masse på oppskriftslinjene, og RE-INNTAR
 *                               kandidaten (blocked_on_ingredients → canonicalized) for ny kjøring.
 *
 * Dette trinnet (1/2) fyller MASSE på oppskriftslinja: `canonicalQuantity` (g/ml) + `canonicalUnit`
 * for `stk`-linjer uten kanonisk mengde (f.eks. «1 stk avokado ≈ 200 g»). Rationale er påkrevd og
 * legges på linjas `note` (sporbarhet). Miljø (P&N) og ernæring fylles IKKE her – de rapporteres i
 * mala, men krever egne mekanismer (ADR 0095: miljø kommer som trinn 2/2).
 */

export interface FillInResult {
  ok: boolean;
  message: string;
}

export interface FillInOptions {
  /** List tilbakeholdte kandidater (default når ingen candidate er gitt). */
  list?: boolean;
  /** Kandidat-id for mal-skriving / apply. */
  candidateId?: string;
  /** Bruk den utfylte mala og re-innta kandidaten. */
  apply?: boolean;
  now?: () => Date;
  createId?: () => string;
  /** Injiserbare stores (test); default: fil-baserte. */
  stores?: PipelineStores;
}

/**
 * Én rad i utfyllingsmala. `canonicalQuantity`/`canonicalUnit`/`rationale` er `null` til admin fyller
 * dem. Masse brukes bare når ALLE tre er satt (rationale er kildebegrunnelsen, ADR 0095).
 */
export const FillInEntry = z.object({
  ingredientId: z.string().min(1),
  name: z.string().min(1),
  /** Manglende kjernedimensjoner for denne linja («masse»/«ernæring»/«miljø»), kun informativt. */
  missing: z.array(z.string()),
  /** Kanonisk mengde for linja (g/ml). Fyll for «masse»-hull. */
  canonicalQuantity: z.number().positive().nullable().default(null),
  /** Kanonisk enhet. Oppgis sammen med canonicalQuantity. */
  canonicalUnit: z.enum(["g", "ml"]).nullable().default(null),
  /** Kildebegrunnelse – PÅKREVD når du fyller inn en mengde. Legges på linjas note. */
  rationale: z.string().min(1).nullable().default(null),
});
export type FillInEntry = z.infer<typeof FillInEntry>;

export const FillInTemplate = z.object({
  candidateId: z.string().min(1),
  recipeTitle: z.string().optional(),
  instructions: z.string().optional(),
  entries: z.array(FillInEntry),
});
export type FillInTemplate = z.infer<typeof FillInTemplate>;

function workPath(baseDir: string, candidateId: string, file: string): string {
  return path.join(baseDir, "work", candidateId, file);
}

const TEMPLATE_INSTRUCTIONS =
  "Fyll canonicalQuantity (tall) + canonicalUnit ('g' eller 'ml') + rationale for linjer som mangler " +
  "«masse» (f.eks. 1 stk avokado ≈ 200 g). Miljø/ernæring kan ikke fylles her (ADR 0095). Kjør så: " +
  "pnpm pipeline fill-in --candidate <id> --apply";

/** Bygger utfyllingsmala fra arbeidslista (gaps). Ren funksjon. */
export function buildFillInTemplate(
  candidateId: string,
  recipeTitle: string,
  gaps: readonly IngredientGap[],
): FillInTemplate {
  return {
    candidateId,
    recipeTitle,
    instructions: TEMPLATE_INSTRUCTIONS,
    entries: gaps.map((gap) => ({
      ingredientId: gap.ingredientId,
      name: gap.name,
      missing: gap.missing,
      canonicalQuantity: null,
      canonicalUnit: null,
      rationale: null,
    })),
  };
}

export interface FillInApplyOutcome {
  /** Oppdatert oppskrift (validert). */
  recipe: Recipe;
  /** Linjer som faktisk fikk masse. */
  applied: { ingredientId: string; name: string; canonicalQuantity: number; canonicalUnit: string }[];
  /** Ikke-blokkerende hopp (ufylte/ugyldige rader), som lesbare meldinger. */
  skipped: string[];
}

/**
 * Bruker masseverdiene fra mala på oppskriftslinjene. REN funksjon (muterer ikke inn-oppskriften):
 * for hver rad med både `canonicalQuantity`, `canonicalUnit` og `rationale` settes mengden på de
 * `stk`-linjene for ingrediensen som mangler kanonisk mengde, og rationale legges på `note`. Validerer
 * resultatet mot `Recipe`.
 */
export function applyMassFillIn(recipe: Recipe, template: FillInTemplate): FillInApplyOutcome {
  const applied: FillInApplyOutcome["applied"] = [];
  const skipped: string[] = [];
  const lines = recipe.ingredients.map((line) => ({ ...line }));

  for (const entry of template.entries) {
    const hasMass = entry.canonicalQuantity != null && entry.canonicalUnit != null;
    if (!hasMass) {
      if (entry.missing.includes("masse")) {
        skipped.push(`${entry.name}: masse ikke fylt (canonicalQuantity + canonicalUnit mangler).`);
      }
      continue;
    }
    if (entry.rationale == null) {
      skipped.push(`${entry.name}: hoppet over – rationale er påkrevd når du fyller inn en mengde.`);
      continue;
    }
    // Sett bare på `stk`-linjer som mangler kanonisk mengde (deterministiske g/ml-linjer har den alt
    // og må stemme med omregningen – dem rører vi aldri).
    const targets = lines.filter(
      (line) =>
        line.ingredientId === entry.ingredientId &&
        line.displayUnit === "stk" &&
        line.canonicalQuantity === undefined &&
        line.unspecifiedQuantity !== true &&
        line.isGarnish !== true,
    );
    if (targets.length === 0) {
      skipped.push(
        `${entry.name} (${entry.ingredientId}): ingen stk-linje uten kanonisk mengde å sette mengde på.`,
      );
      continue;
    }
    for (const line of targets) {
      line.canonicalQuantity = entry.canonicalQuantity ?? undefined;
      line.canonicalUnit = entry.canonicalUnit ?? undefined;
      const note = `Admin-utfylling (ADR 0095): ${entry.rationale}`;
      line.note = line.note ? `${line.note} · ${note}` : note;
    }
    applied.push({
      ingredientId: entry.ingredientId,
      name: entry.name,
      canonicalQuantity: entry.canonicalQuantity!,
      canonicalUnit: entry.canonicalUnit!,
    });
  }

  const updated = validateOrThrow(Recipe, { ...recipe, ingredients: lines }, "Recipe");
  return { recipe: updated, applied, skipped };
}

/** Lister tilbakeholdte kandidater med arbeidslista (lastError). */
async function listHeldBack(baseDir: string): Promise<FillInResult> {
  const candidates = await listCandidates(baseDir);
  const parked = candidates.filter((c) => c.status === "blocked_on_ingredients");
  if (parked.length === 0) {
    return { ok: true, message: "Ingen tilbakeholdte oppskrifter (blocked_on_ingredients)." };
  }
  const lines = parked.map(
    (c) => `  - ${c.id}${c.recipeId ? ` (${c.recipeId})` : ""}: ${c.lastError ?? "(ingen arbeidsliste registrert)"}`,
  );
  return {
    ok: true,
    message:
      `${parked.length} tilbakeholdt(e) oppskrift(er):\n${lines.join("\n")}\n` +
      "  Neste: pnpm pipeline fill-in --candidate <id> (skriver utfyllingsmal til work/<id>/fill-in.json).",
  };
}

export async function handleFillIn(
  baseDir: string,
  options: FillInOptions = {},
): Promise<FillInResult> {
  await ensurePipelineDirs(baseDir);

  if (options.list || options.candidateId === undefined) {
    return listHeldBack(baseDir);
  }

  const candidateId = options.candidateId;
  const candidate = await loadCandidate(baseDir, candidateId);
  if (candidate.status !== "blocked_on_ingredients") {
    return {
      ok: false,
      message: `Kandidaten har status «${candidate.status}», men fill-in gjelder tilbakeholdte (blocked_on_ingredients).`,
    };
  }

  const recipe = validateOrThrow(
    Recipe,
    JSON.parse(await readFile(workPath(baseDir, candidateId, "recipe.json"), "utf8")),
    "Recipe",
  );
  const stores =
    options.stores ?? createFilePipelineStores(baseDir, { now: options.now, createId: options.createId });
  const templatePath = workPath(baseDir, candidateId, "fill-in.json");

  // MAL-SKRIVING: skriv en utfyllingsmal fra arbeidslista.
  if (!options.apply) {
    const readiness = await assessIngredientReadiness(recipe, stores);
    const template = buildFillInTemplate(candidateId, recipe.title, readiness.gaps);
    await writeFile(templatePath, `${JSON.stringify(template, null, 2)}\n`, "utf8");
    const massGaps = readiness.gaps.filter((g) => g.missing.includes("masse")).length;
    const otherGaps = readiness.gaps
      .filter((g) => g.missing.some((m) => m !== "masse"))
      .map((g) => `${g.name} (${g.missing.filter((m) => m !== "masse").join(", ")})`);
    const otherNote =
      otherGaps.length > 0
        ? `\n  Kan IKKE fylles her (egne mekanismer, ADR 0095): ${otherGaps.join("; ")}.`
        : "";
    return {
      ok: true,
      message:
        `Skrev utfyllingsmal: ${templatePath}\n` +
        `  ${massGaps} linje(r) mangler masse – fyll canonicalQuantity + canonicalUnit + rationale.${otherNote}\n` +
        `  Deretter: pnpm pipeline fill-in --candidate ${candidateId} --apply`,
    };
  }

  // APPLY: les mala, sett masse, re-innta.
  if (!existsSync(templatePath)) {
    return {
      ok: false,
      message: `Fant ingen utfyllingsmal (${templatePath}). Kjør «fill-in --candidate ${candidateId}» først, fyll den ut, og kjør --apply.`,
    };
  }
  const template = validateOrThrow(
    FillInTemplate,
    JSON.parse(await readFile(templatePath, "utf8")),
    "FillInTemplate",
  );
  if (template.candidateId !== candidateId) {
    return {
      ok: false,
      message: `Mala gjelder kandidat «${template.candidateId}», ikke «${candidateId}».`,
    };
  }

  const outcome = applyMassFillIn(recipe, template);
  if (outcome.applied.length === 0) {
    const detail = outcome.skipped.length > 0 ? `\n${outcome.skipped.map((s) => `  - ${s}`).join("\n")}` : "";
    return {
      ok: false,
      message: `Ingen masseverdier fylt inn i mala – ingenting å bruke.${detail}`,
    };
  }

  await writeFile(
    workPath(baseDir, candidateId, "recipe.json"),
    `${JSON.stringify(outcome.recipe, null, 2)}\n`,
    "utf8",
  );
  // blocked_on_ingredients → canonicalized (tillatt overgang; statusmaskinen håndhever den).
  await advanceCandidate(candidate, "canonicalized", {}, stores);

  const appliedLines = outcome.applied.map(
    (a) => `  - ${a.name}: ${a.canonicalQuantity} ${a.canonicalUnit}`,
  );
  const skipNote = outcome.skipped.length > 0 ? `\n  Hoppet over:\n${outcome.skipped.map((s) => `    - ${s}`).join("\n")}` : "";
  return {
    ok: true,
    message:
      `Fylte inn masse på ${outcome.applied.length} linje(r) og re-inntok kandidaten (→ canonicalized):\n` +
      `${appliedLines.join("\n")}${skipNote}\n` +
      `  Neste: pnpm pipeline submit --candidate ${candidateId} --step evidence (levedyktighets-gaten sjekker på nytt).`,
  };
}
