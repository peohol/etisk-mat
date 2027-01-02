import {
  AttributeProvenance,
  EvidenceItem,
  type GramPerPieceBySize,
  type MassAttribute,
  type MassFields,
  massFieldsOf,
  massValueOf,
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
 * - Vekten av en liten vare brukes bare når den er lavere enn standardvekten, og en stor bare når den er høyere, så målene
 *   fra to land ikke motsier hverandre.
 * - En variant (bakepotet, makaroni) gjelder bare linjer der oppskriften nevner den. Veier USDA den med skall, gjelder også
 *   prisen vekten med skall.
 * - Begrensning: USDAs tetthet (`volume`) og vekt per stykk (`piece`) går foran tallet i en lagret næringsrad i databasen, også
 *   når raden gjelder varen selv. Sjekk at varen ikke har en slik rad før du legger dem til.
 *
 * Mangler en vekt: finn raden, legg FDC-id-en i `usdaWeightFoods.ts`, kjør `import-usda-weights`, og legg til en linje her.
 */

/** USDAs navn på en vare som er veid med skallet. */
const WITH_PEEL = /\b(?:flesh and skin|with (?:peel|skin))\b/i;

/** Amerikanske volummål i ml. */
const ML_PER_US_MEASURE = { cup: 236.588, tbsp: 14.787, tsp: 4.929, sixFlOz: 177.441 } as const;

type UsdaRef = { fdcId: string; measure: string };
type VolumeRef = UsdaRef & { per: keyof typeof ML_PER_US_MEASURE };

interface VariantRef {
  name: string;
  words: string[];
  /** Raden hos USDA med vekten av små, vanlige og store stykker. */
  pieces?: { fdcId: string; liten: string; middels: string; stor: string };
  /** Eksakt radnavn i FAO/INFOODS. */
  faoDensity?: string;
}

interface ReserveRef {
  /** Vekten av ett stykk uten oppgitt størrelse. Går foran et lån fra en annen vare. */
  piece?: UsdaRef;
  /** Vekten av én skive, for varer som selges ferdig skåret. Går også foran et lån. */
  slice?: UsdaRef;
  liten?: UsdaRef;
  stor?: UsdaRef;
  /** Vekten av ett volummål. Har raden flere, velg det oppskriftene bruker mest. */
  volume?: VolumeRef;
  variants?: VariantRef[];
}

/** Målene for små og store stykker i samme rad. */
const sizes = (fdcId: string, liten: string, stor: string) => ({
  liten: { fdcId, measure: liten },
  stor: { fdcId, measure: stor },
});

const RESERVE: Readonly<Record<string, ReserveRef>> = {
  // USDAs store løk (150 g) og gulrot (72 g) er lettere enn de norske uten størrelse, så regelen over avviser dem.
  løk: sizes("170000", "small", "large"),
  // USDA har én rad for løk uansett farge, og rødløken bruker alt løkens vekt.
  rødløk: sizes("170000", "small", "large"),
  gulrot: sizes("170393", 'small (5-1/2" long)', 'large (7-1/4" to 8-/1/2" long)'),
  paprika: sizes("170108", "small", 'large (2-1/4 per pound, approx 3-3/4" long, 3" dia.)'),
  "paprika, grønn": sizes("170427", "small", 'large (2-1/4 per lb, approx 3-3/4" long, 3" dia)'),
  squash: {
    ...sizes("169291", "small", "large"),
    volume: { fdcId: "169291", measure: "cup, chopped", per: "cup" },
  },
  banan: sizes("173944", 'small (6" to 6-7/8" long)', 'large (8" to 8-7/8" long)'),
  hodekål: sizes("169975", 'head, small (about 4-1/2" dia)', 'head, large (about 7" dia)'),
  sjampinjong: sizes("169251", "small", "large"),
  // Saften av én lime. Matvaretabellen har bare saften av én sitron (33 g).
  limesaft: { piece: { fdcId: "168156", measure: "lime yields" } },
  // Matvaretabellen har bare lys sirup, som er tynnere.
  melasse: { volume: { fdcId: "168820", measure: "cup", per: "cup" } },
  // Osten selges i skiver på 3/4 og 1 ounce. Vi bruker den minste. Matvaretabellen har bare skiver på 10 g,
  // av annen ost.
  smelteost: { slice: { fdcId: "171290", measure: "slice (3/4 oz)" } },
  // Matvaretabellen har bare vekten av en pose.
  kikertmel: { volume: { fdcId: "174288", measure: "cup", per: "cup" } },
  teriyakisaus: { volume: { fdcId: "171167", measure: "cup", per: "cup" } },
  worcestersaus: { volume: { fdcId: "171610", measure: "cup", per: "cup" } },
  fiskekraft: { volume: { fdcId: "172885", measure: "cup", per: "cup" } },
  kyllingkraft: { volume: { fdcId: "172884", measure: "cup", per: "cup" } },
  // Veid i boksen det selges i: 6 amerikanske fluid ounces.
  eplejuicekonsentrat: { volume: { fdcId: "173934", measure: "can (6 fl oz)", per: "sixFlOz" } },
  // Løkflak.
  "tørket løk": { volume: { fdcId: "170002", measure: "tbsp", per: "tbsp" } },
  // Malt. Hele korn veier noe annet.
  allehånde: { volume: { fdcId: "171315", measure: "tsp", per: "tsp" } },
  // Peppermynte (11 g per dl). Raden for grønnmynte (173475) er vraket: 39 g per dl avviker sterkt fra andre hakkede urter.
  mynte: { volume: { fdcId: "173474", measure: "tbsp", per: "tbsp" } },
  // USDA har bare en liten agurk uten skall. Med skall veier den litt mer, så tallet er heller lavt enn høyt.
  agurk: { liten: { fdcId: "169225", measure: 'small (6-3/8" long)' } },
  // USDAs «small» (91 g) er for lik den norske vekten (95 g) til å bruke.
  tomat: {
    stor: { fdcId: "170457", measure: 'large whole (3" dia)' },
    volume: { fdcId: "170457", measure: "cup, chopped or sliced", per: "cup" },
  },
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

/** Vektene en ingrediens kan ha fra før. */
type ReserveFacts = VariantWeightFacts & MassFields;

const round4 = (value: number): number => Number(value.toFixed(4));
const refFor = (name: string): ReserveRef | undefined =>
  RESERVE[name.toLowerCase().normalize("NFC").trim()];

const volumeDensity = ({ fdcId, measure, per }: VolumeRef) => {
  const { grams, foodName } = usdaMeasure(fdcId, measure);
  const ml = ML_PER_US_MEASURE[per];
  return { value: round4(grams / ml), grams, ml, foodName };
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

/** Vektene av små og store stykker ingrediensen mangler, når tallene ikke motsier standardvekten. */
function sizedPieces(
  ref: ReserveRef,
  { gramPerPiece, gramPerPieceBySize }: VariantWeightFacts,
): GramPerPieceBySize | undefined {
  const weigh = (size: keyof GramPerPieceBySize) => {
    const measure = ref[size];
    if (measure === undefined || gramPerPieceBySize?.[size] !== undefined) return {};
    const { grams } = usdaMeasure(measure.fdcId, measure.measure);
    const isPlausible =
      gramPerPiece === undefined ||
      (size === "liten" ? grams < gramPerPiece : grams > gramPerPiece);
    return isPlausible ? { [size]: grams } : {};
  };
  const found: GramPerPieceBySize = { ...weigh("liten"), ...weigh("stor") };
  return Object.keys(found).length > 0 ? found : undefined;
}

/** Vektene per stykk og per skive i raden, med feltet de hører til. */
const countedWeights = ({ piece, slice }: ReserveRef) =>
  (
    [
      ["gramPerPiece", piece],
      ["gramPerCountedUnit.skive", slice],
    ] as const
  ).flatMap(([attribute, ref]) =>
    ref ? [{ attribute, ref, ...usdaMeasure(ref.fdcId, ref.measure) }] : [],
  );

/**
 * Ingrediensen med vekten per stykk og per skive fra reservekildene, når den mangler en egen. Må stå foran et lån fra en
 * annen vare.
 */
export function withReservePieceWeight<T extends ReserveFacts>(name: string, facts: T): T {
  const ref = refFor(name);
  if (ref === undefined) return facts;
  return countedWeights(ref).reduce<T>((known, { attribute, grams }) => {
    if (massValueOf(known, attribute) !== undefined) return known;
    const added = massFieldsOf(attribute, grams);
    return {
      ...known,
      ...added,
      ...(added.gramPerCountedUnit
        ? { gramPerCountedUnit: { ...known.gramPerCountedUnit, ...added.gramPerCountedUnit } }
        : {}),
    };
  }, facts);
}

/**
 * Ingrediensen med vektene reservekildene kan fylle inn. Uendret når ingen mangler, og trygg å kalle flere ganger. Felles
 * for nettsiden og pipelinen. Ren funksjon.
 */
export function withReserveWeights<T extends ReserveFacts>(name: string, given: T): T {
  const ref = refFor(name);
  if (ref === undefined) return given;
  const facts = withReservePieceWeight(name, given);
  const bySize = sizedPieces(ref, facts);
  const density =
    ref.volume && facts.densityGramPerMl === undefined
      ? volumeDensity(ref.volume).value
      : undefined;
  const variantWeights = facts.variantWeights === undefined ? VARIANTS.get(ref) : undefined;
  if (bySize === undefined && density === undefined && variantWeights === undefined) return facts;
  return {
    ...facts,
    ...(bySize !== undefined
      ? { gramPerPieceBySize: { ...facts.gramPerPieceBySize, ...bySize } }
      : {}),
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

/** Ett masse-faktatall USDA gir ingrediensen, med bevis på samme form som fra de andre kildene. */
export interface ReserveMassFact {
  attribute: MassAttribute;
  value: number;
  evidence: EvidenceItem;
  attributeProvenance: AttributeProvenance;
  matchedFoodName: string;
}

/** Tettheten og vekten per stykk eller skive USDA har for ingrediensen. Tom når ingen av dem er koblet. */
export function reserveMassFactsFor(name: string, ingredientId: string): ReserveMassFact[] {
  const ref = refFor(name);
  if (ref === undefined) return [];
  const fact = (
    { fdcId }: UsdaRef,
    foodName: string,
    given: Pick<ReserveMassFact, "attribute" | "value"> & {
      key: string;
      claim: string;
      unit: { value: EvidenceItem["valueUnit"]; attribute: string };
      notes: string;
    },
  ): ReserveMassFact => {
    const { attribute, value, key, claim, unit, notes } = given;
    const evidence = EvidenceItem.parse({
      id: `ev-reserve-${key}-${ingredientId}`,
      subjectType: "ingredient",
      subjectId: ingredientId,
      claim: `${name}: ${claim}`,
      ...(unit.value !== undefined ? { value, valueUnit: unit.value, valueBasis: "absolute" } : {}),
      source: usdaSource(ingredientId, fdcId, foodName),
      confidence: USDA_TABLE.confidence,
      retrievedAt: usdaWeights._meta.retrievedAt,
      notes,
    });
    return {
      attribute,
      value,
      evidence,
      attributeProvenance: AttributeProvenance.parse({
        id: `ap-reserve-${key}-${ingredientId}`,
        subjectType: "ingredient",
        subjectId: ingredientId,
        attribute,
        value,
        valueUnit: unit.attribute,
        evidenceIds: [evidence.id],
        confidence: USDA_TABLE.confidence,
        createdAt: usdaWeights._meta.retrievedAt,
        notes,
      }),
      matchedFoodName: foodName,
    };
  };
  const facts: ReserveMassFact[] = [];
  if (ref.volume) {
    const { value, grams, ml, foodName } = volumeDensity(ref.volume);
    facts.push(
      fact(ref.volume, foodName, {
        attribute: "densityGramPerMl",
        value,
        key: "density",
        claim: `tetthet ${value} g/ml (${USDA_TITLE}, «${foodName}», 1 ${ref.volume.per} = ${grams} g)`,
        unit: { value: "g_per_ml", attribute: "g/ml" },
        notes: `Regnet ut: ${grams} g ÷ ${ml} ml.`,
      }),
    );
  }
  for (const { attribute, ref: measured, grams, foodName } of countedWeights(ref)) {
    const isPiece = attribute === "gramPerPiece";
    facts.push(
      fact(measured, foodName, {
        attribute,
        value: grams,
        key: isPiece ? "grampiece" : "gramskive",
        claim: `${grams} g per ${isPiece ? "stykk" : "skive"} (${USDA_TITLE}, «${foodName}», «${measured.measure}»)`,
        unit: { value: undefined, attribute: isPiece ? "g/stk" : "g/skive" },
        notes: "Masse-faktatall for enhetsomregning (ikke et næringstall).",
      }),
    );
  }
  return facts;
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
  const bySize = sizedPieces(ref, { ...facts, gramPerPieceBySize: undefined });
  for (const size of ["liten", "stor"] as const) {
    const grams = bySize?.[size];
    if (grams !== undefined && facts.gramPerPieceBySize?.[size] === grams) {
      notes.push({ label: `1 ${size}`, value: `${grams} g (anslått)`, ...usda });
    }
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
