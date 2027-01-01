import { z } from "zod";
import {
  MASS_ATTRIBUTES,
  massFieldsOf,
  massValueOf,
  NutritionMatch,
  proxyNutritionConfidence,
  standInEdibleFraction,
  type CookedForm,
  type EvidenceItem,
  type GramPerPieceBySize,
  type Ingredient,
  type MassAttribute,
  type ServingPortion,
  type VariantWeightFacts,
} from "@etisk-mat/domain";
import { MATVARETABELLEN_TABLE, type NutritionTable } from "./nutritionTable";
import { SnapshotRow } from "./rawSchema";
import { MATVARETABELLEN_SOURCE_RECORD_ID } from "./sourceInfo";
import { USDA_SOURCE_RECORD_ID, USDA_TABLE } from "./usda/usdaTable";
import {
  faoSourcedDensityFor,
  mapRowWithSelection,
  servingPortionOf,
  type RowImport,
} from "./mapFood";
import { withReservePieceWeight, withReserveWeights } from "./reserveWeights";
import { buildAcquiredRow, inferCategory, mergeSourceCodes, slugify } from "./acquireFood";
import { fetchFoodsCatalogue, fetchSourceCodes, type FetchCatalogueOptions } from "./api";
import { headlineNutrients } from "./foodNutrients";
import { rankFoodMatches, type FoodMatch } from "./matchFood";

/**
 * Nye Matvaretabellen-matvarer som versjonerte, uforanderlige DB-snapshots (ADR 0185, ADR 0177 pkt. 1).
 * Når en ingrediens mangler næring og ingen korpus-ingrediens egner seg for datalån, henter koden én
 * matvare live fra det godkjente API-et og lagrer rådataen (validert `SnapshotRow` + kildekodene) som
 * en ny rad i databasen. Næringsbevisene bygges av den SAMME mappingen som korpuset i repoet
 * (`mapRowWithSelection`), så tallene er deterministiske og sporbare. Agenten velger bare matvarekoden.
 *
 * Mangler Matvaretabellen matvaren, kan raden i stedet være fra USDA FoodData Central (#941). Den leses fra den
 * lagrede tabellen i repoet (`usda/`), lagres på samme måte og kontrolleres likt.
 */

/** Oppslagsnøkkelen agenten gir i fill_gap for næring: «mvt:<matvarekode>», f.eks. «mvt:01.329». */
export const NUTRITION_SNAPSHOT_LOOKUP_PREFIX = "mvt:";

const FoodId = z
  .string()
  .trim()
  .regex(/^[0-9A-Za-z][0-9A-Za-z.-]{0,30}$/, "Ugyldig matvarekode.");

/** Tabellene en næringsrad kan komme fra. Matvaretabellen er hovedkilden, USDA er reserven (#941). */
const NUTRITION_TABLES = [MATVARETABELLEN_TABLE, USDA_TABLE] as const;

const nutritionTableOf = (sourceRecordId: string | undefined): NutritionTable =>
  NUTRITION_TABLES.find((table) => table.sourceRecordId === sourceRecordId) ??
  MATVARETABELLEN_TABLE;

/**
 * Tabellen og matvarekoden en oppslagsnøkkel for næring peker på («mvt:01.329» eller «fdc:174527»), eller
 * `null` når den ikke har en av de formene. Bare for næring: vekt og spiselig andel hentes alltid med
 * {@link nutritionSnapshotFoodId}, fordi USDA bare er godkjent for næring.
 */
export function nutritionTableLookup(
  lookupKey: string,
): { table: NutritionTable; foodId: string } | null {
  const matvareId = nutritionSnapshotFoodId(lookupKey);
  if (matvareId !== null) return { table: MATVARETABELLEN_TABLE, foodId: matvareId };
  const usda = /^fdc:(\d{1,10})$/i.exec(lookupKey.trim());
  return usda?.[1] ? { table: USDA_TABLE, foodId: usda[1] } : null;
}

/** Matvarekoden i en oppslagsnøkkel «mvt:<kode>», eller `null` når nøkkelen ikke har den formen. */
export function nutritionSnapshotFoodId(lookupKey: string): string | null {
  const trimmed = lookupKey.trim();
  if (!trimmed.toLowerCase().startsWith(NUTRITION_SNAPSHOT_LOOKUP_PREFIX)) return null;
  const parsed = FoodId.safeParse(trimmed.slice(NUTRITION_SNAPSHOT_LOOKUP_PREFIX.length));
  return parsed.success ? parsed.data : null;
}

/**
 * Hva raden brukes til (ADR 0185, tillegg #723): næringen (og vekten som følger med), eller bare vekten per
 * volum, per stykk eller per skive, lånt fra en lignende matvare. Én gjeldende rad per ingrediens og bruk.
 */
export const SnapshotUse = z.enum(["nutrition", "volume_weight", "piece_weight", "slice_weight"]);
export type SnapshotUse = z.infer<typeof SnapshotUse>;

/** Næringsradene først: vekten fra ingrediensens egen rad går foran en lånt vekt. */
export const orderedBySnapshotUse = <T extends { usedFor?: SnapshotUse }>(
  snapshots: readonly T[],
): T[] =>
  [...snapshots].sort(
    (a, b) =>
      Number((a.usedFor ?? "nutrition") !== "nutrition") -
      Number((b.usedFor ?? "nutrition") !== "nutrition"),
  );

const nutritionSnapshotFields = z
  .object({
    ingredientId: z.string().trim().min(1).max(200),
    /** Navnet ingrediensen hadde da raden ble laget (for lesbare bevis). */
    ingredientName: z.string().trim().min(1).max(200),
    sourceRecordId: z.enum([MATVARETABELLEN_SOURCE_RECORD_ID, USDA_SOURCE_RECORD_ID]),
    foodId: FoodId,
    foodName: z.string().trim().min(1).max(500),
    /** Validert rådata fra API-et (næring + porsjoner), med hentetidspunkt og innholds-hash. */
    row: SnapshotRow,
    /** Beskrivelsen av hver kildekode raden bruker (provenans, ADR 0073). */
    sourceCodes: z.record(z.string(), z.string().min(1)),
    origin: z.literal("agent"),
    lookupKey: z.string().trim().min(1).max(100),
    /** Er matvaren ingrediensen selv, eller en stedfortreder med lavere sikkerhet (#683)? */
    nutritionMatch: NutritionMatch.default("same_food"),
    usedFor: SnapshotUse.default("nutrition"),
    rationale: z.string().trim().min(1).max(2000),
    createdBy: z.string().trim().min(1).max(200),
  })
  .strict();

function checkNutritionSnapshot(
  snapshot: z.infer<typeof nutritionSnapshotFields>,
  ctx: z.RefinementCtx,
): void {
  if (snapshot.row.raw.foodId !== snapshot.foodId) {
    ctx.addIssue({ code: "custom", message: "Matvarekoden stemmer ikke med rådataen." });
  }
  if (snapshot.usedFor !== "nutrition" && snapshot.nutritionMatch !== "proxy") {
    ctx.addIssue({ code: "custom", message: "En lånt vekt er alltid fra en stedfortreder." });
  }
  if (snapshot.sourceRecordId === USDA_SOURCE_RECORD_ID) {
    if (snapshot.usedFor !== "nutrition" || snapshot.row.portions !== undefined) {
      ctx.addIssue({ code: "custom", message: "USDA er bare godkjent for næring, ikke for vekt." });
    }
    if (nutritionTableLookup(snapshot.lookupKey)?.table !== USDA_TABLE) {
      ctx.addIssue({ code: "custom", message: "Oppslaget peker ikke på USDA-tabellen." });
    }
  }
  try {
    mergeSourceCodes(snapshot.sourceCodes, snapshot.row, new Map());
  } catch {
    ctx.addIssue({ code: "custom", message: "En kildekode i rådataen mangler beskrivelse." });
  }
}

/** En ny rad, slik den legges inn (camelCase; databasen setter id og tidspunkt). */
export const NewIngredientNutritionSnapshot =
  nutritionSnapshotFields.superRefine(checkNutritionSnapshot);
export type NewIngredientNutritionSnapshot = z.infer<typeof NewIngredientNutritionSnapshot>;

/** En lagret, gjeldende rad. */
export const IngredientNutritionSnapshot = nutritionSnapshotFields
  .extend({ id: z.string().min(1), createdAt: z.string().min(1) })
  .superRefine(checkNutritionSnapshot);
export type IngredientNutritionSnapshot = z.infer<typeof IngredientNutritionSnapshot>;

/** Kilden til en vekt fra en lagret rad, så vekten kan vises med kilde (#700). */
export interface SnapshotMassSource {
  attribute: MassAttribute;
  value: number;
  evidence: EvidenceItem;
  /** Vekten er lest av en stedfortreder, ikke av ingrediensen selv. */
  standIn: boolean;
  /** Navnet på stedfortrederen. */
  standInFoodName?: string;
}

/** Næringen en lagret rad gir ingrediensen: bevisene skåringen bruker, og tettheten når kilden har den. */
export interface NutritionSnapshotData {
  evidence: EvidenceItem[];
  densityGramPerMl?: number;
  /** Standardvekt per hele stykk fra matvarens porsjonsmål (ADR 0190 pkt. 5, #582). */
  gramPerPiece?: number;
  /** Vekten av små og store stykker, når matvaren har målene (#918). */
  gramPerPieceBySize?: GramPerPieceBySize;
  /** Standardvekt per telt delenhet («fedd») fra porsjonsmålene (ADR 0123). */
  gramPerCountedUnit?: Record<string, number>;
  /** Spiselig andel for matvaren (issue #645). */
  edibleFraction?: number;
  /** Omregningen fra kokt til tørr vare for matvaren næringen er fra (#932). */
  cookedForm?: CookedForm;
  /** Navnet på matvaren når den er en stedfortreder for ingrediensen (#683). */
  standInFoodName?: string;
  /** Tittelen på tabellen næringen er hentet fra når det ikke er Matvaretabellen (#941). */
  reserveTableTitle?: string;
  /** Matvarens eget mål «porsjon». Aldri fra en stedfortreder (#900). */
  servingPortion?: ServingPortion;
  /** Kilden til vektene i `MASS_ATTRIBUTES`, for de av dem raden gir. */
  massSources: SnapshotMassSource[];
}

/** Vektene raden selv har porsjonsmål for, med beviset de er sporet til. */
function rowMassSources(mapped: RowImport): SnapshotMassSource[] {
  return MASS_ATTRIBUTES.flatMap((attribute) => {
    const value = massValueOf(mapped.ingredient, attribute);
    const evidenceIds = mapped.attributeProvenance.find(
      (item) => item.attribute === attribute,
    )?.evidenceIds;
    const evidence = mapped.evidence.find((item) => evidenceIds?.includes(item.id));
    return value !== undefined && evidence ? [{ attribute, value, evidence, standIn: false }] : [];
  });
}

/**
 * Bygger næringsbevisene for ingrediensen fra en lagret rad, med samme mapping som korpuset. Id-ene får
 * radens id i seg, så de aldri kolliderer med korpusets bevis for samme matvare.
 *
 * Er matvaren en stedfortreder, får tallene samme lavere confidence som et lån fra en lignende
 * ingrediens. Stykkvektene hennes brukes ikke (en annen vare har andre stykker), og ingrediensens egen
 * FAO-tetthet går foran stedfortrederens når den finnes. Spiselig andel følger regelen for datalån
 * (`standInEdibleFraction`).
 *
 * En rad som bare låner bort vekten (`usedFor`), gir ingen næring og ingen spiselig andel, bare vekten den
 * er valgt for, merket som stedfortreder (#723, #922). Bare vektene i `MASS_ATTRIBUTES` kan lånes: de vises
 * med kilde, så leseren ser at de er lånt.
 */
export function nutritionSnapshotData(
  snapshot: Pick<
    IngredientNutritionSnapshot,
    "id" | "ingredientId" | "ingredientName" | "foodId" | "row" | "lookupKey" | "rationale"
  > &
    Partial<Pick<IngredientNutritionSnapshot, "nutritionMatch" | "usedFor" | "sourceRecordId">>,
): NutritionSnapshotData {
  const table = nutritionTableOf(snapshot.sourceRecordId);
  const reserve = table === MATVARETABELLEN_TABLE ? {} : { reserveTableTitle: table.title };
  const key = `db-${snapshot.id
    .replace(/[^0-9a-z]/gi, "")
    .slice(0, 12)
    .toLowerCase()}`;
  const mapped = mapRowWithSelection(
    snapshot.row,
    {
      foodId: snapshot.foodId,
      ingredientId: snapshot.ingredientId,
      slug: slugify(snapshot.ingredientName) || "ingrediens",
      canonicalName: snapshot.ingredientName,
      // Gruppene i `inferCategory` er Matvaretabellens. Kategorien brukes ikke videre herfra.
      category:
        table === MATVARETABELLEN_TABLE
          ? inferCategory({ foodGroupId: snapshot.row.raw.foodGroupId } as Parameters<
              typeof inferCategory
            >[0])
          : "annet",
      rationale: snapshot.rationale,
    },
    key,
    table,
  );
  const evidence = mapped.evidence.filter((item) => item.dimension === "health");
  const fao = faoSourcedDensityFor(snapshot.ingredientName, snapshot.ingredientId);
  const faoSource: SnapshotMassSource[] = fao
    ? [
        {
          attribute: "densityGramPerMl",
          value: fao.densityGramPerMl,
          evidence: fao.evidence,
          standIn: false,
        },
      ]
    : [];
  const rowSources = rowMassSources(mapped);
  const rowDensity = rowSources.filter((source) => source.attribute === "densityGramPerMl");
  const standInFoodName = snapshot.row.raw.foodName;
  const asStandIn = (source: SnapshotMassSource): SnapshotMassSource => ({
    ...source,
    standIn: true,
    standInFoodName,
    evidence: {
      ...source.evidence,
      claim: `Stedfortreder: «${standInFoodName}». ${source.evidence.claim}`,
      confidence: proxyNutritionConfidence(source.evidence.confidence),
    },
  });
  if (snapshot.usedFor === "piece_weight" || snapshot.usedFor === "slice_weight") {
    const lent =
      snapshot.usedFor === "piece_weight" ? "gramPerPiece" : ("gramPerCountedUnit.skive" as const);
    const sources = rowSources.filter((item) => item.attribute === lent);
    return {
      evidence: [],
      ...(sources[0] ? massFieldsOf(lent, sources[0].value) : {}),
      massSources: sources.map(asStandIn),
    };
  }
  // Ingrediensens egen tetthet går foran stedfortrederens.
  const standInDensity = faoSource.length > 0 ? faoSource : rowDensity.map(asStandIn);
  if (snapshot.usedFor === "volume_weight") {
    const densityGramPerMl = standInDensity[0]?.value;
    return {
      evidence: [],
      ...(densityGramPerMl !== undefined ? { densityGramPerMl } : {}),
      massSources: standInDensity,
    };
  }
  // Følger næringen, også fra en stedfortreder: andelen er regnet av de samme kaloriene.
  const cookedForm = mapped.ingredient.cookedForm && { cookedForm: mapped.ingredient.cookedForm };
  if (snapshot.nutritionMatch === "proxy") {
    // Stykkvekten gjelder en annen vare.
    const massSources = standInDensity;
    const densityGramPerMl = massSources[0]?.value;
    const edibleFraction = standInEdibleFraction(mapped.ingredient.edibleFraction);
    return {
      evidence: evidence.map((item) => ({
        ...item,
        confidence: proxyNutritionConfidence(item.confidence),
        notes:
          `Stedfortreder: «${standInFoodName}» brukt for «${snapshot.ingredientName}» – ` +
          `lavere confidence. ${item.notes ?? ""}`.trim(),
      })),
      ...(densityGramPerMl !== undefined ? { densityGramPerMl } : {}),
      ...(edibleFraction !== undefined ? { edibleFraction } : {}),
      ...cookedForm,
      ...reserve,
      standInFoodName,
      massSources,
    };
  }
  const servingPortion = servingPortionOf(snapshot.row);
  return {
    evidence,
    ...reserve,
    ...(servingPortion ? { servingPortion } : {}),
    ...(mapped.ingredient.densityGramPerMl !== undefined
      ? { densityGramPerMl: mapped.ingredient.densityGramPerMl }
      : {}),
    ...(mapped.ingredient.gramPerPiece !== undefined
      ? { gramPerPiece: mapped.ingredient.gramPerPiece }
      : {}),
    ...(mapped.ingredient.gramPerPieceBySize !== undefined
      ? { gramPerPieceBySize: mapped.ingredient.gramPerPieceBySize }
      : {}),
    ...(mapped.ingredient.gramPerCountedUnit !== undefined
      ? { gramPerCountedUnit: mapped.ingredient.gramPerCountedUnit }
      : {}),
    ...(mapped.ingredient.edibleFraction !== undefined
      ? { edibleFraction: mapped.ingredient.edibleFraction }
      : {}),
    ...cookedForm,
    massSources: [...rowSources, ...(rowDensity.length > 0 ? [] : faoSource)],
  };
}

/** Vektfaktaene fra en lagret Matvaretabellen-rad: standardvekt per stykk og telt delenhet, og kokt til tørr. */
export type SnapshotPieceWeights = Pick<
  NutritionSnapshotData,
  "gramPerPiece" | "gramPerPieceBySize" | "gramPerCountedUnit" | "cookedForm"
>;

/** Har raden noe {@link applySnapshotPieceWeights} kan fylle inn? */
export const hasSnapshotPieceWeights = (weights: SnapshotPieceWeights): boolean =>
  weights.gramPerPiece !== undefined ||
  weights.gramPerCountedUnit !== undefined ||
  weights.cookedForm !== undefined;

/**
 * Fyller inn standardvekt per stykk/delenhet og kokt form fra en lagret rad der ingrediensen selv mangler den
 * (ADR 0190 pkt. 5, #582). Overskriver aldri en verdi ingrediensen har. Ren funksjon, felles for
 * nettsiden og pipelinen, så begge løser «1 stk» likt.
 */
export function applySnapshotPieceWeights<T extends SnapshotPieceWeights>(
  ingredient: T,
  weights: SnapshotPieceWeights | undefined,
): T {
  if (weights === undefined) return ingredient;
  // Målene for små og store stykker hører til samme rad som standardvekten, så de følger den.
  const pieceSource = ingredient.gramPerPiece !== undefined ? ingredient : weights;
  const { gramPerPiece, gramPerPieceBySize } = pieceSource;
  const counted =
    weights.gramPerCountedUnit === undefined
      ? ingredient.gramPerCountedUnit
      : { ...weights.gramPerCountedUnit, ...(ingredient.gramPerCountedUnit ?? {}) };
  const cookedForm = ingredient.cookedForm ?? weights.cookedForm;
  if (
    gramPerPiece === ingredient.gramPerPiece &&
    counted === ingredient.gramPerCountedUnit &&
    cookedForm === ingredient.cookedForm
  ) {
    return ingredient;
  }
  return {
    ...ingredient,
    ...(gramPerPiece !== undefined ? { gramPerPiece } : {}),
    ...(gramPerPieceBySize !== undefined ? { gramPerPieceBySize } : {}),
    ...(counted !== undefined ? { gramPerCountedUnit: counted } : {}),
    ...(cookedForm !== undefined ? { cookedForm } : {}),
  };
}

/**
 * Ingrediensen med vektene fra den lagrede raden og reservekildene, i rekkefølgen kildene gjelder (ADR 20261231-d6v7): egne
 * tall, USDAs vekt per stykk av samme vare, den lagrede raden (som kan være et lån), og til slutt resten fra
 * reservekildene, der små og store stykker kontrolleres mot vekten som gjelder. Felles for nettsiden og pipelinen.
 */
export const withStoredAndReserveWeights = <
  T extends SnapshotPieceWeights & VariantWeightFacts & Pick<Ingredient, "canonicalName">,
>(
  ingredient: T,
  stored: SnapshotPieceWeights | undefined,
): T =>
  withReserveWeights(
    ingredient.canonicalName,
    applySnapshotPieceWeights(withReservePieceWeight(ingredient.canonicalName, ingredient), stored),
  );

export type NutritionAcquisition =
  | {
      ok: true;
      foodName: string;
      row: SnapshotRow;
      sourceCodes: Record<string, string>;
    }
  | { ok: false; code: "not_found" | "invalid" | "unavailable"; message: string };

/**
 * Henter én matvare live fra Matvaretabellen og bygger den validerte rådataen for en ny rad. Kaster
 * aldri: et nettverksproblem gir `unavailable`, en ukjent kode `not_found`, ufullstendige data `invalid`.
 */
export async function acquireNutritionSnapshot(
  foodId: string,
  options: FetchCatalogueOptions & { retrievedAt?: string } = {},
): Promise<NutritionAcquisition> {
  let foods;
  let descriptions;
  try {
    [foods, descriptions] = await Promise.all([
      fetchFoodsCatalogue(options),
      fetchSourceCodes({ ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}) }),
    ]);
  } catch {
    return {
      ok: false,
      code: "unavailable",
      message: "Matvaretabellen svarte ikke. Prøv igjen senere.",
    };
  }
  const food = foods.find((candidate) => candidate.foodId === foodId);
  if (!food) {
    return {
      ok: false,
      code: "not_found",
      message: `Matvarekoden ${foodId} finnes ikke i Matvaretabellen. Bruk nutrition_candidates.`,
    };
  }
  try {
    const row = buildAcquiredRow(food, options.retrievedAt ?? new Date().toISOString());
    const sourceCodes = mergeSourceCodes({}, row, descriptions);
    return { ok: true, foodName: food.foodName, row, sourceCodes };
  } catch (error) {
    return {
      ok: false,
      code: "invalid",
      message: `Matvaren mangler data vi trenger: ${error instanceof Error ? error.message : "ukjent feil"}`,
    };
  }
}

/** Matvarens mål med vekt, i klartekst («1 dl = 55 g»). */
export const portionTexts = (portions: SnapshotRow["portions"]): string[] =>
  (portions ?? []).map(
    ({ portionName, quantity, unit }) => `1 ${portionName} = ${quantity} ${unit}`,
  );

/** Et navnetreff med hovedtallene, så matvaren kan vurderes uten et eget oppslag. */
export type NutritionCandidate = FoodMatch & {
  nutrientsPer100g: Record<string, number | null>;
  /** Kildens mål med vekt («1 dl = 55 g»), så en matvare å låne vekt fra kan vurderes. */
  portions: string[];
};

/** Kandidater fra den live katalogen, rangert etter navnet (samme rangering som innhentingen). */
export async function nutritionCandidates(
  name: string,
  options: FetchCatalogueOptions & { limit?: number } = {},
): Promise<{ ok: true; candidates: NutritionCandidate[] } | { ok: false; message: string }> {
  try {
    const foods = await fetchFoodsCatalogue(options);
    const byId = new Map(foods.map((food) => [food.foodId, food]));
    return {
      ok: true,
      candidates: rankFoodMatches(foods, name, options.limit ?? 10).flatMap((match) => {
        const food = byId.get(match.foodId);
        if (!food) return [];
        return [
          {
            ...match,
            nutrientsPer100g: headlineNutrients(food),
            portions: portionTexts(food.portions),
          },
        ];
      }),
    };
  } catch {
    return { ok: false, message: "Matvaretabellen svarte ikke. Prøv igjen senere." };
  }
}
