// Databasen som sannhet også i pipelinen (ADR 0177): agentfyllinger og redaktørvalg ligger i Supabase,
// men fil-pipelinen leste bare committede filer. Da fikk f.eks. caprese ingen dyrevelferd i skårfila og
// fullstendighetsporten, selv om nettsiden viste den. Denne modulen leser DB-dataene ÉN gang per kjøring
// og legger dem over fil-storene med samme regler som nettsiden:
//  - kildedyr og datalån: DB foran kode-seedet (portene `welfareSources`/`dataBorrows` i steps.ts),
//  - klimabevis fra «fyll hull»: DB erstatter filbevis for samme ingrediens og dimensjon (også bevis
//    lagret på databasens UUID for ingrediensen),
//  - versjonerte Matvaretabellen-rader (ADR 0185): ingrediensens egne næringstall og tetthet når
//    korpuset/filene ikke har dem og et datalån ikke allerede dekker dem (lånet er et bevisst valg),
//  - pris: databasens prisrad foran det committede Kassalapp-utvalget (ADR 0179).
// Uten databasen (lokalt/CI) eller ved lesefeil gjelder filene alene, som før.
import {
  dbEvidenceForIngredient,
  groupEvidenceByIngredient,
  preferDbEvidence,
  relevantDbAdminEvidence,
  unionIngredientDataBorrows,
  type EvidenceItem,
  type IngredientDataBorrow,
  type IngredientPriceSnapshot,
  type IngredientWelfareSource,
} from "@etisk-mat/domain";
import {
  INGREDIENT_DATA_BORROWS,
  applySnapshotPieceWeights,
  nutritionSnapshotData,
  type SnapshotPieceWeights,
  type IngredientNutritionSnapshot,
} from "@etisk-mat/matvaretabellen";
import {
  createFixtureIdToUuidMapper,
  createSupabaseServerClient,
  SupabaseIngredientAdminEvidenceRepository,
  SupabaseIngredientDataBorrowRepository,
  SupabaseIngredientNutritionSnapshotRepository,
  SupabaseIngredientPriceSnapshotRepository,
  SupabaseIngredientWelfareSourceRepository,
} from "@etisk-mat/repository";
import { expandPriceSnapshots } from "@etisk-mat/public-data";
import type { PipelineStores } from "./steps";

/** Id-broen fil-id → database-id (samme uuidv5 som importen), for bevis lagret på databasens id. */
const toDbId = createFixtureIdToUuidMapper();

/** Rådataene fra databasen som pipelinen bruker. Alle lister kan være tomme. */
export interface PipelineDbData {
  welfareSources: IngredientWelfareSource[];
  dataBorrows: IngredientDataBorrow[];
  adminEvidence: EvidenceItem[];
  nutritionSnapshots: IngredientNutritionSnapshot[];
  /** Gjeldende versjonerte prisrader (ADR 0179). */
  priceSnapshots: IngredientPriceSnapshot[];
}

/** Ferdig tolket overlegg, bygd én gang per kjøring. */
export interface PipelineDbOverlay {
  welfareSources: IngredientWelfareSource[];
  dataBorrows: IngredientDataBorrow[];
  /** Klimabevis fra databasen per ingrediens (erstatter filbevis for samme dimensjon). */
  adminEvidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]>;
  /** Egne næringsbevis fra en versjonert rad, bare for ingredienser uten aktivt næringslån. */
  snapshotNutritionByIngredientId: ReadonlyMap<string, EvidenceItem[]>;
  /** Egen tetthet fra en versjonert rad, bare for ingredienser uten aktivt tetthetslån. */
  snapshotDensityByIngredientId: ReadonlyMap<string, number>;
  /** Standardvekt per stykk/delenhet fra en versjonert rad (ADR 0190 pkt. 5), som på nettsiden. */
  snapshotPieceWeightsByIngredientId: ReadonlyMap<string, SnapshotPieceWeights>;
  /** Prisbevis per ingrediens: databasens prisrad foran det committede Kassalapp-utvalget (som nettsiden). */
  priceEvidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]>;
}

/** Tolker rådataene etter samme regler som nettsiden. Ren funksjon. */
export function buildPipelineDbOverlay(data: PipelineDbData): PipelineDbOverlay {
  const activeBorrows = unionIngredientDataBorrows(INGREDIENT_DATA_BORROWS, data.dataBorrows);
  const nutritionBorrowers = new Set(
    activeBorrows.filter((b) => b.nutritionFromId !== undefined).map((b) => b.ingredientId),
  );
  const densityBorrowers = new Set(
    activeBorrows.filter((b) => b.densityFromId !== undefined).map((b) => b.ingredientId),
  );
  const snapshotNutrition = new Map<string, EvidenceItem[]>();
  const snapshotDensity = new Map<string, number>();
  const snapshotPieceWeights = new Map<string, SnapshotPieceWeights>();
  for (const snapshot of data.nutritionSnapshots) {
    let mapped: ReturnType<typeof nutritionSnapshotData>;
    try {
      mapped = nutritionSnapshotData(snapshot);
    } catch {
      continue; // Ugyldig rådata teller ikke som næring (som på nettsiden).
    }
    if (mapped.evidence.length > 0 && !nutritionBorrowers.has(snapshot.ingredientId)) {
      snapshotNutrition.set(snapshot.ingredientId, mapped.evidence);
    }
    if (mapped.densityGramPerMl !== undefined && !densityBorrowers.has(snapshot.ingredientId)) {
      snapshotDensity.set(snapshot.ingredientId, mapped.densityGramPerMl);
    }
    if (mapped.gramPerPiece !== undefined || mapped.gramPerCountedUnit !== undefined) {
      snapshotPieceWeights.set(snapshot.ingredientId, {
        ...(mapped.gramPerPiece !== undefined ? { gramPerPiece: mapped.gramPerPiece } : {}),
        ...(mapped.gramPerCountedUnit !== undefined
          ? { gramPerCountedUnit: mapped.gramPerCountedUnit }
          : {}),
      });
    }
  }
  return {
    welfareSources: data.welfareSources,
    dataBorrows: data.dataBorrows,
    adminEvidenceByIngredientId: groupEvidenceByIngredient(
      relevantDbAdminEvidence(data.adminEvidence),
    ),
    snapshotNutritionByIngredientId: snapshotNutrition,
    snapshotDensityByIngredientId: snapshotDensity,
    snapshotPieceWeightsByIngredientId: snapshotPieceWeights,
    priceEvidenceByIngredientId: expandPriceSnapshots(data.priceSnapshots).evidenceByIngredientId,
  };
}

/**
 * Legger overlegget over fil-storene. Uten overlegg returneres storene uendret. Kildedyr og datalån
 * går via de eksisterende portene, så skåringen, fullstendighetsporten og hull-deteksjonen ser det
 * samme.
 */
export function withDbOverlay(
  stores: PipelineStores,
  overlay: PipelineDbOverlay | undefined,
): PipelineStores {
  if (overlay === undefined) return stores;
  const fileEvidence = stores.evidence;
  return {
    ...stores,
    ingredients: {
      ...stores.ingredients,
      getById: async (ingredientId) => {
        const found = await stores.ingredients.getById(ingredientId);
        if (found === undefined) return found;
        const ingredient = applySnapshotPieceWeights(
          found,
          overlay.snapshotPieceWeightsByIngredientId.get(ingredientId),
        );
        const density = overlay.snapshotDensityByIngredientId.get(ingredientId);
        if (ingredient.densityGramPerMl !== undefined) return ingredient;
        return density === undefined ? ingredient : { ...ingredient, densityGramPerMl: density };
      },
    },
    evidence: {
      ...fileEvidence,
      nutritionFor: async (ingredientId) => {
        const fromFiles = await fileEvidence.nutritionFor(ingredientId);
        if (fromFiles.length > 0) return fromFiles;
        return [...(overlay.snapshotNutritionByIngredientId.get(ingredientId) ?? [])];
      },
      // Pris (ADR 0179): samme grunnlag som nettsiden. Med en priskilde aktiv melder vurderingen også
      // linjer uten pris (missing_price, ADR 0111), som for miljø.
      priceFor: async (ingredientId) => {
        const price = overlay.priceEvidenceByIngredientId.get(ingredientId);
        if (price && price.length > 0) return [...price];
        return fileEvidence.priceFor ? fileEvidence.priceFor(ingredientId) : [];
      },
      environmentFor: async (ingredientId) =>
        preferDbEvidence(
          await fileEvidence.environmentFor(ingredientId),
          dbEvidenceForIngredient(overlay.adminEvidenceByIngredientId, ingredientId, toDbId),
        ),
    },
    welfareSources: { list: async () => overlay.welfareSources },
    dataBorrows: { list: async () => overlay.dataBorrows },
  };
}

/** Om miljøet har det som trengs for å lese databasen (Routinen har det, lokal/CI vanligvis ikke). */
export function hasSupabaseEnv(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(
    (env.SUPABASE_URL ?? env.NEXT_PUBLIC_SUPABASE_URL) && env.SUPABASE_SERVICE_ROLE_KEY,
  );
}

/**
 * Leser DB-dataene for én kjøring. `undefined` når databasen ikke er satt opp eller ikke kan leses;
 * da gjelder filene alene, og `warn` får en kort forklaring. Alt-eller-ingenting, så skåren aldri
 * bygger på en halv lesing.
 */
export async function loadPipelineDbOverlay(
  warn: (message: string) => void = (message) => console.warn(message),
): Promise<PipelineDbOverlay | undefined> {
  if (!hasSupabaseEnv()) return undefined;
  try {
    const client = createSupabaseServerClient();
    const [welfareSources, dataBorrows, adminEvidence, nutritionSnapshots, priceSnapshots] =
      await Promise.all([
        SupabaseIngredientWelfareSourceRepository.fromSupabaseClient(client).list(),
        SupabaseIngredientDataBorrowRepository.fromSupabaseClient(client).list(),
        SupabaseIngredientAdminEvidenceRepository.fromSupabaseClient(client).list(),
        SupabaseIngredientNutritionSnapshotRepository.fromSupabaseClient(client).listCurrent(),
        SupabaseIngredientPriceSnapshotRepository.fromSupabaseClient(client).listCurrent(),
      ]);
    return buildPipelineDbOverlay({
      welfareSources,
      dataBorrows,
      adminEvidence,
      nutritionSnapshots,
      priceSnapshots,
    });
  } catch (error) {
    warn(
      `Advarsel: kunne ikke lese fyllinger fra databasen (${error instanceof Error ? error.message : String(error)}). Bruker bare filene.`,
    );
    return undefined;
  }
}
