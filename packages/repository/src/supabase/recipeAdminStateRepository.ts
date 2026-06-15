import { RecipeAdminState } from "@etisk-mat/domain";
import { validate } from "@etisk-mat/validation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryValidationError } from "../errors";
import {
  fromRecipeAdminStateRow,
  toRecipeAdminStateRow,
  type RecipeAdminStateRowStore,
} from "./recipeAdminStateRow";
import { createSupabaseRecipeAdminStateStore } from "./recipeAdminStateStore";

/**
 * Repository for admins skjul/slett-overlegg for oppskrifter, backet av `recipe_admin_state`
 * (ADR 0082). «Supabase som fasit, bundlet JSON som visning».
 *
 * Kontrakt:
 *  - `setState` tar `unknown` og validerer mot `RecipeAdminState`. Én tilstand per oppskrift
 *    (DB-upsert på `recipe_slug`).
 *  - `recipeSlug` er en tekst-referanse til den bundlede oppskriften (ikke FK), så ingen UUID-policy.
 *  - `deleteBySlug` fjerner overlegget (gjenoppretter en skjult oppskrift til synlig).
 */
export class SupabaseRecipeAdminStateRepository {
  private readonly store: RecipeAdminStateRowStore;
  private readonly name = "RecipeAdminState";

  constructor(store: RecipeAdminStateRowStore) {
    this.store = store;
  }

  static fromSupabaseClient(client: SupabaseClient): SupabaseRecipeAdminStateRepository {
    return new SupabaseRecipeAdminStateRepository(createSupabaseRecipeAdminStateStore(client));
  }

  private validateInput(input: unknown): RecipeAdminState {
    const result = validate(RecipeAdminState, input);
    if (!result.ok) {
      throw new RepositoryValidationError(this.name, result.issues);
    }
    return result.data;
  }

  /** Sett (eller erstatt) skjul/slett-tilstanden for én oppskrift. */
  async setState(input: unknown): Promise<RecipeAdminState> {
    const state = this.validateInput(input);
    await this.store.upsertBySlug(toRecipeAdminStateRow(state));
    return state;
  }

  /** Tilstanden for én oppskrift, eller `null` hvis den verken er skjult eller slettet. */
  async findBySlug(recipeSlug: string): Promise<RecipeAdminState | null> {
    const row = await this.store.selectBySlug(recipeSlug);
    return row === null ? null : fromRecipeAdminStateRow(row);
  }

  async list(): Promise<RecipeAdminState[]> {
    const rows = await this.store.selectAll();
    return rows.map((row) => fromRecipeAdminStateRow(row));
  }

  /** Fjern overlegget (gjenopprett en skjult oppskrift). Returnerer `true` hvis en rad ble slettet. */
  async deleteBySlug(recipeSlug: string): Promise<boolean> {
    return this.store.deleteBySlug(recipeSlug);
  }
}
