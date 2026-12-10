/**
 * Ren omregning fra et Kassalapp-produkt til pris per kilo (NOK/kg) – uten nettverk, fullt testbar.
 *
 * Kassalapp oppgir pakkeprisen (`current_price`) og pakkestørrelsen (`weight` + `weight_unit`).
 * Prisformelen (`estimateRecipePricePerServing` i @etisk-mat/scoring) vekter etter LØST MASSE og
 * konsumerer prisbevis på `per_kg`-basis, så vi normaliserer alltid til NOK/kg her:
 *   - vektvarer (g/hg/kg)  → direkte
 *   - volumvarer (ml/dl/l) → via tetthet (densityGramPerMl = kg/l)
 *   - stykkvarer (stk)     → via gram-per-stykk (aldri en bunt, potte eller pakke med ukjent innhold)
 *   - varer i lake/olje    → avrent vekt når den er oppgitt; ellers en kildebelagt andel når en regel
 *                            gir lov (ADR 0191); ellers ingen pris
 * Mangler tettheten/gram-per-stykk for en volum-/stykkvare, returneres en forklarende `reason` i
 * stedet for å gjette (kvalitetsgate, samme ånd som masse-/innhentingslagene ellers).
 */

import type { PriceObservation } from "@etisk-mat/domain";
import { drainedFractionFor } from "./drainedFraction";

/** Hvorfor en pris ikke kunne regnes om til NOK/kg. */
export type PricePerKgReason =
  | "missing_price"
  | "missing_weight"
  | "unknown_unit"
  | "missing_density"
  | "missing_gram_per_piece"
  /** Varen ligger i lake/olje/vann, og verken Kassalapp eller varenavnet oppgir avrent vekt. */
  | "drained_weight_unknown"
  /** Pakningen er en bunt/potte/pakke o.l. med ukjent innhold – ikke ett stykk. */
  | "bundle_not_piece"
  /** Potteplante: vekten gjelder planten med jord og potte, ikke det som spises. */
  | "potted_plant";

/** Forklaring på norsk for hver grunn (vises til agenter og i innhentingsrapporter). */
export const PRICE_PER_KG_REASON_TEXT: Readonly<Record<PricePerKgReason, string>> = {
  missing_price: "mangler pris",
  missing_weight: "mangler pakningsstørrelse",
  unknown_unit: "ukjent enhet på pakningen",
  missing_density:
    "volumvare, men ingen godkjent kilde (Matvaretabellen eller FAO/INFOODS) har tetthet for ingrediensen",
  missing_gram_per_piece: "stykkvare, men ingrediensen mangler vekt per stykk",
  drained_weight_unknown:
    "varen ligger i lake, olje eller vann, og avrent vekt er ikke oppgitt (prisen ville gjelde væsken også)",
  bundle_not_piece:
    "selges som bunt, potte, pakke e.l. med ukjent innhold, så den kan ikke regnes som ett stykk",
  potted_plant:
    "potteplante: vekten gjelder planten med jord og potte, ikke bladene som spises (velg en vare med nettovekt, f.eks. skårne urter i pakke)",
};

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
  /**
   * En avgjort regel (`grants: ["drained_fraction"]`) lar en vare i lake uten oppgitt avrent vekt
   * regnes om med standardens kildebelagte andel (ADR 0191, `drainedFractionFor`).
   */
  allowDrainedFraction?: boolean;
}

export interface KassalappPriceInput {
  /** Pakkeprisen i NOK (`current_price`). */
  currentPrice?: number | null;
  /** Pakkestørrelsen (`weight`). */
  weight?: number | null;
  /** Enhet for pakkestørrelsen (`weight_unit`), f.eks. "g", "kg", "l", "stk". */
  weightUnit?: string | null;
}

/** Hvor pakkestørrelsen kom fra: strukturerte felt, varenavnet, eller oppgitt avrent vekt. */
export type PackageWeightSource = PriceObservation["weightSource"];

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
const PIECE_UNITS = new Set(["piece", "pieces", "pcs", "stk", "stk.", "stykk", "stykker", "stuks"]);

/**
 * Pakninger med ukjent innhold (bunt dill, potte basilikum, pakke egg): ett «stykk» av disse er ikke ett
 * stykk av ingrediensen, så vekt per stykk kan ikke brukes. Ordene gjelder både som enhet og i varenavnet
 * (når Kassalapp sier «1 stk» om en bunt).
 */
const BUNDLE_WORDS = [
  "bunt",
  "bunter",
  "knippe",
  "bunke",
  "potte",
  "pk",
  "pakke",
  "pakning",
  "nett",
  "kurv",
  "brett",
];
const BUNDLE_UNITS = new Set(BUNDLE_WORDS);

/** Ord eller uttrykk i varenavn/-beskrivelse som betyr at varen ligger i væske (avrent vekt gjelder). */
const LIQUID_PACKED_WORDS = [
  "lake",
  "saltlake",
  "eddiklake",
  "i olje",
  "i vann",
  "oliven",
  "kapers",
  "sylteagurk",
  "sylteagurker",
  "drained",
  "avrent",
];

/** Treffer hele ord (også med æøå), aldri en del av et lengre ord («olivenolje» er ikke «oliven»). */
function wordPattern(words: readonly string[]): RegExp {
  const escaped = words.map((word) =>
    word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+"),
  );
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${escaped.join("|")})(?![\\p{L}])`, "iu");
}
const LIQUID_PACKED_PATTERN = wordPattern(LIQUID_PACKED_WORDS);
const BUNDLE_PATTERN = wordPattern(BUNDLE_WORDS);
/** Ord i varenavnet som betyr at varen er en levende plante i potte (urter o.l.). */
const POTTED_PATTERN = wordPattern(["potte", "potter", "i potte"]);

/**
 * Ligger varen i lake, olje eller vann? Leses bare fra varenavnet: beskrivelser har ofte tilberedning
 * («kokes i vann») og ville gitt falske treff.
 */
export function isLiquidPacked(name: string | null | undefined): boolean {
  return !!name && LIQUID_PACKED_PATTERN.test(name);
}

const DRAINED_UNITS = "kg|g";
/** Mengde med valgfri flerpakning: «150», «1,2», «3 x 56» (samme tolkning som `parseWeightFromName`). */
const AMOUNT = "(?<![\\d.,])(?:(\\d+)\\s*(?:stk\\.?)?\\s*[x×]\\s*)?(\\d+(?:[.,]\\d+)?)";
const DRAINED_WORD = "(?:avrent|drained)";
/** «Avrent vekt: 150 g», «avrent ca. 3 x 56 g», «Drained weight 90 g». */
const DRAINED_FORWARD = new RegExp(
  `${DRAINED_WORD}(?:\\s+(?:vekt|weight))?\\s*[:=]?\\s*(?:ca\\.?\\s*)?${AMOUNT}\\s*(${DRAINED_UNITS})\\b`,
  "iu",
);
/** «150 g avrent», «3 x 56g (avrent vekt)». Bare i varenavn: i beskrivelser er dette ofte næringstekst. */
const DRAINED_TRAILING = new RegExp(
  `${AMOUNT}\\s*(${DRAINED_UNITS})\\s*\\(?\\s*${DRAINED_WORD}`,
  "iu",
);
/** «per 100 g», «pr. 100 g»: en referansemengde (næringsinnhold), ikke pakningens vekt. */
const PER_REFERENCE = /(?:^|[^\p{L}])(?:per|pr)\.?\s*$/iu;

/**
 * Avrent vekt oppgitt i en tekst, eller undefined. `allowTrailing` tillater «150 g avrent» (varenavn);
 * i Kassalapps beskrivelse godtas bare «avrent vekt: 150 g», fordi «per 100 g avrent vare» er næringstekst.
 * En mengde rett etter «per»/«pr.» godtas aldri. Flerpakning («3 x 56 g») gir totalvekten.
 */
export function parseDrainedWeight(
  text: string | null | undefined,
  options: { allowTrailing?: boolean } = {},
): ParsedWeight | undefined {
  if (!text) return undefined;
  const patterns = options.allowTrailing ? [DRAINED_FORWARD, DRAINED_TRAILING] : [DRAINED_FORWARD];
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    if (!match) continue;
    // Mengden begynner der det første tallet i treffet står.
    const amountStart = match.index + match[0].search(/\d/);
    if (PER_REFERENCE.test(text.slice(0, amountStart))) continue;
    const count = match[1] !== undefined ? Number(match[1]) : 1;
    const size = Number(match[2]?.replace(",", "."));
    const unit = match[3]?.toLowerCase();
    if (unit && Number.isFinite(size) && size > 0 && Number.isFinite(count) && count > 0) {
      return { weight: count * size, unit };
    }
  }
  return undefined;
}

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

  if (BUNDLE_UNITS.has(unit)) return { ok: false, reason: "bundle_not_piece" };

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

/** Det en Kassalapp-vare trenger for å regnes om (felt fra `KassalappProduct`). */
export interface PricedProductInput {
  name: string;
  description?: string | null;
  weight?: number | null;
  weight_unit?: string | null;
  /** Pakkeprisen i NOK, allerede hentet ut (`currentPriceNok`). */
  currentPrice?: number | null;
}

/** Pakkestørrelsen prisen ble delt på, og hvor den kom fra. */
export interface ResolvedPackageWeight {
  weight: number;
  unit: string;
  source: PackageWeightSource;
}

export type ProductPricePerKgResult =
  | (PricePerKgOk & { package: ResolvedPackageWeight })
  | (PricePerKgFailure & { package?: ResolvedPackageWeight });

/**
 * Avrent vekt anslått fra pakningens vekt og standardens kildebelagte andel. Bare vektenheter: en vare i
 * lake oppgitt i liter kan ikke deles opp i fast stoff og væske.
 */
function estimatedDrainedWeight(product: PricedProductInput): ResolvedPackageWeight | undefined {
  const fraction = drainedFractionFor(product.name);
  if (!fraction) return undefined;
  // Andelen skal bare brukes på vekten MED lake. Vekten i varenavnet er etikettens nettovekt (med lake);
  // feltet kan avvike fordi enkelte butikker (Oda) legger inn den avrente vekten der, og da ville andelen
  // blitt brukt to ganger (340 g → 170 g → 67 g). Navnet går derfor foran feltet.
  const fromName = parseWeightFromName(product.name);
  const net =
    fromName && MASS_UNIT_TO_KG[fromName.unit.trim().toLowerCase()] !== undefined
      ? { ...fromName, source: "name" as const }
      : resolveProductWeight({ weight: product.weight, weightUnit: product.weight_unit });
  if (!net || MASS_UNIT_TO_KG[net.unit.trim().toLowerCase()] === undefined) return undefined;
  return {
    weight: net.weight * fraction.fraction,
    unit: net.unit,
    source: "drained_estimated",
  };
}

/**
 * Én felles vei fra en Kassalapp-vare til kr/kg, brukt av agentflyten, innhentingen og skriptene:
 *  1. Avrent vekt (navn, ellers Kassalapps beskrivelse) går foran nettovekten, fordi lake/olje ikke spises.
 *  2. Ligger varen i væske uten oppgitt avrent vekt, avvises den (`drained_weight_unknown`), med mindre en
 *     regel gir lov til standardens kildebelagte andel (ADR 0191).
 *  3. Ellers pakkestørrelse fra felt eller navn; en bunt/potte/pakke regnes aldri som ett stykk, og en
 *     potteplantes vekt (med jord og potte) brukes aldri (`potted_plant`).
 * Avrent vekt leses også fra beskrivelsen, men om varen ligger i væske avgjøres bare av navnet.
 */
export function productPricePerKg(
  product: PricedProductInput,
  ctx: PricePerKgContext = {},
): ProductPricePerKgResult {
  const drained =
    parseDrainedWeight(product.name, { allowTrailing: true }) ??
    parseDrainedWeight(product.description);
  let pkg: ResolvedPackageWeight | undefined;
  if (drained) {
    pkg = { ...drained, source: "drained" };
  } else if (isLiquidPacked(product.name)) {
    const estimated = ctx.allowDrainedFraction ? estimatedDrainedWeight(product) : undefined;
    if (!estimated) return { ok: false, reason: "drained_weight_unknown" };
    pkg = estimated;
  } else {
    pkg = resolveProductWeight({
      weight: product.weight,
      weightUnit: product.weight_unit,
      name: product.name,
    });
  }
  if (!pkg) return { ok: false, reason: "missing_weight" };
  // En potteplante veies med jord og potte: kiloprisen ville bli flere ganger for lav (pilotfunn
  // 2026-12-10: basilikum, koriander, persille og dill på 94–134 kr/kg mot 750–1000 kr/kg for skårne).
  if (POTTED_PATTERN.test(product.name) && !PIECE_UNITS.has(pkg.unit.trim().toLowerCase())) {
    return { ok: false, reason: "potted_plant", package: pkg };
  }
  // «1 stk» som egentlig er én bunt/potte/pakke: antallet sier ingenting om hvor mange stykk som er i.
  if (
    pkg.weight === 1 &&
    PIECE_UNITS.has(pkg.unit.trim().toLowerCase()) &&
    BUNDLE_PATTERN.test(product.name)
  ) {
    return { ok: false, reason: "bundle_not_piece", package: pkg };
  }
  const price = productToPricePerKg(
    { currentPrice: product.currentPrice, weight: pkg.weight, weightUnit: pkg.unit },
    ctx,
  );
  return { ...price, package: pkg };
}
