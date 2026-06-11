import { UserPreferences } from "@etisk-mat/domain";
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
  fromUserPreferencesRow,
  toUserPreferencesRow,
  type UserPreferencesRowStore,
} from "./userPreferencesRow";
import { createSupabaseUserPreferencesStore } from "./userPreferencesStore";

const DEFAULT_OPTIONS: ProductionRepositoryOptions = {
  context: { environment: "production" },
};

/**
 * Repository for brukerpreferanser, backet av `user_preferences` (én rad per bruker).
 *
 * Validerer mot `UserPreferences` (Zod) før lagring, UUID-policy på `userId`. `saveForUser` er en
 * upsert (erstatter brukerens preferanser). Auth-håndheving (bruker kan kun lese/skrive egne
 * preferanser) hører til RLS når Supabase Auth kobles på (ADR 0046).
 */
export class SupabaseUserPreferencesRepository {
  private readonly store: UserPreferencesRowStore;
  private readonly policy: ProductionRepositoryPolicy;
  private readonly name = "UserPreferences";

  constructor(
    store: UserPreferencesRowStore,
    options: ProductionRepositoryOptions = DEFAULT_OPTIONS,
  ) {
    this.store = store;
    const base =
      options.context.environment === "production" ? DEFAULT_PRODUCTION_POLICY : FIXTURE_POLICY;
    this.policy = { ...base, ...(options.production ?? {}) };
  }

  static fromSupabaseClient(
    client: SupabaseClient,
    options: ProductionRepositoryOptions = DEFAULT_OPTIONS,
  ): SupabaseUserPreferencesRepository {
    return new SupabaseUserPreferencesRepository(
      createSupabaseUserPreferencesStore(client),
      options,
    );
  }

  /** Henter en brukers preferanser, eller null hvis ikke satt. */
  async getForUser(userId: string): Promise<UserPreferences | null> {
    if (!idMeetsPolicy(userId, this.policy)) return null;
    const row = await this.store.selectByUser(userId);
    return row === null ? null : fromUserPreferencesRow(row);
  }

  /** Validerer og lagrer (erstatter) en brukers preferanser. */
  async saveForUser(input: unknown): Promise<UserPreferences> {
    const result = validate(UserPreferences, input);
    if (!result.ok) throw new RepositoryValidationError(this.name, result.issues);
    const prefs = result.data;
    if (!idMeetsPolicy(prefs.userId, this.policy)) {
      throw new RepositoryError(
        `userId "${prefs.userId}" tilfredsstiller ikke lagringspolicyen (produksjon krever UUID).`,
      );
    }
    await this.store.upsert(toUserPreferencesRow(prefs));
    return prefs;
  }

  /** Sletter en brukers preferanser (f.eks. ved kontosletting). */
  async deleteForUser(userId: string): Promise<boolean> {
    if (!idMeetsPolicy(userId, this.policy)) return false;
    return this.store.deleteByUser(userId);
  }
}
