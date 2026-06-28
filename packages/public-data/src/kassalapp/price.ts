/**
 * Ren omregning fra et Kassalapp-produkt til pris per kilo (NOK/kg) – uten nettverk, fullt testbar.
 *
 * Kassalapp oppgir pakkeprisen (`current_price`) og pakkestørrelsen (`weight` + `weight_unit`).
 * Prisformelen (`estimateRecipePricePerServing` i @etisk-mat/scoring) vekter etter LØST MASSE og
 * konsumerer prisbevis på `per_kg`-basis, så vi normaliserer alltid til NOK/kg her:
 *   - vektvarer (g/hg/kg)  → direkte
 *   - volumvarer (ml/dl/l) → via tetthet (densityGramPerMl = kg/l)
 *   - stykkvarer (stk/pk)  → via gram-per-stykk
 * Mangler tettheten/gram-per-stykk for en volum-/stykkvare, returneres en forklarende `reason` i
 * stedet for å gjette (kvalitetsgate, samme ånd som masse-/innhentingslagene ellers).
 */

/** Hvorfor en pris ikke kunne regnes om til NOK/kg. */
export type PricePerKgReason =
  | "missing_price"
  | "missing_weight"
  | "unknown_unit"
  | "missing_density"
  | "missing_gram_per_piece";

export interface PricePerKgOk {
  ok: true;
  /** Pris per kilo i NOK. */
  nokPerKg: number;
  /** Hva omregningen bygde på. */
  basis: "weight" | "volume" | "piece";
  /** Pakkestørrelsen i kilo som prisen ble delt på (for sporbarhet). */
  packageKg: number;
}
export interface PricePerKgFailure {
  ok: false;
  reason: PricePerKgReason;
}
export type PricePerKgResult = PricePerKgOk | PricePerKgFailure;

export interface PricePerKgContext {
  /** Tetthet (g/ml = kg/l) for volum→masse. Fra ingrediensen (Matvaretabellen). */
  densityGramPerMl?: number;
  /** Gram per stykk for stykk→masse. Fra ingrediensen (Matvaretabellen). */
  gramPerPiece?: number;
}

export interface KassalappPriceInput {
  /** Pakkeprisen i NOK (`current_price`). */
  currentPrice?: number | null;
  /** Pakkestørrelsen (`weight`). */
  weight?: number | null;
  /** Enhet for pakkestørrelsen (`weight_unit`), f.eks. "g", "kg", "l", "stk". */
  weightUnit?: string | null;
}

/** Pakkestørrelse utledet fra et produktnavn. */
export interface ParsedWeight {
  weight: number;
  unit: string;
}

/** Alle enheter vi kan tolke i et navn (vekt + volum), for navn-parseren. */
const NAME_WEIGHT_UNITS = "kg|g|hg|mg|l|dl|cl|ml";

/**
 * Utleder pakkestørrelse fra et produktNAVN når de strukturerte feltene mangler. Bekreftet ved første
 * live henting: Kassalapp lar ofte `weight`/`weight_unit` være `null`, og oppgir størrelsen i navnet
 * («Änglamark Hvetemel 1kg», «Regal Bakerens Utvalgte Hvetemel 2000g», «Hvetemel Siktet 2kg
 * Møllerens»). Vi tolker derfor navnet KONSERVATIVT:
 *  - flerpakning «N x M <enhet>» (f.eks. «4stk x 2kg») → N·M (totalvekt),
 *  - ellers den FØRSTE «<tall> <enhet>»-token i navnet.
 * Finner vi ingen utvetydig størrelse, returneres `undefined` (vi gjetter ikke). Komma godtas som
 * desimaltegn (norsk). Enheten valideres siden av `productToPricePerKg`.
 */
export function parseWeightFromName(name: string | null | undefined): ParsedWeight | undefined {
  if (!name) return undefined;
  const text = name.toLowerCase();

  // Flerpakning: «4 x 2kg», «4stk x 2 kg», «2 × 500 g» → antall · størrelse (totalvekt).
  const multipack = new RegExp(
    `(\\d+)\\s*(?:stk\\.?|pk|pakke)?\\s*[x×]\\s*(\\d+(?:[.,]\\d+)?)\\s*(${NAME_WEIGHT_UNITS})\\b`,
  ).exec(text);
  if (multipack) {
    const [, countStr, sizeStr, unit] = multipack;
    const count = Number(countStr);
    const size = Number(sizeStr?.replace(",", "."));
    if (unit && Number.isFinite(count) && Number.isFinite(size) && count > 0 && size > 0) {
      return { weight: count * size, unit };
    }
  }

  // Enkelt størrelses-token: «1kg», «2000 g», «5 dl». Lookbehind `(?<!/)` hindrer at brøk-størrelser
  // som «1/2kg» feiltolkes som «2 kg» – da returnerer vi heller undefined enn å gjette feil.
  const single = new RegExp(`(?<![/\\d])(\\d+(?:[.,]\\d+)?)\\s*(${NAME_WEIGHT_UNITS})\\b`).exec(
    text,
  );
  if (single) {
    const [, sizeStr, unit] = single;
    const size = Number(sizeStr?.replace(",", "."));
    if (unit && Number.isFinite(size) && size > 0) return { weight: size, unit };
  }
  return undefined;
}

/**
 * Finner pakkestørrelse for et produkt: foretrekker de strukturerte feltene (`weight`/`weight_unit`),
 * og faller tilbake på navn-parseren når de mangler. Returnerer `source` for sporbarhet i beviset.
 */
export function resolveProductWeight(input: {
  weight?: number | null;
  weightUnit?: string | null;
  name?: string | null;
}): { weight: number; unit: string; source: "field" | "name" } | undefined {
  if (
    input.weight !== undefined &&
    input.weight !== null &&
    Number.isFinite(input.weight) &&
    input.weight > 0 &&
    typeof input.weightUnit === "string" &&
    input.weightUnit.trim().length > 0
  ) {
    return { weight: input.weight, unit: input.weightUnit, source: "field" };
  }
  const parsed = parseWeightFromName(input.name);
  return parsed ? { weight: parsed.weight, unit: parsed.unit, source: "name" } : undefined;
}

/** kg per enhet for vektenheter. */
const MASS_UNIT_TO_KG: Record<string, number> = {
  mg: 1e-6,
  g: 1e-3,
  gram: 1e-3,
  hg: 0.1,
  kg: 1,
};
/** liter per enhet for volumenheter. */
const VOLUME_UNIT_TO_LITER: Record<string, number> = {
  ml: 1e-3,
  cl: 1e-2,
  dl: 0.1,
  l: 1,
  liter: 1,
};
/** Enheter som betyr «stykk» – inkl. Kassalapps engelske `piece` og norske aliaser. */
const PIECE_UNITS = new Set([
  "piece",
  "pieces",
  "pcs",
  "stk",
  "stk.",
  "stykk",
  "stykker",
  "pk",
  "pakke",
  "stuks",
]);

/**
 * Regner et Kassalapp-produkt om til NOK/kg. Kaster aldri – returnerer `{ ok: false, reason }` når
 * omregningen ikke er forsvarlig (manglende pris/vekt/enhet eller manglende tetthet/gram-per-stykk).
 */
export function productToPricePerKg(
  input: KassalappPriceInput,
  ctx: PricePerKgContext = {},
): PricePerKgResult {
  const price = input.currentPrice;
  if (price === undefined || price === null || !Number.isFinite(price) || price <= 0) {
    return { ok: false, reason: "missing_price" };
  }
  const weight = input.weight;
  if (weight === undefined || weight === null || !Number.isFinite(weight) || weight <= 0) {
    return { ok: false, reason: "missing_weight" };
  }
  const unit = (input.weightUnit ?? "").trim().toLowerCase();

  const massFactor = MASS_UNIT_TO_KG[unit];
  if (massFactor !== undefined) {
    const packageKg = weight * massFactor;
    return { ok: true, nokPerKg: price / packageKg, basis: "weight", packageKg };
  }

  const literFactor = VOLUME_UNIT_TO_LITER[unit];
  if (literFactor !== undefined) {
    const density = ctx.densityGramPerMl;
    if (density === undefined || !Number.isFinite(density) || density <= 0) {
      return { ok: false, reason: "missing_density" };
    }
    // kg = liter × (kg/l); kg/l == g/ml == densityGramPerMl.
    const packageKg = weight * literFactor * density;
    return { ok: true, nokPerKg: price / packageKg, basis: "volume", packageKg };
  }

  if (PIECE_UNITS.has(unit)) {
    const gpp = ctx.gramPerPiece;
    if (gpp === undefined || !Number.isFinite(gpp) || gpp <= 0) {
      return { ok: false, reason: "missing_gram_per_piece" };
    }
    const packageKg = (weight * gpp) / 1000;
    return { ok: true, nokPerKg: price / packageKg, basis: "piece", packageKg };
  }

  return { ok: false, reason: "unknown_unit" };
}
