/**
 * Gjenbrukbare kjerner for miljø-, biodiversitets- og velferds-innhentingen (ADR 0074–0076), brukt av
 * auto-innhentingen (`acquire-gaps` i apps/worker). Hver leser sin acquired-fixture FRISKT fra disk
 * (så flere ingredienser hentet i SAMME prosess ser hverandre) og skriver mappingen tilbake.
 *
 * Importerer KUN bladmoduler (pooreNemecek, agribalyseFallback, biodiversityRubric) – ikke index.ts – for å unngå
 * sirkulær import. «Allerede kuratert?»-sjekken gjøres av kalleren via index-kartene; runnerne her
 * vokter bare mot duplikat i den auto-hentede fixturen. Ingen nettverk.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { WelfareSourceAnimal } from "@etisk-mat/domain";
import type { IngredientCategory } from "@etisk-mat/domain";
import {
  buildPooreNemecekEvidence,
  PooreNemecekSelectionSchema,
  suggestPooreNemecekProduct,
  type PooreNemecekSelection,
} from "./pooreNemecek";
import { hasAgribalyseFallback } from "./agribalyseFallback";
import {
  BiodiversitySelectionSchema,
  suggestBiodiversityRisk,
  type BiodiversitySelection,
} from "./biodiversityRubric";

const DEFAULT_FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
// Generalisert kildedyr-mapping (ADR 0138): bærer `sourceAnimal`, bundet til WelfareSourceAnimal.
const WelfareSourceSelectionSchema = z.object({
  ingredientId: z.string().min(1),
  sourceAnimal: WelfareSourceAnimal,
  rationale: z.string().min(1).optional(),
});
type WelfareSourceSelection = z.infer<typeof WelfareSourceSelectionSchema>;

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

/** Skriver JSON pent (2 mellomrom + avsluttende linjeskift) – samme format overalt i innhentingen. */
function writeJsonFile(path: string, value: unknown): void {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

export interface EnvironmentAcquireResult {
  /** `covered_by_fallback`: AGRIBALYSE-fallback gir alt miljøtallene, og en P&N-rad ville brutt ADR 0107. */
  status: "acquired" | "already_present" | "covered_by_fallback" | "no_suggestion";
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
  // Invarianten i index.ts stopper hele innlastingen når begge finnes, så raden må aldri skrives (#669).
  if (hasAgribalyseFallback(opts.ingredientId)) {
    return {
      status: "covered_by_fallback",
      message: `${opts.ingredientId} har alt miljødata fra AGRIBALYSE-fallback (ADR 0107).`,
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

/** Hvilken rubrikkversjon hvert kildedyr mater (kun for lesbar melding; selve avbildningen bor i scoring). */
const RUBRIC_BY_ANIMAL: Record<WelfareSourceAnimal, string> = {
  melkeku: "welfare-rubric-cattle@0.1.0",
  verpehøne: "welfare-rubric-hen@0.1.0",
  oppdrettslaks: "welfare-rubric@0.1.0",
  sau: "welfare-rubric-sheep@0.1.0",
  lam: "welfare-rubric-sheep@0.1.0",
  geit: "welfare-rubric-goat@0.1.0",
  gris: "welfare-rubric-pig@0.1.0",
  slaktekylling: "welfare-rubric-broiler@0.1.0",
  kalkun: "welfare-rubric-turkey@0.1.0",
  and: "welfare-rubric-duck@0.1.0",
  storfe: "welfare-rubric-beef@0.1.0",
  villfisk: "welfare-rubric-wild-fish@0.1.0",
};

/**
 * Skriver en GENERALISERT kildedyr-mapping (ADR 0138): `{ ingredientId, sourceAnimal }` →
 * `acquired-welfare-sources.json`. Velferd følger kildedyret (ADR 0136), så dette dekker ALLE
 * rubrikk-dekte dyr (ikke bare melkeku). Kalleren MÅ ha verifisert at klassifiseringen er korrekt
 * (entydig kildedyr, ikke i NON_NORWEGIAN_DAIRY_IDS for melkeku, ikke allerede mappet) – denne vokter
 * bare mot duplikat i den auto-hentede fixturen. Velferdstallene er deterministiske (prinsipp 9);
 * mappingen velger bare rubrikk.
 */
export function runWelfareAcquire(opts: {
  ingredientId: string;
  sourceAnimal: WelfareSourceAnimal;
  rationale?: string;
  dryRun?: boolean;
  fixturesDir?: string;
}): WelfareAcquireResult {
  const path = join(opts.fixturesDir ?? DEFAULT_FIXTURES, "acquired-welfare-sources.json");
  const acquired = readJson<WelfareSourceSelection[]>(path);
  if (acquired.some((s) => s.ingredientId === opts.ingredientId)) {
    return {
      status: "already_present",
      message: `${opts.ingredientId} har allerede en kildedyr-mapping.`,
    };
  }
  if (!opts.dryRun) {
    const entry: WelfareSourceSelection = {
      ingredientId: opts.ingredientId,
      sourceAnimal: opts.sourceAnimal,
      ...(opts.rationale ? { rationale: opts.rationale } : {}),
    };
    acquired.push(entry);
    WelfareSourceSelectionSchema.array().parse(acquired);
    writeJsonFile(path, acquired);
  }
  return {
    status: "acquired",
    message: `Dyrevelferd (${opts.sourceAnimal}): ${opts.ingredientId} → ${RUBRIC_BY_ANIMAL[opts.sourceAnimal]}.`,
  };
}
