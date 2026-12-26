import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError } from "../errors";
import type {
  IngredientAdminStateRow,
  IngredientAdminStateRowStore,
} from "./ingredientAdminStateRow";

const TABLE = "ingredient_admin_state";

/** Supabase-adapter for `ingredient_admin_state`. Upsert skjer på `ingredient_key`. */
export function createSupabaseIngredientAdminStateStore(
  client: SupabaseClient,
): IngredientAdminStateRowStore {
  return {
    async upsertByKey(row: IngredientAdminStateRow): Promise<void> {
      // `ignoreDuplicates`: en ingrediens som alt er slettet skal forbli slettet med sitt
      // OPPRINNELIGE `created_at` – et nytt slett-forsøk (f.eks. en retry) skal ikke skyve
      // tidsstempelet fremover.
      const { error } = await client
        .from(TABLE)
        .upsert(row, { onConflict: "ingredient_key", ignoreDuplicates: true });
      if (error) {
        throw new RepositoryError(`Supabase upsert feilet: ${error.message}`);
      }
    },

    async deleteByKey(ingredientKey: string): Promise<void> {
      const { error } = await client.from(TABLE).delete().eq("ingredient_key", ingredientKey);
      if (error) {
        throw new RepositoryError(`Supabase delete feilet: ${error.message}`);
      }
    },

    async selectAll(): Promise<IngredientAdminStateRow[]> {
      const { data, error } = await client.from(TABLE).select("*");
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as IngredientAdminStateRow[] | null) ?? [];
    },
  };
}
