// Databasen som sannhet også i pipelinen (ADR 0177): agentfyllinger og redaktørvalg ligger i Supabase,
// men fil-pipelinen leste bare committede filer. Da fikk f.eks. caprese ingen dyrevelferd i skårfila og
// fullstendighetsporten, selv om nettsiden viste den. Denne modulen leser DB-dataene ÉN gang per kjøring
// og legger dem over fil-storene med samme regler som nettsiden:
//  - kildedyr og datalån: DB foran kode-seedet (portene `welfareSources`/`dataBorrows` i steps.ts),
//  - klimabevis fra «fyll hull»: DB erstatter filbevis for samme ingrediens og dimensjon (også bevis
//    lagret på databasens UUID for ingrediensen),
//  - versjonerte Matvaretabellen-rader (ADR 0185): ingrediensens egne næringstall og tetthet når
//    korpuset/filene ikke har dem og et datalån ikke allerede dekker dem (lånet er et bevisst valg),
//  - pris: databasens prisrad foran det committede Kassalapp-utvalget (ADR 0179),
//  - navn og kategori: redaktørens overlegg foran det importerte (#608), så skåringen her og på
//    nettsiden bruker samme kategori, og slettede ingredienser (ADR 0167) foreslås ikke for nye linjer.
//  - datahull godkjent som «ikke aktuelt» (ADR 0178) holder ikke en oppskrift tilbake og meldes ikke
//    som mangel.
// Alle rader leses på den ene ingrediens-id-en (fil-id-en), også eldre rader lagret på databasens UUID.
// Uten databasen (lokalt/CI) eller ved lesefeil gjelder filene alene, som før.
import {
  gapDimensionKey,
  applyIngredientDisplayOverride,
  canonicalizeDataBorrows,
  canonicalizeIngredientRows,
  canonicalizeRows,
  createIngredientIdentity,
  deletedIngredientKeys,
  dropBorrowsFromDeletedLenders,
  groupEvidenceByIngredient,
  indexIngredientDisplayOverrides,
  preferDbEvidence,
  relevantDbAdminEvidence,
  unionIngredientDataBorrows,
  type EvidenceItem,
  type IngredientAdminState,
  type IngredientCategory,
  type IngredientDataBorrow,
  type IngredientDisplayOverride,
  type IngredientPriceSnapshot,
  type IngredientWelfareSource,
} from "@etisk-mat/domain";
import {
  INGREDIENT_DATA_BORROWS,
  applySnapshotPieceWeights,
  hasSnapshotPieceWeights,
  nutritionSnapshotData,
  orderedBySnapshotUse,
  withReserveWeights,
  SnapshotUse,
  type SnapshotPieceWeights,
  type IngredientNutritionSnapshot,
} from "@etisk-mat/matvaretabellen";
import {
  createFixtureIdToUuidMapper,
  createSupabaseServerClient,
  listApprovedNotApplicableGaps,
  type IngredientGapRef,
  SupabaseIngredientAdminEvidenceRepository,
  SupabaseIngredientAdminStateRepository,
  SupabaseIngredientDataBorrowRepository,
  SupabaseIngredientDisplayOverrideRepository,
  SupabaseIngredientNutritionSnapshotRepository,
  SupabaseIngredientPriceSnapshotRepository,
  SupabaseIngredientWelfareSourceRepository,
} from "@etisk-mat/repository";
import { expandPriceSnapshots } from "@etisk-mat/public-data";
import type { PipelineStores } from "./steps";

const toDatabaseId = createFixtureIdToUuidMapper();

/** Rådataene fra databasen som pipelinen bruker. Alle lister kan være tomme. */
export interface PipelineDbData {
  welfareSources: IngredientWelfareSource[];
  dataBorrows: IngredientDataBorrow[];
  adminEvidence: EvidenceItem[];
  nutritionSnapshots: IngredientNutritionSnapshot[];
  /** Gjeldende versjonerte prisrader (ADR 0179). */
  priceSnapshots: IngredientPriceSnapshot[];
  /** Redaktørens visningsnavn og kategori (ADR 0152/#608). */
  displayOverrides: IngredientDisplayOverride[];
  /** Ingredienser redaktøren har slettet fra katalogen (ADR 0167). */
  deletedIngredients: IngredientAdminState[];
  /** Datahull merket «ikke aktuelt» og godkjent av kontrollen (ADR 0178). */
  notApplicableGaps: IngredientGapRef[];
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
  displayOverrideByIngredientId: ReadonlyMap<string, IngredientDisplayOverride>;
  deletedIngredientIds: ReadonlySet<string>;
  /** Avklarte datahull («ikke aktuelt», ADR 0178) som `gapDimensionKey`. */
  closedGaps: ReadonlySet<string>;
}

/** Rådataene med alle rader på den ene ingrediens-id-en (#608). */
function onCanonicalIds(data: PipelineDbData, fileIds: Iterable<string>): PipelineDbData {
  const identity = createIngredientIdentity({ fileIds, toDatabaseId });
  return {
    welfareSources: canonicalizeIngredientRows(data.welfareSources, identity),
    dataBorrows: canonicalizeDataBorrows(data.dataBorrows, identity),
    adminEvidence: canonicalizeRows(data.adminEvidence, identity, {
      idOf: (item) => item.subjectId ?? "",
      withId: (item, subjectId) => ({ ...item, subjectId }),
      discriminator: (item) => item.dimension ?? "",
    }),
    nutritionSnapshots: canonicalizeIngredientRows(
      data.nutritionSnapshots,
      identity,
      (row) => row.usedFor,
    ),
    priceSnapshots: canonicalizeIngredientRows(data.priceSnapshots, identity),
    displayOverrides: canonicalizeIngredientRows(data.displayOverrides, identity),
    deletedIngredients: data.deletedIngredients.map((state) => ({
      ...state,
      ingredientKey: identity.canonicalId(state.ingredientKey),
    })),
    notApplicableGaps: data.notApplicableGaps.map((gap) => ({
      ...gap,
      ingredientId: identity.canonicalId(gap.ingredientId),
    })),
  };
}

/**
 * Tolker rådataene etter samme regler som nettsiden. `fileIds` er de kjente ingrediens-id-ene (korpus og
 * utkast), så eldre rader på databasens UUID havner på riktig ingrediens. `categoryById` velger prisindeks for
 * gamle priser når ingrediensen ikke har egen SSB-gruppe. Ren funksjon.
 */
export function buildPipelineDbOverlay(
  raw: PipelineDbData,
  fileIds: Iterable<string>,
  categoryById: ReadonlyMap<string, IngredientCategory> = new Map(),
): PipelineDbOverlay {
  const data = onCanonicalIds(raw, fileIds);
  const deletedIngredientIds = deletedIngredientKeys(data.deletedIngredients);
  // Lån fra en slettet ingrediens gjelder ikke (ADR 0174), så låntakerens egen rad kan brukes.
  const activeBorrows = dropBorrowsFromDeletedLenders(
    unionIngredientDataBorrows(INGREDIENT_DATA_BORROWS, data.dataBorrows),
    deletedIngredientIds,
  );
  const nutritionBorrowers = new Set(
    activeBorrows.filter((b) => b.nutritionFromId !== undefined).map((b) => b.ingredientId),
  );
  const densityBorrowers = new Set(
    activeBorrows.filter((b) => b.densityFromId !== undefined).map((b) => b.ingredientId),
  );
  const snapshotNutrition = new Map<string, EvidenceItem[]>();
  const snapshotDensity = new Map<string, number>();
  const snapshotPieceWeights = new Map<string, SnapshotPieceWeights>();
  // Næringsraden først, så en lånt vekt (#723) fyller bare det den ikke har, som på nettsiden.
  for (const snapshot of orderedBySnapshotUse(data.nutritionSnapshots)) {
    let mapped: ReturnType<typeof nutritionSnapshotData>;
    try {
      mapped = nutritionSnapshotData(snapshot);
    } catch {
      continue; // Ugyldig rådata teller ikke som næring (som på nettsiden).
    }
    if (mapped.evidence.length > 0 && !nutritionBorrowers.has(snapshot.ingredientId)) {
      snapshotNutrition.set(snapshot.ingredientId, mapped.evidence);
    }
    if (
      mapped.densityGramPerMl !== undefined &&
      !densityBorrowers.has(snapshot.ingredientId) &&
      !snapshotDensity.has(snapshot.ingredientId)
    ) {
      snapshotDensity.set(snapshot.ingredientId, mapped.densityGramPerMl);
    }
    if (hasSnapshotPieceWeights(mapped)) {
      snapshotPieceWeights.set(
        snapshot.ingredientId,
        applySnapshotPieceWeights(snapshotPieceWeights.get(snapshot.ingredientId) ?? {}, mapped),
      );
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
    priceEvidenceByIngredientId: expandPriceSnapshots(data.priceSnapshots, {
      categoryOf: (id) => categoryById.get(id),
    }).evidenceByIngredientId,
    displayOverrideByIngredientId: indexIngredientDisplayOverrides(data.displayOverrides),
    deletedIngredientIds,
    closedGaps: new Set(
      data.notApplicableGaps.map((gap) => gapDimensionKey(gap.ingredientId, gap.dimension)),
    ),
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
    closedGaps: overlay.closedGaps,
    ingredients: {
      ...stores.ingredients,
      listCanonical: async () =>
        (await stores.ingredients.listCanonical()).filter(
          (candidate) => !overlay.deletedIngredientIds.has(candidate.id),
        ),
      getById: async (ingredientId) => {
        const found = await stores.ingredients.getById(ingredientId);
        if (found === undefined) return found;
        const ingredient = withReserveWeights(
          found.canonicalName,
          applySnapshotPieceWeights(
            applyIngredientDisplayOverride(
              found,
              overlay.displayOverrideByIngredientId.get(ingredientId),
            ),
            overlay.snapshotPieceWeightsByIngredientId.get(ingredientId),
          ),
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
          overlay.adminEvidenceByIngredientId.get(ingredientId) ?? [],
        ),
    },
    welfareSources: { list: async () => overlay.welfareSources },
    dataBorrows: {
      list: async () => overlay.dataBorrows,
      deletedLenderIds: overlay.deletedIngredientIds,
    },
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
  ingredients: Pick<PipelineStores["ingredients"], "listCanonical" | "getById">,
  warn: (message: string) => void = (message) => console.warn(message),
): Promise<PipelineDbOverlay | undefined> {
  if (!hasSupabaseEnv()) return undefined;
  try {
    const client = createSupabaseServerClient();
    const [
      welfareSources,
      dataBorrows,
      adminEvidence,
      nutritionSnapshots,
      priceSnapshots,
      displayOverrides,
      deletedIngredients,
      notApplicableGaps,
      known,
    ] = await Promise.all([
      SupabaseIngredientWelfareSourceRepository.fromSupabaseClient(client).list(),
      SupabaseIngredientDataBorrowRepository.fromSupabaseClient(client).list(),
      SupabaseIngredientAdminEvidenceRepository.fromSupabaseClient(client).list(),
      SupabaseIngredientNutritionSnapshotRepository.fromSupabaseClient(client).listCurrent(
        SnapshotUse.options,
      ),
      SupabaseIngredientPriceSnapshotRepository.fromSupabaseClient(client).listCurrent(),
      SupabaseIngredientDisplayOverrideRepository.fromSupabaseClient(client).list(),
      SupabaseIngredientAdminStateRepository.fromSupabaseClient(client).list(),
      listApprovedNotApplicableGaps(client),
      ingredients.listCanonical(),
    ]);
    const pricedIds = new Set(priceSnapshots.map((row) => row.ingredientId));
    const priced = await Promise.all(
      known
        .filter(({ id }) => pricedIds.has(id) || pricedIds.has(toDatabaseId(id)))
        .map(({ id }) => ingredients.getById(id)),
    );
    return buildPipelineDbOverlay(
      {
        welfareSources,
        dataBorrows,
        adminEvidence,
        nutritionSnapshots,
        priceSnapshots,
        displayOverrides,
        deletedIngredients,
        notApplicableGaps,
      },
      known.map((candidate) => candidate.id),
      new Map(priced.flatMap((found) => (found ? [[found.id, found.category] as const] : []))),
    );
  } catch (error) {
    warn(
      `Advarsel: kunne ikke lese fyllinger fra databasen (${error instanceof Error ? error.message : String(error)}). Bruker bare filene.`,
    );
    return undefined;
  }
}
