import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  AttributeProvenance,
  CompletionUnitDefinition,
  EvidenceItem,
  type Ingredient,
} from "@etisk-mat/domain";
import { validateOrThrow } from "@etisk-mat/validation";
import { z } from "zod";

/**
 * Pipeline-lokal, KILDE-REN lagring for REALISERTE ingrediens-fullføringer (ADR 0099, fase 3c).
 *
 * Når admins beslutning anvendes, skrives det kildebelagte resultatet hit – ett bevisbunt per
 * ingrediens i `data/pipeline/ingredient-completions/<id>.applied.json`. Dette er BEVISST atskilt fra
 * den guardede `matvaretabellenImport.evidence`-bunten (kilde-renhet, 51 tester): fullførings-bevis
 * (Matvaretabellen-valg, fritekst-standardisert KI-bevis mot riktig kilde) leses tilbake av de
 * fil-baserte evidens-portene OG av gaten, men forurenser aldri korpus-importen.
 */

export const AppliedCompletion = z.object({
  ingredientId: z.string().min(1),
  /** Næringsbevis (dimensjon health, per_100g) knyttet til ingrediensen. */
  nutrition: z.array(EvidenceItem).default([]),
  /** Miljøbevis (dimensjon environment) knyttet til ingrediensen. */
  environment: z.array(EvidenceItem).default([]),
  /** Attributt-provenance for de realiserte verdiene. */
  attributeProvenance: z.array(AttributeProvenance).default([]),
  /** Tetthet (g/ml) – settes også på utkastet; web re-utleder provenans fra navnet (ADR 0084). */
  densityGramPerMl: z.number().positive().optional(),
  gramPerPiece: z.number().positive().optional(),
  /**
   * Admin har merket ERNÆRING «ikke mulig å fylle ut» (ADR 0099 §5): ingrediensen regnes da som
   * avklart for hold-gaten (ADR 0098) selv uten næringsdata, og opplyses ærlig ved publisering.
   */
  nutritionImpossible: z.boolean().default(false),
  /** Enhetsdefinisjoner (klype → g/ml) admin fastsatte (ADR 0099 §6). */
  unitDefinitions: z.array(CompletionUnitDefinition).default([]),
});
export type AppliedCompletion = z.infer<typeof AppliedCompletion>;

const SUBDIR = "ingredient-completions";

function appliedPath(baseDir: string, ingredientId: string): string {
  return path.join(baseDir, SUBDIR, `${ingredientId}.applied.json`);
}

export async function saveAppliedCompletion(baseDir: string, applied: AppliedCompletion): Promise<void> {
  const validated = validateOrThrow(AppliedCompletion, applied, "AppliedCompletion");
  const file = appliedPath(baseDir, validated.ingredientId);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(validated, null, 2)}\n`, "utf8");
}

export async function loadAppliedCompletion(
  baseDir: string,
  ingredientId: string,
): Promise<AppliedCompletion | undefined> {
  const file = appliedPath(baseDir, ingredientId);
  if (!existsSync(file)) return undefined;
  return validateOrThrow(AppliedCompletion, JSON.parse(await readFile(file, "utf8")), "AppliedCompletion");
}

/** Alle realiserte fullføringer (for å bygge mengder/sett på tvers, f.eks. nutrition-impossible). */
export async function listAppliedCompletions(baseDir: string): Promise<AppliedCompletion[]> {
  const dir = path.join(baseDir, SUBDIR);
  let entries: string[];
  try {
    entries = await readdir(dir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const applied: AppliedCompletion[] = [];
  for (const entry of entries.sort()) {
    if (!entry.endsWith(".applied.json")) continue;
    applied.push(
      validateOrThrow(AppliedCompletion, JSON.parse(await readFile(path.join(dir, entry), "utf8")), "AppliedCompletion"),
    );
  }
  return applied;
}

/** Ingrediens-id-er der ERNÆRING er merket «ikke mulig» (hold-gaten skal da ikke holde tilbake). */
export async function nutritionImpossibleIds(baseDir: string): Promise<Set<string>> {
  const ids = new Set<string>();
  for (const applied of await listAppliedCompletions(baseDir)) {
    if (applied.nutritionImpossible) ids.add(applied.ingredientId);
  }
  return ids;
}

/** Slår realiserte tetthets-/stykkvekt-verdier inn på et ingrediens-utkast (ren funksjon). */
export function withAppliedMassFacts(ingredient: Ingredient, applied: AppliedCompletion | undefined): Ingredient {
  if (applied === undefined) return ingredient;
  if (applied.densityGramPerMl === undefined && applied.gramPerPiece === undefined) return ingredient;
  return {
    ...ingredient,
    ...(applied.densityGramPerMl !== undefined ? { densityGramPerMl: applied.densityGramPerMl } : {}),
    ...(applied.gramPerPiece !== undefined ? { gramPerPiece: applied.gramPerPiece } : {}),
  };
}
