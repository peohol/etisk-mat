import {
  RecipeVisibilityAction,
  RecipeVisibilityChange,
  type RecipeAdminState,
  type RecipeVisibilityAuditEntry,
  type RecipeVisibilityRequest,
} from "@etisk-mat/domain";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  fromRecipeAdminStateRow,
  fromRecipeVisibilityAuditRow,
  type RecipeAdminStateRowStore,
} from "./recipeAdminStateRow";
import { createSupabaseRecipeAdminStateStore } from "./recipeAdminStateStore";

/**
 * Repository for skjulte og slettede oppskrifter, backet av `recipe_admin_state` (ADR 0085). Oppskriften selv røres
 * aldri. `change` er den eneste veien til å endre synligheten: reglene håndheves i databasefunksjonen, som også skriver
 * historikken (#612). `recipeSlug` er en tekst-referanse uten fremmednøkkel, så ingen UUID-policy.
 */
export class SupabaseRecipeAdminStateRepository {
  private readonly store: RecipeAdminStateRowStore;

  constructor(store: RecipeAdminStateRowStore) {
    this.store = store;
  }

  static fromSupabaseClient(client: SupabaseClient): SupabaseRecipeAdminStateRepository {
    return new SupabaseRecipeAdminStateRepository(createSupabaseRecipeAdminStateStore(client));
  }

  /** Skjul, vis igjen eller slett permanent. Avslagene står i `RecipeVisibilityChange`. */
  async change(
    input: RecipeVisibilityRequest & {
      slug: string;
      actor?: string | undefined;
      note?: string | undefined;
    },
  ): Promise<RecipeVisibilityChange> {
    return RecipeVisibilityChange.parse(
      await this.store.change({
        p_slug: input.slug,
        p_action: RecipeVisibilityAction.parse(input.action),
        p_actor: input.actor ?? null,
        p_note: input.note ?? null,
        p_hidden_at: input.action === "restore" ? input.hiddenAt : null,
      }),
    );
  }

  async list(): Promise<RecipeAdminState[]> {
    return (await this.store.selectAll()).map(fromRecipeAdminStateRow);
  }

  /** Endringene i synligheten til én oppskrift, nyeste først. */
  async history(recipeSlug: string): Promise<RecipeVisibilityAuditEntry[]> {
    return (await this.store.selectHistory(recipeSlug)).map(fromRecipeVisibilityAuditRow);
  }
}
