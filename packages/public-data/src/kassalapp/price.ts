/**
 * Ren omregning fra et Kassalapp-produkt til pris per kilo (NOK/kg) – uten nettverk, fullt testbar.
 *
 * Kassalapp oppgir pakkeprisen (`current_price`) og pakkestørrelsen (`weight` + `weight_unit`).
 * Prisformelen (`estimateRecipePricePerServing` i @etisk-mat/scoring) vekter etter LØST MASSE og
 * konsumerer prisbevis på `per_kg`-basis, så vi normaliserer alltid til NOK/kg her:
 *   - vektvarer (g/hg/kg)  → direkte
 *   - volumvarer (ml/dl/l) → via tetthet (densityGramPerMl = kg/l)
 *   - stykkvarer (stk)     → via gram-per-stykk (aldri en bunt, potte eller pakke med ukjent innhold)
 *   - varer i lake/olje    → avrent vekt når den er oppgitt; ellers produsentens andel i ingredienslisten;
 *                            ellers en kildebelagt andel når en regel gir lov (ADR 0191); ellers ingen pris
 *   - ferdig kraft         → hvor mye kraft pakningen gir, aldri vekten på terninger eller pulver (#871)
 * Åpenbare feil i kildedataene (pakningsvekt som strider mot varenavnet, plassholderpris, pris nær null)
 * gir en grunn i stedet for et tall.
 * Mangler tettheten/gram-per-stykk for en volum-/stykkvare, returneres en forklarende `reason` i
 * stedet for å gjette (kvalitetsgate, samme ånd som masse-/innhentingslagene ellers).
 */

import type { PriceObservation } from "@etisk-mat/domain";
import { currentPriceDate, currentPriceNok, type KassalappProduct } from "./api";
import { drainedFractionFor } from "./drainedFraction";
import {
  isCannedCategory,
  liquidPackingFromIngredients,
  type LiquidPacking,
} from "./liquidPacking";
import { splitByFreshness } from "./priceFreshness";
import { productShelves } from "./shelves";

/** Hvorfor en pris ikke kunne regnes om til NOK/kg. */
export type PricePerKgReason =
  | "missing_price"
  | "missing_weight"
  /** Butikken har lagt inn en fast pris som ikke gjelder varen (`PLACEHOLDER_PRICE_NOK`). */
  | "placeholder_price"
  /** Oppgitt pakningsvekt strider klart mot størrelsen i varenavnet. */
  | "package_size_conflict"
  /** Butikkene oppgir klart ulik pakningsvekt for samme strekkode, og ingen sier hva som er riktig. */
  | "package_size_disputed"
  /** Kiloprisen er så lav at pris eller pakningsvekt må være feil. */
  | "implausible_price"
  | "unknown_unit"
  | "missing_density"
  | "missing_gram_per_piece"
  /** Varen ligger i lake/olje/vann, og verken Kassalapp eller varenavnet oppgir avrent vekt. */
  | "drained_weight_unknown"
  /** Ingrediensen er ferdig kraft, og ingen butikk oppgir hvor mye kraft pakningen gir. */
  | "stock_yield_unknown"
  /** Pakningen er en bunt/potte/pakke o.l. med ukjent innhold – ikke ett stykk. */
  | "bundle_not_piece"
  /** Potteplante: vekten gjelder planten med jord og potte, ikke det som spises. */
  | "potted_plant";

/** Forklaring på norsk for hver grunn (vises til agenter og i innhentingsrapporter). */
export const PRICE_PER_KG_REASON_TEXT: Readonly<Record<PricePerKgReason, string>> = {
  missing_price: "mangler pris",
  missing_weight: "mangler pakningsstørrelse",
  placeholder_price: "prisen er en plassholder fra butikken (nøyaktig 1000 kr), ikke varens pris",
  package_size_conflict: "pakningsstørrelsen i Kassalapp strider mot størrelsen i varenavnet",
  package_size_disputed:
    "butikkene oppgir klart ulik pakningsstørrelse for samme strekkode, ofte med og uten lake, og ingen av dem oppgir avrent vekt",
  implausible_price: "kiloprisen er urimelig lav, så pris eller pakningsstørrelse må være feil",
  unknown_unit: "ukjent enhet på pakningen",
  missing_density:
    "volumvare, men ingen godkjent kilde (Matvaretabellen eller FAO/INFOODS) har tetthet for ingrediensen",
  missing_gram_per_piece: "stykkvare, men ingrediensen mangler vekt per stykk",
  drained_weight_unknown:
    "varen ligger i lake, olje eller vann, og avrent vekt er ikke oppgitt (prisen ville gjelde væsken også)",
  stock_yield_unknown:
    "ingrediensen er ferdig kraft, men ingen butikk oppgir hvor mange liter kraft pakningen gir (vekten på terninger, pulver eller konsentrat kan ikke brukes)",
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
  /**
   * Ingrediensen er ferdig kraft eller buljong (`isReadyStock`). Da regnes prisen av hvor mye ferdig kraft
   * pakningen gir, ikke av vekten på terningene.
   */
  readyStock?: boolean;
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
 * Ett størrelses-token i et navn. Lookbehind `(?<![/\\d])` hindrer at brøk-størrelser som «1/2kg»
 * feiltolkes som «2 kg».
 */
const NAME_SIZE = `(?<![/\\d])(\\d+(?:[.,]\\d+)?)\\s*(${NAME_WEIGHT_UNITS})\\b`;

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

  // Enkelt størrelses-token: «1kg», «2000 g», «5 dl».
  const single = new RegExp(NAME_SIZE).exec(text);
  if (single) {
    const [, sizeStr, unit] = single;
    const size = Number(sizeStr?.replace(",", "."));
    if (unit && Number.isFinite(size) && size > 0) return { weight: size, unit };
  }
  return undefined;
}

/**
 * Tegn på at varenavnet har flere antall, så det er uklart hva som telles: ytteremballasje («Kartong 6stk»),
 * pakker («2 pk 6 stk», «12-pk 6stk») og regnestykker («6 stk x 2», «10+2 stk»).
 */
const AMBIGUOUS_COUNT =
  /\b(?:kartong|eske|brett|kasse)\b|\d[\s-]*(?:pk|pakk|pakn)|\d\s*[x×+]|[x×+]\s*\d/iu;
/** «18stk», «2 stk», men ikke «8-10 stk» eller «1/2 stk». */
const NAME_COUNT = /(?<![\d.,/–-])(\d+)\s*(?:stk|stykk|stykker)(?![\p{L}])/giu;

/**
 * Antall stykk fra varenavnet («Egg Frittgående 18stk»), eller undefined når det ikke er entydig. «1 stk»
 * leses ikke: det sier ikke mer enn at varen selges enkeltvis.
 */
export function parseCountFromName(name: string | null | undefined): ParsedWeight | undefined {
  if (!name || AMBIGUOUS_COUNT.test(name)) return undefined;
  const counts = [...name.matchAll(NAME_COUNT)].map((match) => Number(match[1]));
  const [count] = counts;
  if (counts.length !== 1 || count === undefined || count < 2) return undefined;
  return { weight: count, unit: "stk" };
}

/**
 * Finner pakkestørrelse for et produkt: foretrekker de strukturerte feltene (`weight`/`weight_unit`),
 * og faller tilbake på vekt, volum eller antall i navnet når de mangler. Sier feltet bare «1 stk» om en vare
 * med vekt i navnet («Sukker 10kg 10x1kg»), er det pakningen som er stykket, og navnets vekt gjelder.
 * Returnerer `source` for sporbarhet i beviset.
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
    const field = { weight: input.weight, unit: input.weightUnit };
    const nameWeight = isOnePiece(field) ? parseWeightFromName(input.name) : undefined;
    return nameWeight ? { ...nameWeight, source: "name" } : { ...field, source: "field" };
  }
  const parsed = parseWeightFromName(input.name) ?? parseCountFromName(input.name);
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

function isPieceUnit(unit: string): boolean {
  return PIECE_UNITS.has(unit.trim().toLowerCase());
}

/** «1 stk» sier bare at varen selges enkeltvis, ikke hvor mye pakningen inneholder. */
function isOnePiece(size: ParsedWeight): boolean {
  return size.weight === 1 && isPieceUnit(size.unit);
}

/** Størrelsen i grunnenhet (kg, liter eller stykk), så «500 g» og «0,5 kg» kan sammenlignes. */
function baseSize(
  size: ParsedWeight,
): { kind: "mass" | "volume" | "piece"; amount: number } | undefined {
  const unit = size.unit.trim().toLowerCase();
  const kg = MASS_UNIT_TO_KG[unit];
  if (kg !== undefined) return { kind: "mass", amount: size.weight * kg };
  const liter = VOLUME_UNIT_TO_LITER[unit];
  if (liter !== undefined) return { kind: "volume", amount: size.weight * liter };
  return PIECE_UNITS.has(unit) ? { kind: "piece", amount: size.weight } : undefined;
}

const isVolume = (size: ParsedWeight): boolean => baseSize(size)?.kind === "volume";

/**
 * Så mange ganger må oppgitt pakningsvekt avvike fra varenavnet før den regnes som feil. Avrent mot
 * nettovekt og brutto mot netto gir ekte avvik på inntil det dobbelte.
 */
const SIZE_CONFLICT_FACTOR = 2;
/** Antall i navnet som en størrelse kan være ganget med: «0,33l … 20stk», «3pk», «x 3». */
const NAME_MULTIPLIER = /(\d+)\s*(?:stk|stykk|pk|pkn|pakke|pakker|pakning|x|×)|[x×]\s*(\d+)/giu;

/** Næringsmengder i navnet («20g protein», «protein 20g») er ikke pakningens størrelse. */
const NUTRIENTS = "protein|karbohydrat(?:er)?|fiber|fett|koffein";
const NAME_PACKAGE_SIZE = new RegExp(
  `(?<!(?<![\\p{L}])(?:${NUTRIENTS})\\s*)${NAME_SIZE}(?!\\s*(?:${NUTRIENTS})(?![\\p{L}]))`,
  "gu",
);

/** Volumet i varenavnet («Klar 4l», «6x200ml»), når navnet oppgir nøyaktig ett. */
function volumeInName(name: string): ParsedWeight | undefined {
  const first = parseWeightFromName(name);
  if (first && isVolume(first)) return first;
  const volumes = [...name.toLowerCase().matchAll(NAME_PACKAGE_SIZE)]
    .map((match) => ({ weight: Number(match[1]!.replace(",", ".")), unit: match[2]! }))
    .filter(isVolume);
  return volumes.length === 1 && volumes[0]!.weight > 0 ? volumes[0] : undefined;
}

/**
 * Strider oppgitt pakningsvekt klart mot varenavnet («3pk 450g» oppgitt som 450 000 g)? Feltet godtas når
 * det passer med én av størrelsene i navnet, alene eller ganget med et antall i navnet.
 */
function conflictsWithName(field: ParsedWeight, name: string): boolean {
  const size = baseSize(field);
  if (!size || size.kind === "piece") return false;
  const text = name.toLowerCase();
  const named = [...text.matchAll(NAME_PACKAGE_SIZE)]
    .map((match) => baseSize({ weight: Number(match[1]!.replace(",", ".")), unit: match[2]! }))
    .filter((candidate) => candidate?.kind === size.kind && candidate.amount > 0)
    .map((candidate) => candidate!.amount);
  if (named.length === 0) return false;
  const multipliers = [
    1,
    ...[...text.matchAll(NAME_MULTIPLIER)].map((match) => Number(match[1] ?? match[2])),
  ];
  return !named.some((amount) =>
    multipliers.some((count) => {
      const ratio = size.amount / (amount * count);
      return ratio <= SIZE_CONFLICT_FACTOR && ratio >= 1 / SIZE_CONFLICT_FACTOR;
    }),
  );
}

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
/** Hylla for ferske urter, men ikke «krydderurter-frosne». */
const FRESH_HERB_SHELF = /^krydderurter$/iu;
/** Størrelsen på potta: «Koriander 12cm Stor». */
const POT_SIZE = /\d\s*cm(?!\p{L})/iu;
/**
 * Ferske urter i pakker på minst så mange kilo er potteplanter. I et utvalg 1.1.2027 veide skårne urter 20–40 g
 * og potteplantene 171–650 g, også de som ikke sa det i navnet («Koriander 650g Ravnsborg»).
 */
const MIN_POTTED_HERB_KG = 0.15;

/** Er varen en levende plante i potte? Veies den, er jord og potte med i vekten. */
function isPottedPlant(product: PricedProductInput, size: ParsedWeight): boolean {
  if (POTTED_PATTERN.test(product.name)) return true;
  if (!productShelves(product).some((shelf) => FRESH_HERB_SHELF.test(shelf))) return false;
  const base = baseSize(size);
  return (
    POT_SIZE.test(product.name) || (base?.kind === "mass" && base.amount >= MIN_POTTED_HERB_KG)
  );
}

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
/** «inklusive lake», «Inkl Lake», «inkl. saltlake»: pakningsvekten har med væsken. */
const LIQUID_INCLUDED = /(?<![\p{L}])(?:inkl\.?|inklusive|inkludert)\s+\p{L}*lake(?![\p{L}])/iu;
const NAME_MASS = new RegExp(`${AMOUNT}\\s*(${DRAINED_UNITS})\\b`, "giu");

/**
 * Vekten uten lake når navnet oppgir begge vektene: «(125g) 225g Inklusive Lake», «9.1kg Inkl Lake 6.3kg
 * Poteter». Den minste er varen. Er det ikke nøyaktig to ulike vekter, er det uklart hva de gjelder.
 */
function weightWithoutIncludedLiquid(name: string): ParsedWeight | undefined {
  if (!LIQUID_INCLUDED.test(name)) return undefined;
  const [first, second, ...rest] = [...name.matchAll(NAME_MASS)].map((match) => {
    const unit = match[3]!.toLowerCase();
    const weight = Number(match[1] ?? 1) * Number(match[2]!.replace(",", "."));
    return { weight, unit, kg: weight * MASS_UNIT_TO_KG[unit]! };
  });
  if (!first || !second || rest.length > 0 || first.kg === second.kg) return undefined;
  const { weight, unit, kg } = first.kg < second.kg ? first : second;
  return kg > 0 ? { weight, unit } : undefined;
}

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
 * Fast pris enkelte butikker legger inn på ferskvarer som prises i butikken («Poteter Kokte pr Kg»,
 * «Pizza … Stykke Husets»). 26.12.2026 var alle varer til nøyaktig 1000 kr slike varer eller gavekort.
 */
const PLACEHOLDER_PRICE_NOK = 1000;
/**
 * Skjønnsmessig nedre grense for en ekte kilopris. I et uttrekk på 3148 varer 26.12.2026 lå alle
 * feilregistrerte pakninger på 0,14–0,15 kr/kg og den nest laveste gruppen på 5 kr/kg og oppover.
 */
const MIN_PLAUSIBLE_NOK_PER_KG = 0.5;

function plausiblePrice(
  price: number,
  basis: PricePerKgOk["basis"],
  packageKg: number,
): PricePerKgResult {
  const nokPerKg = price / packageKg;
  return nokPerKg < MIN_PLAUSIBLE_NOK_PER_KG
    ? { ok: false, reason: "implausible_price" }
    : { ok: true, nokPerKg, basis, packageKg };
}

/** Avrent vekt oppgitt i varenavnet, ellers i Kassalapps beskrivelse. */
function statedDrainedWeight(product: PricedProductInput): ParsedWeight | undefined {
  return (
    parseDrainedWeight(product.name, { allowTrailing: true }) ??
    weightWithoutIncludedLiquid(product.name) ??
    parseDrainedWeight(product.description)
  );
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
  if (price === PLACEHOLDER_PRICE_NOK) return { ok: false, reason: "placeholder_price" };
  const weight = input.weight;
  if (weight === undefined || weight === null || !Number.isFinite(weight) || weight <= 0) {
    return { ok: false, reason: "missing_weight" };
  }
  const unit = (input.weightUnit ?? "").trim().toLowerCase();

  const massFactor = MASS_UNIT_TO_KG[unit];
  if (massFactor !== undefined) {
    return plausiblePrice(price, "weight", weight * massFactor);
  }

  const literFactor = VOLUME_UNIT_TO_LITER[unit];
  if (literFactor !== undefined) {
    const density = ctx.densityGramPerMl;
    if (density === undefined || !Number.isFinite(density) || density <= 0) {
      return { ok: false, reason: "missing_density" };
    }
    // kg = liter × (kg/l); kg/l == g/ml == densityGramPerMl.
    return plausiblePrice(price, "volume", weight * literFactor * density);
  }

  if (BUNDLE_UNITS.has(unit)) return { ok: false, reason: "bundle_not_piece" };

  if (PIECE_UNITS.has(unit)) {
    const gpp = ctx.gramPerPiece;
    if (gpp === undefined || !Number.isFinite(gpp) || gpp <= 0) {
      return { ok: false, reason: "missing_gram_per_piece" };
    }
    return plausiblePrice(price, "piece", (weight * gpp) / 1000);
  }

  return { ok: false, reason: "unknown_unit" };
}

/** Det en Kassalapp-vare trenger for å regnes om (felt fra `KassalappProduct`). */
export interface PricedProductInput extends Partial<
  Pick<KassalappProduct, "current_price" | "price_history" | "ingredients" | "category" | "url">
> {
  name: string;
  description?: string | null;
  weight?: number | null;
  weight_unit?: string | null;
  /** Pakkeprisen i NOK, allerede hentet ut (`currentPriceNok`). */
  currentPrice?: number | null;
  /** Størrelsen andre butikker oppgir for samme strekkode (`withSharedPackageSize`). */
  sharedSize?: ParsedWeight;
  /** Avrent vekt en annen rad for samme strekkode oppgir (`withSharedPackageSize`). */
  sharedDrained?: ParsedWeight;
  /** Minste og største størrelse når butikkene er klart uenige for strekkoden (`withSharedPackageSize`). */
  disputedSizes?: readonly [ParsedWeight, ParsedWeight];
  /** Andre rader for strekkoden oppgir avrent vekt, men ikke helt den samme (`withSharedPackageSize`). */
  drainedWeightUnclear?: true;
  /** Varen ligger i væske ifølge en rad for strekkoden, med andelen når den er oppgitt. */
  sharedPacking?: LiquidPacking;
  /** Hvor mye ferdig kraft pakningen gir ifølge alle radene for strekkoden. Brukes bare med `readyStock`. */
  sharedYield?: SharedYield;
}

interface SharedYield {
  /** Volumet radene er enige om. */
  volume?: ParsedWeight;
  /** To volum butikkene er klart uenige om. */
  disputed?: readonly [ParsedWeight, ParsedWeight];
  /** En av radene sier at volumet ikke er ferdig kraft fra hele pakningen. Da gjelder ingen av volumene. */
  unusable?: true;
}

/** Det `withSharedPackageSize` legger til på hver rad. */
type SharedPackage = Pick<
  PricedProductInput,
  | "sharedSize"
  | "sharedDrained"
  | "disputedSizes"
  | "drainedWeightUnclear"
  | "sharedPacking"
  | "sharedYield"
>;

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
 * Vekten uten væske, regnet fra pakningens vekt og en andel. Bare vektenheter: en vare i lake oppgitt i liter
 * kan ikke deles opp i fast stoff og væske.
 */
function weightWithoutLiquid(
  product: PricedProductInput,
  fraction: number,
  source: "drained_estimated" | "drained_share",
): ResolvedPackageWeight | undefined {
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
    weight: net.weight * fraction,
    unit: net.unit,
    source,
  };
}

/** Hva navnet, kategorien og ingredienslisten sier om væsken, eller undefined når varen ikke ligger i væske. */
function liquidPacking(product: PricedProductInput): LiquidPacking | undefined {
  const fromList = liquidPackingFromIngredients(product.ingredients);
  if (isLiquidPacked(product.name)) return fromList ?? {};
  return isCannedCategory(product.category) ? fromList : undefined;
}

/** Avrent vekt for en vare i væske: produsentens andel, ellers standardens når en regel gir lov. */
function drainedWeightOf(
  product: PricedProductInput,
  packing: LiquidPacking,
  ctx: PricePerKgContext,
): ResolvedPackageWeight | undefined {
  if (packing.fraction !== undefined) {
    return weightWithoutLiquid(product, packing.fraction, "drained_share");
  }
  const standard = ctx.allowDrainedFraction ? drainedFractionFor(product.name) : undefined;
  return standard && weightWithoutLiquid(product, standard.fraction, "drained_estimated");
}

/** Konsentrat i flaske: volumet er konsentratet, ikke kraften det gir. */
const CONCENTRATE = /konsentr/iu;
/** «10 terninger à 5 dl», «5 dl per terning»: volumet gjelder ikke hele pakningen. */
const VOLUME_PER_PART = /(?<![\p{L}])(?:à|per|pr\.?)\s*(?:\d|terning|pose|beger)/iu;

/** Hvor mye ferdig kraft raden selv sier at pakningen gir, i feltet eller navnet. */
function statedYield(product: PricedProductInput): ResolvedPackageWeight | undefined {
  if (CONCENTRATE.test(product.name) || VOLUME_PER_PART.test(product.name)) return undefined;
  const field = resolveProductWeight({ weight: product.weight, weightUnit: product.weight_unit });
  if (field && baseSize(field)?.kind === "volume" && !conflictsWithName(field, product.name)) {
    return field;
  }
  const inName = volumeInName(product.name);
  return inName && { ...inName, source: "name" };
}

/** Hvor mye ferdig kraft pakningen gir: volumet raden selv oppgir, ellers det de andre butikkene er enige om. */
function stockYield(product: PricedProductInput): ResolvedPackageWeight | undefined {
  const { volume, unusable } = product.sharedYield ?? {};
  if (unusable) return undefined;
  return statedYield(product) ?? (volume && { ...volume, source: "other_store" });
}

/** Prisen per kilo ferdig kraft (#871). */
function readyStockPricePerKg(
  product: PricedProductInput,
  ctx: PricePerKgContext,
): ProductPricePerKgResult {
  const pkg = stockYield(product);
  if (!pkg) return { ok: false, reason: "stock_yield_unknown" };
  const price = productToPricePerKg(
    { currentPrice: product.currentPrice, weight: pkg.weight, weightUnit: pkg.unit },
    ctx,
  );
  return { ...price, package: pkg };
}

/** De to størrelsene butikkene er klart uenige om. For ferdig kraft teller bare hvor mye kraft pakningen gir. */
export function disputedPackageSizes(
  product: PricedProductInput,
  ctx: PricePerKgContext,
): readonly [ParsedWeight, ParsedWeight] | undefined {
  return ctx.readyStock ? product.sharedYield?.disputed : product.disputedSizes;
}

/**
 * Én felles vei fra en Kassalapp-vare til kr/kg, brukt av agentflyten, innhentingen og skriptene:
 *  1. Avrent vekt (navn, ellers Kassalapps beskrivelse, ellers en annen rad for samme strekkode) går foran
 *     nettovekten, fordi lake/olje ikke spises.
 *  2. Ligger varen i væske uten oppgitt avrent vekt, brukes andelen produsenten oppgir i ingredienslisten
 *     (#870), ellers standardens kildebelagte andel når en regel gir lov (ADR 0191). Uten andel avvises varen
 *     (`drained_weight_unknown`).
 *  3. Ellers pakkestørrelse fra felt eller navn; en bunt/potte/pakke regnes aldri som ett stykk, og en
 *     potteplantes vekt (med jord og potte) brukes aldri (`potted_plant`). Strider feltet klart mot navnet,
 *     brukes det ikke (`package_size_conflict`). Er butikkene klart uenige om
 *     størrelsen, brukes ingen av dem (`package_size_disputed`). Mangler størrelsen, eller står det
 *     bare «1 stk», gjelder den andre butikker er enige om
 *     for samme strekkode (`withSharedPackageSize`).
 * Avrent vekt leses også fra beskrivelsen, men om varen ligger i væske avgjøres bare av navnet, eller av
 * ingredienslisten når varen er hermetikk. Er ingrediensen ferdig kraft, gjelder bare volumet (`readyStock`).
 */
export function productPricePerKg(
  product: PricedProductInput,
  ctx: PricePerKgContext = {},
): ProductPricePerKgResult {
  // Før alt annet: er pakningen omstridt, er også en anslått avrent vekt av den det.
  if (disputedPackageSizes(product, ctx)) return { ok: false, reason: "package_size_disputed" };
  if (ctx.readyStock) return readyStockPricePerKg(product, ctx);
  const drained = statedDrainedWeight(product) ?? product.sharedDrained;
  const packing = product.sharedPacking ?? liquidPacking(product);
  let pkg: ResolvedPackageWeight | undefined;
  if (drained) {
    pkg = { ...drained, source: "drained" };
  } else if (product.drainedWeightUnclear) {
    return { ok: false, reason: "drained_weight_unknown" };
  } else if (packing) {
    pkg = drainedWeightOf(product, packing, ctx);
    if (!pkg) return { ok: false, reason: "drained_weight_unknown" };
  } else {
    pkg = resolveProductWeight({
      weight: product.weight,
      weightUnit: product.weight_unit,
      name: product.name,
    });
    if (pkg?.source === "field" && conflictsWithName(pkg, product.name)) {
      return { ok: false, reason: "package_size_conflict", package: pkg };
    }
    if (product.sharedSize && (!pkg || isOnePiece(pkg))) {
      pkg = { ...product.sharedSize, source: "other_store" };
    }
  }
  if (!pkg) return { ok: false, reason: "missing_weight" };
  // En potteplante veies med jord og potte: kiloprisen ville bli flere ganger for lav (pilotfunn
  // 2026-12-10: basilikum, koriander, persille og dill på 94–134 kr/kg mot 750–1000 kr/kg for skårne).
  if (!isPieceUnit(pkg.unit) && isPottedPlant(product, pkg)) {
    return { ok: false, reason: "potted_plant", package: pkg };
  }
  // «1 stk» som egentlig er én bunt/potte/pakke: antallet sier ingenting om hvor mange stykk som er i.
  if (isOnePiece(pkg) && BUNDLE_PATTERN.test(product.name)) {
    return { ok: false, reason: "bundle_not_piece", package: pkg };
  }
  const price = productToPricePerKg(
    { currentPrice: product.currentPrice, weight: pkg.weight, weightUnit: pkg.unit },
    ctx,
  );
  return { ...price, package: pkg };
}

/**
 * Koder butikkene lager selv (GS1-prefiks 02, 04 og 20–29, og korte koder): samme kode kan være ulike varer
 * i ulike kjeder.
 */
function isGlobalBarcode(ean: string): boolean {
  if (!/^\d{8,14}$/.test(ean)) return false;
  if (ean.length === 8) return !/^[02]/.test(ean);
  return !/^(?:0[24]|2)/.test(ean.padStart(14, "0").slice(1));
}

/** Største forskjell (andel) mellom to oppgitte størrelser som fortsatt regnes som samme pakning. */
const SAME_SIZE_TOLERANCE = 0.02;
/**
 * Så mange ganger må butikkenes størrelser avvike fra hverandre før de regnes som klart uenige. Avrunding og
 * små endringer av pakningen ligger under. Av 521 strekkoder 26.12.2026 var 25 over, nesten alle varer i lake
 * eller olje, der én butikk oppgir vekten uten væsken og resten vekten med.
 */
const DISPUTED_SIZE_FACTOR = 1.2;

type BaseSize = NonNullable<ReturnType<typeof baseSize>>;
interface ComparableSize {
  size: ParsedWeight;
  base: BaseSize;
}

/** Størrelsen raden oppgir, når den sier noe om innholdet og ikke strider mot navnet. */
function usableSize(offer: PricedProductInput): ComparableSize | undefined {
  const size = resolveProductWeight({
    weight: offer.weight,
    weightUnit: offer.weight_unit,
    name: offer.name,
  });
  const base = size && baseSize(size);
  if (!size || !base || isOnePiece(size) || conflictsWithName(size, offer.name)) return undefined;
  return { size, base };
}

const isSameSize = (a: BaseSize, b: BaseSize): boolean =>
  a.kind === b.kind && Math.abs(a.amount - b.amount) <= b.amount * SAME_SIZE_TOLERANCE;

/** Første størrelse når alle er enige om den, ellers undefined. */
function agreedSize(sizes: readonly ComparableSize[]): ParsedWeight | undefined {
  const [first] = sizes;
  if (!first || !sizes.every(({ base }) => isSameSize(base, first.base))) return undefined;
  return { weight: first.size.weight, unit: first.size.unit };
}

/** Minste og største størrelse når de er klart uenige, ellers undefined. Bare samme slag kan sammenlignes. */
function clearlyDifferent(
  sizes: readonly ComparableSize[],
): readonly [ParsedWeight, ParsedWeight] | undefined {
  const sorted = [...sizes].sort((a, b) => a.base.amount - b.base.amount);
  for (const kind of new Set(sorted.map(({ base }) => base.kind))) {
    const sameKind = sorted.filter(({ base }) => base.kind === kind);
    const smallest = sameKind[0]!;
    const largest = sameKind.at(-1)!;
    if (largest.base.amount > smallest.base.amount * DISPUTED_SIZE_FACTOR) {
      return [smallest.size, largest.size];
    }
  }
  return undefined;
}

/**
 * Hva oppgitt avrent vekt betyr for alle radene, eller undefined når ingen oppgir den. Ingen rad skal regnes
 * av nettovekten når en annen oppgir avrent vekt:
 *  - Enige: vekten gjelder alle.
 *  - Klart uenige, eller klart mer enn en hel pakning i en butikk (da kan den gjelde flere enheter): omstridt.
 *  - Litt uenige: radene beholder sin egen, og de andre får ingen.
 */
function sharedDrainedWeight(offers: readonly PricedProductInput[]): SharedPackage | undefined {
  const drained = offers.flatMap((offer): ComparableSize[] => {
    const size = statedDrainedWeight(offer);
    const base = size && baseSize(size);
    return size && base ? [{ size, base }] : [];
  });
  if (drained.length === 0) return undefined;
  const smallestDrained = drained.reduce((a, b) => (b.base.amount < a.base.amount ? b : a));
  const smallerPackages = offers
    .flatMap((offer) => usableSize(offer) ?? [])
    .filter(({ base }) => base.amount < smallestDrained.base.amount);
  const disputedSizes =
    clearlyDifferent(drained) ?? clearlyDifferent([...smallerPackages, smallestDrained]);
  if (disputedSizes) return { disputedSizes };
  const sharedDrained = agreedSize(drained);
  return sharedDrained ? { sharedDrained } : { drainedWeightUnclear: true };
}

const hasPrice = (offer: PricedProductInput): boolean =>
  (offer.currentPrice ?? currentPriceNok(offer) ?? null) !== null;

/** Radene med fersk pris. Rader uten pris og gamle rader kan gjelde en annen pakning. */
const freshOffers = (offers: readonly PricedProductInput[]): PricedProductInput[] =>
  splitByFreshness(offers.filter(hasPrice), currentPriceDate).fresh;

/** Minste og største størrelse når butikkene med ferske priser er klart uenige, ellers undefined. */
function disputedSizesOf(offers: readonly PricedProductInput[]): SharedPackage["disputedSizes"] {
  const sizes = freshOffers(offers).flatMap((offer) => usableSize(offer) ?? []);
  return clearlyDifferent(sizes) ?? differentThings(sizes);
}

/**
 * Så mange ganger kan kilo og liter for samme vare avvike. Matvarer veier fra omtrent 0,4 kg (gryn, iskrem) til
 * 1,4 kg (honning) per liter. Er forskjellen større, gjelder tallene ulike ting, som 80 g terninger som gir
 * 4 l buljong.
 */
const MASS_VOLUME_FACTOR = 4;

/** Vekten og volumet når de ikke kan gjelde det samme, ellers undefined. */
function differentThings(sizes: readonly ComparableSize[]): SharedPackage["disputedSizes"] {
  const mass = sizes.find(({ base }) => base.kind === "mass");
  const volume = sizes.find(({ base }) => base.kind === "volume");
  if (!mass || !volume) return undefined;
  const ratio = volume.base.amount / mass.base.amount;
  return ratio > MASS_VOLUME_FACTOR || ratio < 1 / MASS_VOLUME_FACTOR
    ? [mass.size, volume.size]
    : undefined;
}

const comparableYield = (offer: PricedProductInput): ComparableSize[] => {
  const size = statedYield(offer);
  const base = size && baseSize(size);
  return size && base ? [{ size: { weight: size.weight, unit: size.unit }, base }] : [];
};

/**
 * Hvor mye ferdig kraft radene til sammen sier at pakningen gir:
 *  - Kaller én butikk varen konsentrat, er utbyttet ukjent i alle.
 *  - Oppgir én butikk volumet per terning, er det samme tallet hos en annen butikk heller ikke hele pakningen.
 *  - Er butikkene klart uenige om volumet, er det omstridt, uansett hva de sier om vekten.
 */
function sharedYieldOf(offers: readonly PricedProductInput[]): SharedYield {
  if (offers.some(({ name }) => CONCENTRATE.test(name))) return { unusable: true };
  const volumes = offers.flatMap(comparableYield);
  const parts = offers.flatMap(({ name }) => {
    const part = VOLUME_PER_PART.test(name) ? volumeInName(name) : undefined;
    return (part && baseSize(part)) ?? [];
  });
  if (volumes.some(({ base }) => parts.some((part) => isSameSize(base, part)))) {
    return { unusable: true };
  }
  const disputed = clearlyDifferent(freshOffers(offers).flatMap(comparableYield));
  if (disputed) return { disputed };
  const volume = agreedSize(volumes);
  return volume ? { volume } : {};
}

/** Hvor mye to oppgitte andeler kan avvike og fortsatt være den samme (avrunding). */
const SAME_FRACTION_TOLERANCE = 0.02;

/**
 * Det radene sier om væsken, så samme strekkode regnes likt i alle butikkene, også der listen eller kategorien
 * mangler. Er de uenige om andelen, er den ukjent.
 */
function sharedPackingOf(offers: readonly PricedProductInput[]): LiquidPacking | undefined {
  const packings = offers.flatMap((offer) => liquidPacking(offer) ?? []);
  if (packings.length === 0) return undefined;
  const fractions = packings.flatMap(({ fraction }) => fraction ?? []);
  if (fractions.length === 0) return {};
  return Math.max(...fractions) - Math.min(...fractions) <= SAME_FRACTION_TOLERANCE
    ? { fraction: Math.min(...fractions) }
    : {};
}

/** Andelen av en butikkvare som er selve maten, uten væsken. */
export type DrainedShare =
  | {
      ok: true;
      fraction: number;
      /** `stated`: oppgitt avrent vekt delt på nettovekten. `producer`: andelen i ingredienslisten. */
      basis: "stated" | "producer";
    }
  | { ok: false; reason: "invalid_barcode" | "package_size_disputed" | "drained_weight_unknown" };

/**
 * Hvor stor del av pakningens nettovekt som er mat (#910), etter samme kilder og rekkefølge som kiloprisen
 * (`productPricePerKg`): oppgitt avrent vekt først, så andelen produsenten oppgir. Standardens andel er en
 * minsteverdi for pris (ADR 0191) og brukes ikke her. `offers` er samme strekkode i ulike butikker.
 */
export function drainedShareOf(ean: string, offers: readonly PricedProductInput[]): DrainedShare {
  if (!isGlobalBarcode(ean.trim())) return { ok: false, reason: "invalid_barcode" };
  const shared = sharedDrainedWeight(offers) ?? { disputedSizes: disputedSizesOf(offers) };
  if (shared.disputedSizes) return { ok: false, reason: "package_size_disputed" };
  if (shared.drainedWeightUnclear) return { ok: false, reason: "drained_weight_unknown" };
  const drained = shared.sharedDrained && baseSize(shared.sharedDrained);
  if (drained?.kind === "mass") {
    // Noen butikker oppgir den avrente vekten som størrelse. Nettovekten er det de andre er enige om.
    const netSizes = offers
      .flatMap((offer) => usableSize(offer) ?? [])
      .filter(({ base }) => base.kind === "mass" && !isSameSize(base, drained));
    const agreed = agreedSize(netSizes);
    const net = agreed && baseSize(agreed);
    if (netSizes.length > 0 && !net) return { ok: false, reason: "package_size_disputed" };
    if (net && net.amount > drained.amount) {
      return { ok: true, fraction: drained.amount / net.amount, basis: "stated" };
    }
  }
  const fraction = sharedPackingOf(offers)?.fraction;
  return fraction === undefined
    ? { ok: false, reason: "drained_weight_unknown" }
    : { ok: true, fraction, basis: "producer" };
}

/**
 * Det radene for samme strekkode sier om pakningen til sammen:
 *  - Oppgir noen av dem avrent vekt, avgjør den for alle butikkene (#807, `sharedDrainedWeight`).
 *  - Er butikkene klart uenige om størrelsen, eller kan ikke vekt og volum gjelde det samme (#871), merkes alle,
 *    så ingen av tallene brukes i det stille.
 *  - Er alle som oppgir en størrelse, enige, får butikkene som mangler den, samme størrelse. Ikke for varer i
 *    lake, der nettovekt og avrent vekt blandes.
 * Gjelder ikke butikkenes egne koder. `offers` er samme strekkode i ulike butikker.
 */
export function withSharedPackageSize<T extends PricedProductInput>(
  ean: string | null | undefined,
  offers: readonly T[],
): Array<T & SharedPackage> {
  if (!isGlobalBarcode(ean?.trim() ?? "")) return [...offers];
  const sharedYield = sharedYieldOf(offers);
  const forAll = (shared: SharedPackage) =>
    offers.map((offer) => ({ ...offer, sharedYield, ...shared }));
  const drained = sharedDrainedWeight(offers);
  if (drained) return forAll(drained);
  const disputedSizes = disputedSizesOf(offers);
  if (disputedSizes) return forAll({ disputedSizes });
  const sharedPacking = sharedPackingOf(offers);
  if (sharedPacking) return forAll({ sharedPacking });
  const sharedSize = agreedSize(offers.flatMap((offer) => usableSize(offer) ?? []));
  return forAll(sharedSize ? { sharedSize } : {});
}
