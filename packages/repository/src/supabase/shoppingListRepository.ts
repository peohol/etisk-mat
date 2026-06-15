import { ShoppingList } from "@etisk-mat/domain";
import { validate } from "@etisk-mat/validation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError, RepositoryValidationError } from "../errors";
import {
  DEFAULT_PRODUCTION_POLICY,
  FIXTURE_POLICY,
  idMeetsPolicy,
  type ProductionRepositoryOptions,
  type ProductionRepositoryPolicy,
} from "../policy";
import {
  fromShoppingListRow,
  toShoppingListRow,
  type ShoppingListRowStore,
} from "./shoppingListRow";
import { createSupabaseShoppingListStore } from "./shoppingListStore";

const DEFAULT_OPTIONS: ProductionRepositoryOptions = {
  context: { environment: "production" },
};

/**
 * Repository for handlelister, backet av `shopping_lists` (én rad per bruker; ADR 0086).
 *
 * Validerer mot `ShoppingList` (Zod) før lagring, UUID-policy på `userId`. `saveForUser` er en upsert
 * (erstatter brukerens handleliste). Per-bruker-håndheving (kun egen rad) ligger i RLS (auth.uid() =
 * user_id), speilet fra user_preferences.
 */
export class SupabaseShoppingListRepository {
  private readonly store: ShoppingListRowStore;
  private readonly policy: ProductionRepositoryPolicy;
  private readonly name = "ShoppingList";

  constructor(store: ShoppingListRowStore, options: ProductionRepositoryOptions = DEFAULT_OPTIONS) {
    this.store = store;
    const base =
      options.context.environment === "production" ? DEFAULT_PRODUCTION_POLICY : FIXTURE_POLICY;
    this.policy = { ...base, ...(options.production ?? {}) };
  }

  static fromSupabaseClient(
    client: SupabaseClient,
    options: ProductionRepositoryOptions = DEFAULT_OPTIONS,
  ): SupabaseShoppingListRepository {
    return new SupabaseShoppingListRepository(createSupabaseShoppingListStore(client), options);
  }

  /** Henter en brukers handleliste, eller null hvis ingen er lagret. */
  async getForUser(userId: string): Promise<ShoppingList | null> {
    if (!idMeetsPolicy(userId, this.policy)) return null;
    const row = await this.store.selectByUser(userId);
    return row === null ? null : fromShoppingListRow(row);
  }

  /** Validerer og lagrer (erstatter) en brukers handleliste. */
  async saveForUser(input: unknown): Promise<ShoppingList> {
    const result = validate(ShoppingList, input);
    if (!result.ok) throw new RepositoryValidationError(this.name, result.issues);
    const list = result.data;
    if (!idMeetsPolicy(list.userId, this.policy)) {
      throw new RepositoryError(
        `userId "${list.userId}" tilfredsstiller ikke lagringspolicyen (produksjon krever UUID).`,
      );
    }
    await this.store.upsert(toShoppingListRow(list));
    return list;
  }

  /** Sletter en brukers handleliste (f.eks. ved kontosletting). */
  async deleteForUser(userId: string): Promise<boolean> {
    if (!idMeetsPolicy(userId, this.policy)) return false;
    return this.store.deleteByUser(userId);
  }
}
