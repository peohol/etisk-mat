/**
 * Gjenbrukbare kjerner for miljø-, biodiversitets- og velferds-innhentingen (ADR 0074–0076), brukt av
 * auto-innhentingen (`acquire-gaps` i apps/worker). Hver leser sin acquired-fixture FRISKT fra disk
 * (så flere ingredienser hentet i SAMME prosess ser hverandre) og skriver mappingen tilbake.
 *
 * Importerer KUN bladmoduler (pooreNemecek, biodiversityRubric) – ikke index.ts – for å unngå
 * sirkulær import. «Allerede kuratert?»-sjekken gjøres av kalleren via index-kartene; runnerne her
 * vokter bare mot duplikat i den auto-hentede fixturen. Ingen nettverk.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import type { IngredientCategory } from "@etisk-mat/domain";
import {
  buildPooreNemecekEvidence,
  PooreNemecekSelectionSchema,
  suggestPooreNemecekProduct,
  type PooreNemecekSelection,
} from "./pooreNemecek";
import {
  BiodiversitySelectionSchema,
  suggestBiodiversityRisk,
  type BiodiversitySelection,
} from "./biodiversityRubric";

const DEFAULT_FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
const WelfareSelectionSchema = z.object({ ingredientId: z.string().min(1) });

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

/** Skriver JSON pent (2 mellomrom + avsluttende linjeskift) – samme format overalt i innhentingen. */
function writeJsonFile(path: string, value: unknown): void {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

export interface EnvironmentAcquireResult {
  status: "acquired" | "already_present" | "no_suggestion";
  product?: string;
  message: string;
}

export function runEnvironmentAcquire(opts: {
  ingredientId: string;
  name?: string;
  category?: IngredientCategory;
  product?: string;
  /** Overstyr visningsetikett (CLI-bruk). Default: «<navn> (<produkt>)». */
  label?: string;
  /** Overstyr begrunnelse (CLI-bruk). */
  rationale?: string;
  dryRun?: boolean;
  fixturesDir?: string;
}): EnvironmentAcquireResult {
  const path = join(opts.fixturesDir ?? DEFAULT_FIXTURES, "acquired-environment-selection.json");
  const acquired = readJson<PooreNemecekSelection[]>(path);
  const existing = acquired.find((s) => s.ingredientId === opts.ingredientId);
  if (existing) {
    // Returner det eksisterende produktet, slik at biodiversitets-tieren kan tråes på tvers av kjøringer.
    return {
      status: "already_present",
      product: existing.product,
      message: `${opts.ingredientId} har allerede P&N-miljømapping («${existing.product}»).`,
    };
  }
  const product =
    opts.product ?? suggestPooreNemecekProduct(opts.name ?? opts.ingredientId, opts.category);
  if (product === undefined) {
    return {
      status: "no_suggestion",
      message: `Fant ingen trygg P&N-kategori for «${opts.name ?? opts.ingredientId}» – til review.`,
    };
  }
  const name = opts.name ?? opts.ingredientId;
  const selection: PooreNemecekSelection = {
    ingredientId: opts.ingredientId,
    product,
    label: opts.label ?? `${name} (${product})`,
    rationale:
      opts.rationale ??
      `Auto-mappet til P&N-kategori «${product}» (globalt snitt). Grov kategori – bør reviewes.`,
  };
  buildPooreNemecekEvidence(selection); // valider at mappingen bygger gyldige bevis
  if (!opts.dryRun) {
    acquired.push(selection);
    PooreNemecekSelectionSchema.array().parse(acquired);
    writeJsonFile(path, acquired);
  }
  return {
    status: "acquired",
    product,
    message: `Miljø (P&N): ${opts.ingredientId} → «${product}».`,
  };
}

export interface BiodiversityAcquireResult {
  status: "acquired" | "already_present" | "no_suggestion";
  risk?: string;
  message: string;
}

export function runBiodiversityAcquire(opts: {
  ingredientId: string;
  name?: string;
  category?: IngredientCategory;
  /** Det allerede valgte P&N-produktet (sterkest signal for vare-/avskogingsrisiko). */
  product?: string;
  dryRun?: boolean;
  fixturesDir?: string;
}): BiodiversityAcquireResult {
  const path = join(opts.fixturesDir ?? DEFAULT_FIXTURES, "acquired-biodiversity-selection.json");
  const acquired = readJson<BiodiversitySelection[]>(path);
  if (acquired.some((s) => s.ingredientId === opts.ingredientId)) {
    return {
      status: "already_present",
      message: `${opts.ingredientId} har allerede biodiversitets-mapping.`,
    };
  }
  const suggestion = suggestBiodiversityRisk(
    opts.name ?? opts.ingredientId,
    opts.category,
    opts.product,
  );
  if (suggestion === undefined) {
    return {
      status: "no_suggestion",
      message: `Fant ingen trygg biodiversitets-tier for «${opts.name ?? opts.ingredientId}» – til review.`,
    };
  }
  const selection: BiodiversitySelection = { ingredientId: opts.ingredientId, ...suggestion };
  if (!opts.dryRun) {
    acquired.push(selection);
    BiodiversitySelectionSchema.array().parse(acquired);
    writeJsonFile(path, acquired);
  }
  return {
    status: "acquired",
    risk: suggestion.risk,
    message: `Biodiversitet: ${opts.ingredientId} → ${suggestion.risk} (${suggestion.commodity}).`,
  };
}

export interface WelfareAcquireResult {
  status: "acquired" | "already_present";
  message: string;
}

/**
 * Skriver en melkeku-velferdsmapping. Kalleren MÅ ha verifisert at ingrediensen er norsk meieri
 * (kategori `meieri`, ikke i NON_NORWEGIAN_DAIRY_IDS) og ikke allerede kuratert – denne vokter bare
 * mot duplikat i den auto-hentede fixturen.
 */
export function runWelfareAcquire(opts: {
  ingredientId: string;
  dryRun?: boolean;
  fixturesDir?: string;
}): WelfareAcquireResult {
  const path = join(opts.fixturesDir ?? DEFAULT_FIXTURES, "acquired-welfare-selection.json");
  const acquired = readJson<{ ingredientId: string }[]>(path);
  if (acquired.some((s) => s.ingredientId === opts.ingredientId)) {
    return {
      status: "already_present",
      message: `${opts.ingredientId} har allerede melkeku-velferd.`,
    };
  }
  if (!opts.dryRun) {
    acquired.push({ ingredientId: opts.ingredientId });
    WelfareSelectionSchema.array().parse(acquired);
    writeJsonFile(path, acquired);
  }
  return {
    status: "acquired",
    message: `Dyrevelferd (melkeku): ${opts.ingredientId} → welfare-rubric-cattle@0.1.0.`,
  };
}
