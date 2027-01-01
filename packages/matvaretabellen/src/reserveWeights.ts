import {
  AttributeProvenance,
  EvidenceItem,
  type GramPerPieceBySize,
  type VariantWeight,
  type VariantWeightFacts,
} from "@etisk-mat/domain";
import { faoDensitySource, findFaoDensityRow } from "@etisk-mat/density";
import { usdaMeasure, usdaWeights } from "./usda/usdaWeights";
import { USDA_SOURCE_RECORD_ID, USDA_TABLE, USDA_TITLE } from "./usda/usdaTable";

/**
 * Vekter fra reservekildene når Matvaretabellen og FAO-aliasene mangler dem (ADR 20261231-d6v7). Repo-eier godkjente
 * 31.12.2026 USDA som fast reserve for vekt. Hver kobling er valgt for hånd fra en rad som gjelder den samme varen, og
 * tallet leses alltid av kildens egen fil. Reglene:
 *
 * - En vekt ingrediensen alt har fra Matvaretabellen eller FAO, endres aldri. Reserven går foran et lån fra en annen vare.
 * - Vekten av en liten vare brukes bare når den er lavere enn standardvekten, så målene fra to land ikke motsier hverandre.
 * - En variant (bakepotet, makaroni) gjelder bare linjer der oppskriften nevner den. Veier USDA den med skall, gjelder også
 *   prisen vekten med skall.
 * - Begrensning: USDAs tetthet (`cup`) går foran tettheten i en lagret næringsrad i databasen, også når raden gjelder varen
 *   selv. Sjekk at varen ikke har en slik rad før du legger til en `cup`.
 *
 * Mangler en vekt: finn raden, legg FDC-id-en i `usdaWeightFoods.ts`, kjør `import-usda-weights`, og legg til en linje her.
 */

/** USDAs navn på en vare som er veid med skallet. */
const WITH_PEEL = /\b(?:flesh and skin|with (?:peel|skin))\b/i;

/** Amerikansk «cup» i ml. */
const ML_PER_US_CUP = 236.588;

type UsdaRef = { fdcId: string; measure: string };

interface VariantRef {
  name: string;
  words: string[];
  /** Raden hos USDA med vekten av små, vanlige og store stykker. */
  pieces?: { fdcId: string; liten: string; middels: string; stor: string };
  /** Eksakt radnavn i FAO/INFOODS. */
  faoDensity?: string;
}

interface ReserveRef {
  liten?: UsdaRef;
  /** Vekten av én cup. */
  cup?: UsdaRef;
  variants?: VariantRef[];
}

const RESERVE: Readonly<Record<string, ReserveRef>> = {
  løk: { liten: { fdcId: "170000", measure: "small" } },
  // USDA har én rad for løk uansett farge, og rødløken bruker alt løkens vekt.
  rødløk: { liten: { fdcId: "170000", measure: "small" } },
  gulrot: { liten: { fdcId: "170393", measure: 'small (5-1/2" long)' } },
  paprika: { liten: { fdcId: "170108", measure: "small" } },
  "paprika, grønn": { liten: { fdcId: "170427", measure: "small" } },
  squash: { liten: { fdcId: "169291", measure: "small" } },
  banan: { liten: { fdcId: "173944", measure: 'small (6" to 6-7/8" long)' } },
  hodekål: { liten: { fdcId: "169975", measure: 'head, small (about 4-1/2" dia)' } },
  sjampinjong: { liten: { fdcId: "169251", measure: "small" } },
  // USDA har bare en liten agurk uten skall. Med skall veier den litt mer, så tallet er heller lavt enn høyt.
  agurk: { liten: { fdcId: "169225", measure: 'small (6-3/8" long)' } },
  tomat: { cup: { fdcId: "170457", measure: "cup, chopped or sliced" } },
  potet: {
    variants: [
      {
        name: "bakepotet",
        words: ["bakepotet", "bakepoteter", "baking potato", "baking potatoes"],
        pieces: {
          fdcId: "170027",
          liten: 'Potato small (1-3/4" to 2-1/4" dia)',
          middels: 'Potato medium (2-1/4" to 3-1/4" dia)',
          stor: 'potato large (3" to 4-1/4" dia)',
        },
      },
    ],
  },
  pasta: {
    variants: [
      {
        name: "makaroni",
        words: ["makaroni", "albuemakaroni", "macaroni"],
        // Matvaretabellens mål gjelder pasta generelt (35 g per dl), ikke den korte formen.
        faoDensity: "Pasta, short macaroni style, raw",
      },
    ],
  },
};

const round4 = (value: number): number => Number(value.toFixed(4));
const refFor = (name: string): ReserveRef | undefined =>
  RESERVE[name.toLowerCase().normalize("NFC").trim()];

const cupDensity = (cup: UsdaRef) => {
  const { grams, foodName } = usdaMeasure(cup.fdcId, cup.measure);
  return { value: round4(grams / ML_PER_US_CUP), grams, foodName };
};

function variantPieces({ fdcId, liten, middels, stor }: NonNullable<VariantRef["pieces"]>) {
  const { grams: gramPerPiece, foodName } = usdaMeasure(fdcId, middels);
  const grams = (measure: string) => usdaMeasure(fdcId, measure).grams;
  return {
    gramPerPiece,
    gramPerPieceBySize: { liten: grams(liten), stor: grams(stor) },
    ...(WITH_PEEL.test(foodName) ? { eatenWithPeel: true as const } : {}),
  };
}

function variantWeight({ name, words, pieces, faoDensity }: VariantRef): VariantWeight {
  const densityGramPerMl =
    faoDensity === undefined ? undefined : findFaoDensityRow(faoDensity)?.densityGramPerMl;
  if (faoDensity !== undefined && densityGramPerMl === undefined) {
    throw new Error(`FAO/INFOODS har ingen entydig tetthet for «${faoDensity}».`);
  }
  return {
    name,
    words,
    ...(densityGramPerMl !== undefined ? { densityGramPerMl } : {}),
    ...(pieces ? variantPieces(pieces) : {}),
  };
}

const VARIANTS: ReadonlyMap<ReserveRef, VariantWeight[]> = new Map(
  Object.values(RESERVE).flatMap((ref) =>
    ref.variants ? [[ref, ref.variants.map(variantWeight)] as const] : [],
  ),
);

/** Vekten av en liten vare, når ingrediensen mangler den og tallet ikke motsier standardvekten. */
function smallPiece(
  ref: ReserveRef,
  { gramPerPiece, gramPerPieceBySize }: VariantWeightFacts,
): number | undefined {
  if (!ref.liten || gramPerPieceBySize?.liten !== undefined) return undefined;
  const { grams } = usdaMeasure(ref.liten.fdcId, ref.liten.measure);
  return gramPerPiece === undefined || grams < gramPerPiece ? grams : undefined;
}

/**
 * Ingrediensen med vektene reservekildene kan fylle inn. Uendret når ingen mangler, og trygg å kalle flere ganger. Felles
 * for nettsiden og pipelinen. Ren funksjon.
 */
export function withReserveWeights<T extends VariantWeightFacts>(name: string, facts: T): T {
  const ref = refFor(name);
  if (ref === undefined) return facts;
  const liten = smallPiece(ref, facts);
  const density =
    ref.cup && facts.densityGramPerMl === undefined ? cupDensity(ref.cup).value : undefined;
  const variantWeights = facts.variantWeights === undefined ? VARIANTS.get(ref) : undefined;
  if (liten === undefined && density === undefined && variantWeights === undefined) return facts;
  const gramPerPieceBySize: GramPerPieceBySize = { ...facts.gramPerPieceBySize, liten };
  return {
    ...facts,
    ...(liten !== undefined ? { gramPerPieceBySize } : {}),
    ...(density !== undefined ? { densityGramPerMl: density } : {}),
    ...(variantWeights !== undefined ? { variantWeights } : {}),
  };
}

const usdaSource = (ingredientId: string, fdcId: string, foodName: string) => ({
  id: `srcm-reserve-${fdcId}-${ingredientId}`,
  sourceRecordId: USDA_SOURCE_RECORD_ID,
  sourceType: "database",
  title: USDA_TITLE,
  url: `https://fdc.nal.usda.gov/food-details/${fdcId}/measures`,
  publisher: "U.S. Department of Agriculture, Agricultural Research Service",
  publishedAt: "2018-04-01",
  retrievedAt: usdaWeights._meta.retrievedAt,
  retrievalMethod: "file_import",
  reliabilityTier: "high",
  sourceVersion: "SR Legacy, april 2018",
  license: "Public domain (CC0 1.0). USDA FoodData Central oppgis som kilde.",
  notes: `FDC-id ${fdcId} («${foodName}»). Brukt fordi Matvaretabellen mangler vekten. Amerikansk vare.`,
});

/** Tettheten USDA gir ingrediensen, med bevis på samme form som fra de andre kildene. */
export function reserveDensityFor(
  name: string,
  ingredientId: string,
):
  | {
      densityGramPerMl: number;
      evidence: EvidenceItem;
      attributeProvenance: AttributeProvenance;
      matchedFoodName: string;
    }
  | undefined {
  const cup = refFor(name)?.cup;
  if (cup === undefined) return undefined;
  const { value, grams, foodName } = cupDensity(cup);
  const evidence = EvidenceItem.parse({
    id: `ev-reserve-density-${ingredientId}`,
    subjectType: "ingredient",
    subjectId: ingredientId,
    claim: `${name}: tetthet ${value} g/ml (${USDA_TITLE}, «${foodName}», 1 cup = ${grams} g)`,
    value,
    valueUnit: "g_per_ml",
    valueBasis: "absolute",
    source: usdaSource(ingredientId, cup.fdcId, foodName),
    confidence: USDA_TABLE.confidence,
    retrievedAt: usdaWeights._meta.retrievedAt,
    notes: `Regnet ut: ${grams} g ÷ ${ML_PER_US_CUP} ml.`,
  });
  return {
    densityGramPerMl: value,
    evidence,
    attributeProvenance: AttributeProvenance.parse({
      id: `ap-reserve-density-${ingredientId}`,
      subjectType: "ingredient",
      subjectId: ingredientId,
      attribute: "densityGramPerMl",
      value,
      valueUnit: "g/ml",
      evidenceIds: [evidence.id],
      confidence: USDA_TABLE.confidence,
      createdAt: usdaWeights._meta.retrievedAt,
      notes: evidence.notes,
    }),
    matchedFoodName: foodName,
  };
}

/** Ett tall fra reservekildene, med kilden, til «Volum og vekt» på ingredienssiden. */
export interface ReserveWeightNote {
  label: string;
  value: string;
  sourceId: string;
  sourceTitle: string;
}

/** Vektene for små stykker og varianter som ingrediensen har fra reservekildene. */
export function reserveWeightNotes(name: string, facts: VariantWeightFacts): ReserveWeightNote[] {
  const ref = refFor(name);
  if (ref === undefined) return [];
  const usda = { sourceId: USDA_SOURCE_RECORD_ID, sourceTitle: USDA_TITLE };
  const notes: ReserveWeightNote[] = [];
  const small = smallPiece(ref, { ...facts, gramPerPieceBySize: undefined });
  if (small !== undefined && facts.gramPerPieceBySize?.liten === small) {
    notes.push({ label: "1 liten", value: `${small} g (anslått)`, ...usda });
  }
  for (const [index, variant] of (ref.variants ?? []).entries()) {
    const {
      name: variantName,
      gramPerPiece,
      gramPerPieceBySize,
      densityGramPerMl,
    } = VARIANTS.get(ref)![index]!;
    if (gramPerPiece !== undefined) {
      notes.push(
        { label: `1 ${variantName}`, value: `${gramPerPiece} g (anslått)`, ...usda },
        {
          label: `1 stor ${variantName}`,
          value: `${gramPerPieceBySize?.stor} g (anslått)`,
          ...usda,
        },
      );
    }
    if (densityGramPerMl !== undefined) {
      const source = faoDensitySource("reserve", variant.faoDensity!);
      notes.push({
        label: `1 dl ${variantName}`,
        value: `${Math.round(densityGramPerMl * 100)} g`,
        sourceId: source.sourceRecordId!,
        sourceTitle: source.title,
      });
    }
  }
  return notes;
}
