import { RecipeOverride } from "@etisk-mat/domain";
import { validate } from "@etisk-mat/validation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryValidationError } from "../errors";
import { fromRecipeOverrideRow, type RecipeOverrideRowStore } from "./recipeOverrideRow";
import { createSupabaseRecipeOverrideStore } from "./recipeOverrideStore";

/**
 * Repository for admin-overlegg på oppskrifters ingrediensliste (`RecipeOverride`, ADR 0132), backet av
 * `recipe_overrides`. ÉT overlegg per oppskrift (`recipeId`, fixture-/visnings-id), siste vinner.
 *
 * IKKE UUID-policy: `recipeId` er en visnings-/fixture-id (f.eks. «recipe-eggerore»), aldri UUID – samme
 * valg som live-substitusjonene tok (ADR 0124). `ingredients` valideres fullt mot `RecipeIngredient`
 * (inkl. ADR 0099/0054-invariantene) av domeneskjemaet før skriving, så et inkonsistent overlegg aldri
 * persisteres. Skår overstyres ALDRI her – overlegget bærer kun de redigerte INGREDIENSENE; visningen
 * regner skår på nytt fra dem (slice 3).
 */
export class SupabaseRecipeOverrideRepository {
  private readonly store: RecipeOverrideRowStore;
  private readonly name = "RecipeOverride";

  constructor(store: RecipeOverrideRowStore) {
    this.store = store;
  }

  static fromSupabaseClient(client: SupabaseClient): SupabaseRecipeOverrideRepository {
    return new SupabaseRecipeOverrideRepository(createSupabaseRecipeOverrideStore(client));
  }

  /** Validerer og lagrer (upsert) ÉT overlegg. Returnerer det validerte overlegget. */
  async upsert(override: unknown): Promise<RecipeOverride> {
    const result = validate(RecipeOverride, override);
    if (!result.ok) {
      throw new RepositoryValidationError(this.name, result.issues);
    }
    await this.store.upsertOverride(result.data);
    return result.data;
  }

  /** Sletter ÉT overlegg (atomisk, no-op hvis det ikke finnes – «vis bunt-versjonen igjen»). */
  async delete(recipeId: string): Promise<void> {
    await this.store.deleteOverride(recipeId);
  }

  /** Henter alle lagrede overlegg, ordnet etter oppskrift-id. */
  async list(): Promise<RecipeOverride[]> {
    const rows = await this.store.selectAll();
    return rows.map(fromRecipeOverrideRow);
  }

  /** Henter overlegget for ÉN oppskrift, eller `null` (lese-stien, slice 3). */
  async findByRecipeId(recipeId: string): Promise<RecipeOverride | null> {
    const row = await this.store.selectByRecipeId(recipeId);
    return row ? fromRecipeOverrideRow(row) : null;
  }
}
