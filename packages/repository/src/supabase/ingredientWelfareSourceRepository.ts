import { IngredientWelfareSource } from "@etisk-mat/domain";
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
  fromIngredientWelfareSourceRow,
  type IngredientWelfareSourceRowStore,
} from "./ingredientWelfareSourceRow";
import { createSupabaseIngredientWelfareSourceStore } from "./ingredientWelfareSourceStore";

const DEFAULT_OPTIONS: ProductionRepositoryOptions = {
  context: { environment: "production" },
};

/**
 * Repository for kildedyr-klassifiseringer (`IngredientWelfareSource`, ADR 0131-speil / ADR 0136/0138),
 * backet av `ingredient_welfare_sources`. Et globalt register med ÉN klassifisering per ingrediens
 * (`ingredientId`).
 *
 * IKKE UUID-policy: `ingredientId` er en korpus-/utkast-id på fixture-form (f.eks. `ing-mvt-cheddar`),
 * aldri UUID. `provenanceRunId` (når satt) sporer til agent-kjøringen og valideres av domeneskjemaet.
 *
 * Kontrakt for `upsert`: validerer mot Zod (`IngredientWelfareSource`) – `sourceAnimal` bundet til
 * `WelfareSourceAnimal`-vokabularet, så et oppdiktet/ikke-rubrikk-dekt dyr avvises (prinsipp 3/9). DB-en
 * har en speilende CHECK som ekstra forsvar.
 */
export class SupabaseIngredientWelfareSourceRepository {
  private readonly store: IngredientWelfareSourceRowStore;
  private readonly policy: ProductionRepositoryPolicy;
  private readonly name = "IngredientWelfareSource";

  constructor(
    store: IngredientWelfareSourceRowStore,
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
  ): SupabaseIngredientWelfareSourceRepository {
    return new SupabaseIngredientWelfareSourceRepository(
      createSupabaseIngredientWelfareSourceStore(client),
      options,
    );
  }

  /** Validerer og lagrer (upsert) ÉN klassifisering. Returnerer den validerte klassifiseringen. */
  async upsert(welfare: unknown): Promise<IngredientWelfareSource> {
    const result = validate(IngredientWelfareSource, welfare);
    if (!result.ok) {
      throw new RepositoryValidationError(this.name, result.issues);
    }
    // `provenanceRunId` er domenets brede `Id` (string().min(1)) og DB-kolonnen er `text` uten FK, så
    // en ikke-UUID som «run-1» ville ellers blitt persistert som om den sporet til en ekte agent-kjøring
    // (Codex P2). Håndhev samme UUID-policy som de øvrige repositoryene når den er satt – agent-CLI-en
    // gir kjøringen en UUID (ADR 0138/0140), så ekte forslag passerer; audit-lenken bevares.
    if (result.data.provenanceRunId !== undefined && !idMeetsPolicy(result.data.provenanceRunId, this.policy)) {
      throw new RepositoryError(
        `provenanceRunId "${result.data.provenanceRunId}" tilfredsstiller ikke lagringspolicyen (produksjon krever UUID).`,
      );
    }
    await this.store.upsertWelfareSource(result.data);
    return result.data;
  }

  /** Sletter ÉN klassifisering (atomisk, no-op hvis den ikke finnes). */
  async delete(ingredientId: string): Promise<void> {
    await this.store.deleteWelfareSource(ingredientId);
  }

  /** Henter alle lagrede klassifiseringer, ordnet etter ingrediens-id. */
  async list(): Promise<IngredientWelfareSource[]> {
    const rows = await this.store.selectAll();
    return rows.map(fromIngredientWelfareSourceRow);
  }
}
