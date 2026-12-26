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

/** Lagringer fra samme bruker kolliderer sjelden, og nesten aldri flere ganger på rad. */
const MAX_UPDATE_ATTEMPTS = 5;

const DEFAULT_OPTIONS: ProductionRepositoryOptions = {
  context: { environment: "production" },
};

/**
 * Repository for brukerpreferanser, backet av `user_preferences` (én rad per bruker).
 *
 * Validerer mot `UserPreferences` (Zod) før lagring, UUID-policy på `userId`. `updateForUser`
 * bygger alltid på det som ligger lagret, så en lagring ikke skriver over en annen. Auth-håndheving (bruker kan kun lese/skrive egne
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

  /**
   * Endrer en brukers preferanser ut fra det som ligger lagret (null = ingenting ennå). Kommer en
   * annen lagring imellom, regnes endringen ut på nytt fra den. `change` kan derfor bli kalt flere
   * ganger, og må gi ny `updatedAt` hver gang.
   */
  async updateForUser(
    userId: string,
    change: (current: UserPreferences | null) => unknown,
  ): Promise<UserPreferences> {
    if (!idMeetsPolicy(userId, this.policy)) {
      throw new RepositoryError(
        `userId "${userId}" tilfredsstiller ikke lagringspolicyen (produksjon krever UUID).`,
      );
    }
    for (let attempt = 0; attempt < MAX_UPDATE_ATTEMPTS; attempt += 1) {
      const current = await this.getForUser(userId);
      const result = validate(UserPreferences, change(current));
      if (!result.ok) throw new RepositoryValidationError(this.name, result.issues);
      const row = toUserPreferencesRow({ ...result.data, userId });
      const saved = current
        ? await this.store.replace(row, current.updatedAt)
        : await this.store.insert(row);
      if (saved) return result.data;
    }
    throw new RepositoryError("Preferansene ble endret av andre lagringer hele tiden.");
  }

  /** Sletter en brukers preferanser (f.eks. ved kontosletting). */
  async deleteForUser(userId: string): Promise<boolean> {
    if (!idMeetsPolicy(userId, this.policy)) return false;
    return this.store.deleteByUser(userId);
  }
}
