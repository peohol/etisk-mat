import { RecipeOverrideAuditEntry, overrideAuditEntriesForRecipe } from "@etisk-mat/domain";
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
  fromRecipeOverrideAuditRow,
  toRecipeOverrideAuditRow,
  type RecipeOverrideAuditRowStore,
} from "./recipeOverrideAuditRow";
import { createSupabaseRecipeOverrideAuditStore } from "./recipeOverrideAuditStore";

const DEFAULT_OPTIONS: ProductionRepositoryOptions = {
  context: { environment: "production" },
};

/** Sorter audit-hendelser nyeste først (parset instant, streng-fallback). */
function newestFirst(entries: RecipeOverrideAuditEntry[]): RecipeOverrideAuditEntry[] {
  return entries.slice().sort((a, b) => {
    const delta = Date.parse(b.recordedAt) - Date.parse(a.recordedAt);
    return delta !== 0 ? delta : b.recordedAt.localeCompare(a.recordedAt);
  });
}

/**
 * Repository for den append-only oppskrifts-overlegg-audit-loggen (ADR 0132 slice 6), backet av
 * `recipe_override_audit`. `recipe_overrides` holder gjeldende redigert liste (én rad per oppskrift);
 * denne loggen er det fullstendige hendelses-sporet ved siden av, slik at angre/overskriving ikke lenger
 * er sporløst.
 *
 * Kontrakt:
 *  - `append` tar `unknown`, validerer mot `RecipeOverrideAuditEntry` og UUID-policy på radens id, og
 *    skriver ÉN ny rad. INGEN update/delete – loggen er uforanderlig.
 *  - lesningene returnerer hendelser NYESTE først.
 *
 * UUID-policyen gjelder KUN radens egen `id` (en generert UUID), ikke `recipeId` (en visnings-/fixture-id
 * som «recipe-eggerore», aldri UUID – samme valg som overlegg-repoet, ADR 0132).
 */
export class SupabaseRecipeOverrideAuditRepository {
  private readonly store: RecipeOverrideAuditRowStore;
  private readonly policy: ProductionRepositoryPolicy;
  private readonly name = "RecipeOverrideAuditEntry";

  constructor(
    store: RecipeOverrideAuditRowStore,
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
  ): SupabaseRecipeOverrideAuditRepository {
    return new SupabaseRecipeOverrideAuditRepository(
      createSupabaseRecipeOverrideAuditStore(client),
      options,
    );
  }

  private validateAndCheck(input: unknown): RecipeOverrideAuditEntry {
    const result = validate(RecipeOverrideAuditEntry, input);
    if (!result.ok) {
      throw new RepositoryValidationError(this.name, result.issues);
    }
    const entry = result.data;
    if (!idMeetsPolicy(entry.id, this.policy)) {
      throw new RepositoryError(
        `Id "${entry.id}" tilfredsstiller ikke lagringspolicyen (produksjon krever UUID).`,
      );
    }
    return entry;
  }

  /** Legg til en ny audit-hendelse (append-only). */
  async append(input: unknown): Promise<RecipeOverrideAuditEntry> {
    const entry = this.validateAndCheck(input);
    await this.store.insert(toRecipeOverrideAuditRow(entry));
    return entry;
  }

  /** Hendelses-historikken for én oppskrift, nyeste først. */
  async listByRecipe(recipeId: string): Promise<RecipeOverrideAuditEntry[]> {
    const rows = await this.store.selectByRecipe(recipeId);
    return overrideAuditEntriesForRecipe(rows.map(fromRecipeOverrideAuditRow), recipeId);
  }

  /** Hele audit-loggen, nyeste først. */
  async list(): Promise<RecipeOverrideAuditEntry[]> {
    const rows = await this.store.selectAll();
    return newestFirst(rows.map(fromRecipeOverrideAuditRow));
  }
}
