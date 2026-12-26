import { cache } from "react";
import type { IngredientDataBorrow } from "@etisk-mat/domain";
import { canonicalizeDataBorrows, dropBorrowsFromDeletedLenders } from "@etisk-mat/domain";
import { SupabaseIngredientDataBorrowRepository } from "@etisk-mat/repository";
import { INGREDIENT_DATA_BORROWS, SnapshotUse } from "@etisk-mat/matvaretabellen";
import {
  expandBorrowsFor,
  unionBorrows,
  SEED_BORROW_EXPANSION,
  type BorrowExpansion,
} from "@/data/ingredient-data-borrow";
import { ingredientIdentity } from "@/data/ingredient-id-bridge";
import { createSupabaseAdminClient } from "./admin";
import { loadDeletedIngredientKeys } from "./ingredient-admin-state";
import {
  loadActiveNutritionSnapshots,
  loadCurrentNutritionSnapshotsStrict,
  toNutritionSnapshotEntries,
} from "./ingredient-nutrition-snapshots";

/**
 * Factory + lesehjelper for deklarative datalån (ADR 0130/0131), backet av Supabase via service-role
 * (omgår RLS – tabellen har RLS på uten policyer). Returnerer `null`/tom liste når Supabase ikke er
 * konfigurert (lokal dev/CI), slik at flatene degraderer pent. Samme mønster som `ingredient-substitution.ts`.
 */
export function getIngredientDataBorrowRepository(): SupabaseIngredientDataBorrowRepository | null {
  const client = createSupabaseAdminClient();
  return client ? SupabaseIngredientDataBorrowRepository.fromSupabaseClient(client) : null;
}

/** Lagrede lån på den ene ingrediens-id-en. */
const toCanonicalBorrows = (borrows: readonly IngredientDataBorrow[]): IngredientDataBorrow[] =>
  canonicalizeDataBorrows(borrows, ingredientIdentity);

/**
 * Alle lagrede datalån, ordnet etter låntaker-id. Tom liste når Supabase mangler eller kallet feiler
 * – kaster aldri.
 */
export async function loadIngredientDataBorrows(): Promise<IngredientDataBorrow[]> {
  const repo = getIngredientDataBorrowRepository();
  if (!repo) return [];
  try {
    return toCanonicalBorrows(await repo.list());
  } catch {
    return [];
  }
}

/**
 * Den AKTIVE utvidelsen av datalån for én forespørsel (ADR 0131): DB-lånene union-et med kode-seedet,
 * pluss gjeldende versjonerte Matvaretabellen-rader fra databasen (ADR 0185),
 * (DB vinner per låntaker), utvidet mot korpuset. Faller tilbake til ren seed-utvidelse når Supabase
 * mangler eller er tomt. Brukes av ingredienssiden (og senere oppskriftsskåring/worker) så
 * admin-innlagte lån faktisk slår ut i visningen – uten ny deploy.
 *
 * Beskjæring for slettede utlånere (ADR 0174): lån (seed ELLER DB) som peker på en ingrediens som er
 * slettet fra katalogen (`loadDeletedIngredientKeys`), strykes med `dropBorrowsFromDeletedLenders` FØR
 * utvidelse. Da mister låntakeren den lånte dataen automatisk og står igjen med et hull i
 * mangler-systemet, i stedet for en «lånt fra X»-lenke til en ingrediens som ikke lenger finnes.
 *
 * Request-memoisert (`react`-cache): samme utvidelses-OBJEKT returneres innen én forespørsel, så
 * nedstrøms referanse-memoisering (oppskriftsskåring) gjør rekalkuleringen kun én gang per forespørsel.
 * Når det verken finnes DB-lån eller slettede ingredienser returneres den DELTE seed-utvidelsen
 * (referanse-likhet → rask sti).
 */
export const loadActiveBorrowExpansion = cache(async (): Promise<BorrowExpansion> => {
  const [fromDb, deletedLenderIds, nutritionSnapshots] = await Promise.all([
    loadIngredientDataBorrows(),
    loadDeletedIngredientKeys(),
    loadActiveNutritionSnapshots(),
  ]);
  if (fromDb.length === 0 && deletedLenderIds.size === 0 && nutritionSnapshots.length === 0) {
    return SEED_BORROW_EXPANSION;
  }
  const union = unionBorrows(INGREDIENT_DATA_BORROWS, fromDb);
  return expandBorrowsFor(
    dropBorrowsFromDeletedLenders(union, deletedLenderIds),
    nutritionSnapshots,
  );
});

/** En lånt vekt (#723) som skal holdes utenfor, så vi ser hvilke vekter ingrediensen har uten den. */
export interface WithoutSnapshot {
  ingredientId: string;
  usedFor: SnapshotUse;
}

/**
 * Samme utvidelse som {@link loadActiveBorrowExpansion}, men streng: `null` når lånene eller
 * Matvaretabellen-radene ikke kan leses, i stedet for å falle tilbake til seedet. Brukes der en
 * lesefeil må skilles fra «har ikke data» (kontrollørens visning av lagrede næringstall).
 */
export async function loadBorrowExpansionStrict(
  without?: WithoutSnapshot,
): Promise<BorrowExpansion | null> {
  const repo = getIngredientDataBorrowRepository();
  if (!repo) return null;
  const [fromDb, snapshots, deletedLenderIds] = await Promise.all([
    repo.list().then(toCanonicalBorrows, () => null),
    loadCurrentNutritionSnapshotsStrict(SnapshotUse.options),
    loadDeletedIngredientKeys(),
  ]);
  if (fromDb === null || snapshots === null) return null;
  return expandBorrowsFor(
    dropBorrowsFromDeletedLenders(unionBorrows(INGREDIENT_DATA_BORROWS, fromDb), deletedLenderIds),
    toNutritionSnapshotEntries(
      snapshots.filter(
        ({ ingredientId, usedFor }) =>
          ingredientId !== without?.ingredientId || usedFor !== without.usedFor,
      ),
    ),
  );
}
