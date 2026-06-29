import { IngredientDataBorrow } from "@etisk-mat/domain";
import { validate } from "@etisk-mat/validation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError, RepositoryValidationError } from "../errors";
import {
  fromIngredientDataBorrowRow,
  type IngredientDataBorrowRowStore,
} from "./ingredientDataBorrowRow";
import { createSupabaseIngredientDataBorrowStore } from "./ingredientDataBorrowStore";

/**
 * Repository for deklarative datalån (`IngredientDataBorrow`, ADR 0130/0131), backet av
 * `ingredient_data_borrows`. Et globalt register med ÉT lån per låntaker (`ingredientId`).
 *
 * IKKE UUID-policy: både låntaker- og utlåner-id-er er korpus-/utkast-id-er på fixture-form
 * (f.eks. `ing-limesaft`, `ing-mvt-sitronsaft`), aldri UUID – så lagringspolicyen fra de andre
 * repositoryene gjelder ikke her.
 *
 * Kontrakt for `upsert`:
 *  - Validerer lånet mot Zod (`IngredientDataBorrow`): minst én utlåner + ingen selv-lån håndheves
 *    i domeneskjemaet.
 *  - Håndhever app-side at hver utlåner finnes i korpuset (`corpusIngredientIds`) – sporbarhet:
 *    «lånt fra X»-lenken må alltid peke på en gyldig ingrediensside (ADR 0130). Korpus-id-ene sendes
 *    inn (ingen kobling til Matvaretabellen-pakken), så repositoryet er lagrings-/datakildeuavhengig.
 */
export class SupabaseIngredientDataBorrowRepository {
  private readonly store: IngredientDataBorrowRowStore;
  private readonly name = "IngredientDataBorrow";

  constructor(store: IngredientDataBorrowRowStore) {
    this.store = store;
  }

  static fromSupabaseClient(client: SupabaseClient): SupabaseIngredientDataBorrowRepository {
    return new SupabaseIngredientDataBorrowRepository(
      createSupabaseIngredientDataBorrowStore(client),
    );
  }

  /**
   * Validerer og lagrer (upsert) ÉT datalån. `corpusIngredientIds` er id-ene til ingrediensene som
   * finnes i korpuset – hver utlåner må være blant dem. Returnerer det validerte lånet.
   */
  async upsert(
    borrow: unknown,
    corpusIngredientIds: ReadonlySet<string>,
  ): Promise<IngredientDataBorrow> {
    const result = validate(IngredientDataBorrow, borrow);
    if (!result.ok) {
      throw new RepositoryValidationError(this.name, result.issues);
    }
    const validated = result.data;
    for (const lenderId of [validated.nutritionFromId, validated.densityFromId]) {
      if (lenderId !== undefined && !corpusIngredientIds.has(lenderId)) {
        throw new RepositoryError(
          `Datalån for «${validated.ingredientId}» viser til ukjent utlåner «${lenderId}» ` +
            "(ikke i korpuset). Utlåneren må finnes for sporbarhet (ADR 0130).",
        );
      }
    }
    await this.store.upsertBorrow(validated);
    return validated;
  }

  /** Sletter ÉT datalån (atomisk, no-op hvis det ikke finnes). */
  async delete(ingredientId: string): Promise<void> {
    await this.store.deleteBorrow(ingredientId);
  }

  /** Henter alle lagrede datalån, ordnet etter låntaker-id. */
  async list(): Promise<IngredientDataBorrow[]> {
    const rows = await this.store.selectAll();
    return rows.map(fromIngredientDataBorrowRow);
  }
}
