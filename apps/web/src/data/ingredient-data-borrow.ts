// Deklarativt datalån mellom ingredienser (ADR 0130/0131) for web-laget. Utvider en liste datalån mot
// Matvaretabellen-korpuset til konkrete lånte næringsbevis + tetthet, og tilbyr hjelpere som oppskrifts-
// og ingredienssidene deler. Kun næring + tetthet (IKKE miljø/dyrevelferd). Samme rene kjerne
// (`expandIngredientDataBorrows`) brukes i worker.
//
// To kilder til lånene (ADR 0131): det kuraterte KODE-registeret (`INGREDIENT_DATA_BORROWS`) er seed/
// fallback, og admin kan legge inn/endre lån i DATABASEN. «DB vinner, seed som fallback» løses ved å
// union-e listene (`unionBorrows`) FØR utvidelse. Selve DB-hentingen (async, service-role) bor i det
// server-only laget `@/lib/supabase/ingredient-data-borrow`; denne modulen er ren (ingen henting), så
// den trygt kan deles av både statiske (seed) og per-forespørsel (DB∪seed) stier.

import type {
  EvidenceItem,
  Ingredient,
  IngredientDataBorrow,
  MassAttribute,
  MassFields,
  NutritionMatch,
  ServingPortion,
} from "@etisk-mat/domain";
import {
  dropBorrowsFromDeletedLenders,
  expandIngredientDataBorrows,
  massValueOf,
  unionIngredientDataBorrows,
} from "@etisk-mat/domain";
import {
  applySnapshotPieceWeights,
  hasSnapshotPieceWeights,
  corpusServingPortions,
  matvaretabellenImport,
  INGREDIENT_DATA_BORROWS,
  type NutritionSnapshotData,
  type SnapshotMassSource,
  type SnapshotPieceWeights,
  withReserveWeights,
  withStoredAndReserveWeights,
} from "@etisk-mat/matvaretabellen";

/** Deterministisk tidsstempel for de genererte lånte bevisene (rene datalån; ingen henting). */
const BORROW_TS = "2026-06-29T00:00:00.000Z";

/** Utlånernes `health`-bevis (per 100 g) per korpus-ingrediens-id. */
const lenderHealthEvidenceById = (() => {
  const map = new Map<string, EvidenceItem[]>();
  for (const item of matvaretabellenImport.evidence as EvidenceItem[]) {
    if (item.subjectType !== "ingredient" || item.dimension !== "health" || !item.subjectId) {
      continue;
    }
    const list = map.get(item.subjectId) ?? [];
    list.push(item);
    map.set(item.subjectId, list);
  }
  return map;
})();

const corpusIngredientById = new Map(
  matvaretabellenImport.ingredients.map((ingredient) => [ingredient.id, ingredient] as const),
);

const lenderDensityById = new Map(
  matvaretabellenImport.ingredients.map((i) => [i.id, i.densityGramPerMl] as const),
);

const lenderEdibleFractionById = new Map(
  matvaretabellenImport.ingredients.map((i) => [i.id, i.edibleFraction] as const),
);

/** Gjeldende versjonerte næringsrad for én ingrediens, ferdig mappet til bevis (ADR 0185). */
export interface NutritionSnapshotEntry extends NutritionSnapshotData {
  id: string;
  ingredientId: string;
}

/** Henvisning til en utlåner-ingrediens (for kildelenke på ingredienssiden). */
export interface BorrowLender {
  id: string;
  name: string;
  slug: string;
}

/** «Lånt fra X»-info: hvilken ingrediens næring/tetthet faktisk ble lånt fra (ADR 0130). */
export interface IngredientDataBorrowInfo {
  nutritionFrom?: BorrowLender;
  /** Samme matvare eller stedfortreder. Satt sammen med `nutritionFrom` (#683). */
  nutritionMatch?: NutritionMatch;
  densityFrom?: BorrowLender;
  /** Matvaren i næringstabellen som står i stedet for ingrediensen, når raden er en stedfortreder. */
  standInFoodName?: string;
  /** Tabellen næringen er hentet fra når Matvaretabellen mangler matvaren (#941). */
  reserveTableTitle?: string;
}

/**
 * Forklaringen på ingredienssiden når tallene ikke er for matvaren selv, eller ikke er fra Matvaretabellen.
 * `null` når det ikke er noe å forklare.
 */
export function nutritionTableNote(
  ingredientName: string,
  info: Pick<IngredientDataBorrowInfo, "standInFoodName" | "reserveTableTitle"> | null,
): string | null {
  const { standInFoodName, reserveTableTitle } = info ?? {};
  const missing = `Matvaretabellen har ikke ${ingredientName.toLowerCase()}, så `;
  const reserve = `den amerikanske tabellen ${reserveTableTitle}`;
  if (standInFoodName !== undefined) {
    return (
      `${missing}vi bruker næringsinnholdet i «${standInFoodName}»` +
      `${reserveTableTitle === undefined ? "" : ` fra ${reserve}`}, som er det nærmeste vi har funnet. ` +
      "Tallene er derfor mer usikre."
    );
  }
  return reserveTableTitle === undefined
    ? null
    : `${missing}næringsinnholdet er hentet fra ${reserve}. Norske varer kan være litt annerledes.`;
}

/**
 * Et utvidet sett datalån: de konkrete lånte bevisene/tetthetene + hjelpere som visningen bruker.
 * Bygges fra en hvilken som helst liste lån (seed alene, eller DB∪seed) mot korpuset, så samme logikk
 * gjelder uansett kilde.
 */
export interface BorrowExpansion {
  /**
   * Stabil, INNHOLDSBASERT signatur av lånene utvidelsen bygger på (uavhengig av objekt-identitet).
   * Brukes til rute-trygg memoisering av nedstrøms tunge beregninger (oppskriftsskåring): `react`-cache
   * dedup-er kun innen en RSC-render, ikke i route handlers, så objekt-identitet er upålitelig der.
   */
  signature: string;
  /**
   * Alle utlåner-id-ene lånene viser til. Brukes til å sikre at hver utlåner finnes i ingrediens-
   * katalogen (så «lånt fra X»-lenken alltid har en gyldig side – sporbarhet, ADR 0130).
   */
  lenderIds: ReadonlySet<string>;
  /** Utlånerne som bare låner bort vekten (tettheten), aldri næring. */
  weightOnlyLenderIds: ReadonlySet<string>;
  /** Lånte næringsbevis per låntaker-id (union-es inn der næring konsumeres). */
  borrowedHealthEvidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]>;
  /** Lånt tetthet per låntaker-id (brukes når låntakeren selv mangler tetthet). */
  borrowedDensityByIngredientId: ReadonlyMap<string, { value: number; fromId: string }>;
  /**
   * Standardvekt per stykk/delenhet fra versjonerte Matvaretabellen-rader (ADR 0185, ADR 0190 pkt. 5),
   * for ingredienser som selv mangler den.
   */
  snapshotPieceWeightsByIngredientId: ReadonlyMap<string, SnapshotPieceWeights>;
  /** Kildens eget mål «porsjon» for ingrediensen, fra raden den selv bruker (#900). */
  servingPortionByIngredientId: ReadonlyMap<string, ServingPortion>;
  /**
   * Spiselig andel (issue #645) fra ingrediensen næringen er lånt fra, ellers fra den lagrede raden.
   */
  edibleFractionByIngredientId: ReadonlyMap<string, number>;
  /** Kilden til vektene de lagrede radene gir (#700). */
  snapshotMassSourcesByIngredientId: ReadonlyMap<string, readonly SnapshotMassSource[]>;
  /**
   * Setter lånt tetthet, standardvekt og spiselig andel på en ingrediens som selv mangler dem
   * (no-op ellers).
   */
  applyBorrowedDensity(ingredient: Ingredient): Ingredient;
  /**
   * Navnet på matvaren en vekt er lånt fra når den er en stedfortreder, ellers `undefined`. `own` er
   * ingrediensen med bare sine egne tall: en egen vekt går alltid foran.
   */
  weightStandInFor(
    own: Pick<Ingredient, "id"> & Partial<Pick<Ingredient, "canonicalName">> & MassFields,
    attribute: MassAttribute,
  ): string | undefined;
  /** «Lånt fra X»-info for en ingrediens, eller `null` når ingenting ble lånt. */
  borrowInfoFor(ingredientId: string): IngredientDataBorrowInfo | null;
}

/**
 * Innholdssignatur for et sett lån: kun feltene som påvirker utvidelsen (låntaker, utlånere, treff), sortert
 * og uavhengig av rekkefølge. `rationale` utelates (påvirker ikke skåring/visning).
 */
function borrowSignature(borrows: readonly IngredientDataBorrow[]): string {
  return borrows
    .map((b) =>
      [b.ingredientId, b.nutritionFromId, b.densityFromId, b.nutritionMatch ?? "proxy"].join("|"),
    )
    .sort()
    .join(";");
}

function lenderInfo(lenderId: string | undefined): BorrowLender | undefined {
  if (lenderId === undefined) return undefined;
  const lender = corpusIngredientById.get(lenderId);
  if (lender === undefined) return undefined;
  return { id: lender.id, name: lender.canonicalName, slug: lender.slug };
}

/**
 * Utvider en liste datalån mot Matvaretabellen-korpuset til en {@link BorrowExpansion}. Ren funksjon –
 * tar lånene inn, henter ingenting. Brukes både med seed-listen (statisk) og DB∪seed (per forespørsel).
 */
export function expandBorrowsFor(
  borrows: readonly IngredientDataBorrow[],
  nutritionSnapshots: readonly NutritionSnapshotEntry[] = [],
): BorrowExpansion {
  const {
    borrowedEvidenceByIngredientId,
    borrowedDensityByIngredientId,
    borrowedEdibleFractionByIngredientId: edibleFractionByIngredientId,
  } = expandIngredientDataBorrows(borrows, {
    lenderEvidenceById: lenderHealthEvidenceById,
    lenderDensityById,
    lenderEdibleFractionById,
    now: BORROW_TS,
  });
  // Versjonerte Matvaretabellen-rader i databasen (ADR 0185) er ingrediensens EGNE næringstall. Et
  // redaktørlån for samme ingrediens går foran (det er et bevisst valg), ellers brukes raden.
  const snapshotPieceWeightsByIngredientId = new Map<string, SnapshotPieceWeights>();
  const tableNoteByIngredientId = new Map<
    string,
    Pick<IngredientDataBorrowInfo, "standInFoodName" | "reserveTableTitle">
  >();
  const snapshotMassSourcesByIngredientId = new Map<string, SnapshotMassSource[]>();
  const servingPortionByIngredientId = new Map(corpusServingPortions);
  for (const snapshot of nutritionSnapshots) {
    if (snapshot.servingPortion && !servingPortionByIngredientId.has(snapshot.ingredientId)) {
      servingPortionByIngredientId.set(snapshot.ingredientId, snapshot.servingPortion);
    }
    // Næringsraden kommer først, så en lånt vekt (#723) fyller bare det den ikke har.
    if (hasSnapshotPieceWeights(snapshot)) {
      snapshotPieceWeightsByIngredientId.set(
        snapshot.ingredientId,
        applySnapshotPieceWeights(
          snapshotPieceWeightsByIngredientId.get(snapshot.ingredientId) ?? {},
          snapshot,
        ),
      );
    }
    snapshotMassSourcesByIngredientId.set(snapshot.ingredientId, [
      ...(snapshotMassSourcesByIngredientId.get(snapshot.ingredientId) ?? []),
      ...snapshot.massSources,
    ]);
    if (
      snapshot.evidence.length > 0 &&
      (borrowedEvidenceByIngredientId.get(snapshot.ingredientId) ?? []).length === 0
    ) {
      borrowedEvidenceByIngredientId.set(snapshot.ingredientId, snapshot.evidence);
      const { standInFoodName, reserveTableTitle } = snapshot;
      if (standInFoodName !== undefined || reserveTableTitle !== undefined) {
        tableNoteByIngredientId.set(snapshot.ingredientId, {
          ...(standInFoodName !== undefined ? { standInFoodName } : {}),
          ...(reserveTableTitle !== undefined ? { reserveTableTitle } : {}),
        });
      }
    }
    if (
      snapshot.edibleFraction !== undefined &&
      !edibleFractionByIngredientId.has(snapshot.ingredientId)
    ) {
      edibleFractionByIngredientId.set(snapshot.ingredientId, snapshot.edibleFraction);
    }
    if (
      snapshot.densityGramPerMl !== undefined &&
      !borrowedDensityByIngredientId.has(snapshot.ingredientId)
    ) {
      borrowedDensityByIngredientId.set(snapshot.ingredientId, {
        value: snapshot.densityGramPerMl,
        fromId: snapshot.ingredientId,
      });
    }
  }
  const borrowByIngredientId = new Map(
    borrows.map((borrow) => [borrow.ingredientId, borrow] as const),
  );
  const idsOf = (field: "nutritionFromId" | "densityFromId") =>
    new Set(borrows.flatMap((borrow) => borrow[field] ?? []));
  const nutritionLenderIds = idsOf("nutritionFromId");
  const weightLenderIds = idsOf("densityFromId");

  return {
    signature: [
      borrowSignature(borrows),
      ...nutritionSnapshots.map((snapshot) => `snap:${snapshot.id}`).sort(),
    ].join(";"),
    lenderIds: new Set([...nutritionLenderIds, ...weightLenderIds]),
    weightOnlyLenderIds: new Set([...weightLenderIds].filter((id) => !nutritionLenderIds.has(id))),
    borrowedHealthEvidenceByIngredientId: borrowedEvidenceByIngredientId,
    borrowedDensityByIngredientId,
    snapshotPieceWeightsByIngredientId,
    servingPortionByIngredientId,
    edibleFractionByIngredientId,
    snapshotMassSourcesByIngredientId,
    applyBorrowedDensity(ingredient: Ingredient): Ingredient {
      const edibleFraction =
        ingredient.edibleFraction ?? edibleFractionByIngredientId.get(ingredient.id);
      const withWeights = withStoredAndReserveWeights(
        edibleFraction === ingredient.edibleFraction
          ? ingredient
          : { ...ingredient, edibleFraction },
        snapshotPieceWeightsByIngredientId.get(ingredient.id),
      );
      if (withWeights.densityGramPerMl !== undefined) return withWeights;
      const borrowed = borrowedDensityByIngredientId.get(ingredient.id);
      return borrowed ? { ...withWeights, densityGramPerMl: borrowed.value } : withWeights;
    },
    weightStandInFor(own, attribute) {
      // Reservekildene har vekten av samme vare, og går foran et lån.
      const known = withReserveWeights(own.canonicalName ?? "", own);
      if (massValueOf(known, attribute) !== undefined) return undefined;
      const declaration = borrowByIngredientId.get(own.id);
      const densityFrom =
        attribute === "densityGramPerMl"
          ? borrowedDensityByIngredientId.get(own.id)?.fromId
          : undefined;
      if (densityFrom !== undefined && densityFrom !== own.id) {
        const sameFood =
          declaration?.nutritionMatch === "same_food" &&
          declaration.nutritionFromId === densityFrom;
        return sameFood ? undefined : (lenderInfo(densityFrom)?.name ?? densityFrom);
      }
      // Den første raden som gir vekten, er den som brukes.
      const source = snapshotMassSourcesByIngredientId
        .get(own.id)
        ?.find((item) => item.attribute === attribute);
      return source?.standIn ? source.standInFoodName : undefined;
    },
    borrowInfoFor(ingredientId: string): IngredientDataBorrowInfo | null {
      const tableNote = tableNoteByIngredientId.get(ingredientId);
      const declaration = borrowByIngredientId.get(ingredientId);
      if (declaration === undefined) return tableNote ?? null;
      const nutritionFrom =
        (borrowedEvidenceByIngredientId.get(ingredientId) ?? []).length > 0
          ? lenderInfo(declaration.nutritionFromId)
          : undefined;
      const densityFrom = borrowedDensityByIngredientId.has(ingredientId)
        ? lenderInfo(declaration.densityFromId)
        : undefined;
      if (nutritionFrom === undefined && densityFrom === undefined && tableNote === undefined) {
        return null;
      }
      return {
        ...tableNote,
        ...(nutritionFrom
          ? { nutritionFrom, nutritionMatch: declaration.nutritionMatch ?? "proxy" }
          : {}),
        ...(densityFrom ? { densityFrom } : {}),
      };
    },
  };
}

/**
 * Spiselig andel av hel vare for en ingrediens (issue #645): dens egen matvare i Matvaretabellen, ellers
 * den næringen er lånt fra, ellers den lagrede næringsraden.
 */
export function edibleFractionOf(
  ingredientId: string,
  expansion: Pick<BorrowExpansion, "edibleFractionByIngredientId">,
): number | undefined {
  return (
    corpusIngredientById.get(ingredientId)?.edibleFraction ??
    expansion.edibleFractionByIngredientId.get(ingredientId)
  );
}

/**
 * Union-er kode-seedede lån med DB-lån (DB vinner per låntaker, ADR 0131). Tynn alias rundt den delte
 * domene-kjernen {@link unionIngredientDataBorrows}, så web og worker bruker samme logikk.
 */
export const unionBorrows = unionIngredientDataBorrows;

/**
 * Utvidelsen live-appen regner med: databasens lån foran kode-seedet, uten lån fra slettede ingredienser
 * (ADR 0174), og med de versjonerte Matvaretabellen-radene (ADR 0185). Fasittesten bygger den samme fra
 * det eksporterte grunnlaget (#884).
 */
export function expandStoredBorrows(stored: {
  borrows: readonly IngredientDataBorrow[];
  deletedIngredientIds: ReadonlySet<string>;
  nutritionSnapshots: readonly NutritionSnapshotEntry[];
}): BorrowExpansion {
  return expandBorrowsFor(
    dropBorrowsFromDeletedLenders(
      unionBorrows(INGREDIENT_DATA_BORROWS, stored.borrows),
      stored.deletedIngredientIds,
    ),
    stored.nutritionSnapshots,
  );
}

/**
 * Seed-/fallback-utvidelsen fra det kuraterte kode-registeret. Brukes som standard der ingen
 * per-forespørsel-utvidelse (DB∪seed) er tilgjengelig (statiske stier, tester), og som fallback når
 * Supabase ikke er konfigurert.
 */
export const SEED_BORROW_EXPANSION: BorrowExpansion = expandBorrowsFor(INGREDIENT_DATA_BORROWS);

/** Lånte næringsbevis per låntaker-id (seed). @deprecated bruk en {@link BorrowExpansion}. */
export const borrowedHealthEvidenceByIngredientId =
  SEED_BORROW_EXPANSION.borrowedHealthEvidenceByIngredientId;

/** Lånt tetthet per låntaker-id (seed). @deprecated bruk en {@link BorrowExpansion}. */
export const borrowedDensityByIngredientId = SEED_BORROW_EXPANSION.borrowedDensityByIngredientId;

/** Setter lånt tetthet (seed). @deprecated bruk en {@link BorrowExpansion}. */
export function applyBorrowedDensity(ingredient: Ingredient): Ingredient {
  return SEED_BORROW_EXPANSION.applyBorrowedDensity(ingredient);
}

/** «Lånt fra X»-info (seed). @deprecated bruk en {@link BorrowExpansion}. */
export function borrowInfoFor(ingredientId: string): IngredientDataBorrowInfo | null {
  return SEED_BORROW_EXPANSION.borrowInfoFor(ingredientId);
}
