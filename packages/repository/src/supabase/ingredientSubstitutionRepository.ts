import { IngredientSubstitution } from "@etisk-mat/domain";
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
  fromIngredientSubstitutionRow,
  type IngredientSubstitutionRowStore,
} from "./ingredientSubstitutionRow";
import { createSupabaseIngredientSubstitutionStore } from "./ingredientSubstitutionStore";

const DEFAULT_OPTIONS: ProductionRepositoryOptions = {
  context: { environment: "production" },
};

/**
 * Repository for oppskrift-scopede ingrediens-substitusjoner (`IngredientSubstitution[]`), backet av
 * `ingredient_substitutions` (ADR 0124).
 *
 * Substitusjoner er en per-oppskrift-SAMLING (nøkkel `recipe_id`), ikke en frittstående entitet, så
 * dette er et fokusert aggregat-repository (speiler `SupabaseRecipeStepRepository`). `Recipe`-
 * kontrakten er urørt.
 *
 * Kontrakt for `replaceForRecipe`:
 *  - Validerer hver substitusjon mot Zod (`IngredientSubstitution`).
 *  - Håndhever UUID-policy på `recipeId` (og `id`/`provenanceRunId` hvis satt).
 *  - Krever at alle substitusjonene tilhører den oppgitte oppskriften (`recipeId`).
 *  - Krever unik `id` per substitusjon.
 *  - Rask pre-sjekk at hver `recipeIngredientPosition` finnes (fail-fast/tydelig feil). AUTORITATIV:
 *    `replace_ingredient_substitutions`-RPC-en VALIDERER referansene OG låser ingredienslinjene (FOR
 *    SHARE) i SAMME transaksjon som skrivingen, så verken en TOCTOU-race eller en service-role-kaller
 *    som omgår denne pre-sjekken kan lagre substitusjoner mot ikke-eksisterende linjer.
 *  - Skriver atomisk via `replace_ingredient_substitutions` (slett + sett inn hele settet).
 */
export class SupabaseIngredientSubstitutionRepository {
  private readonly store: IngredientSubstitutionRowStore;
  private readonly policy: ProductionRepositoryPolicy;
  private readonly name = "IngredientSubstitution";

  constructor(
    store: IngredientSubstitutionRowStore,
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
  ): SupabaseIngredientSubstitutionRepository {
    return new SupabaseIngredientSubstitutionRepository(
      createSupabaseIngredientSubstitutionStore(client),
      options,
    );
  }

  private assertIdPolicy(id: string, label: string): void {
    if (!idMeetsPolicy(id, this.policy)) {
      throw new RepositoryError(
        `${label} "${id}" tilfredsstiller ikke lagringspolicyen (produksjon krever UUID).`,
      );
    }
  }

  /**
   * Validerer, pre-sjekker og erstatter ALLE substitusjoner for en oppskrift. Returnerer de
   * validerte substitusjonene.
   */
  async replaceForRecipe(
    recipeId: string,
    substitutions: unknown[],
  ): Promise<IngredientSubstitution[]> {
    this.assertIdPolicy(recipeId, "recipeId");

    const validated: IngredientSubstitution[] = [];
    const seenIds = new Set<string>();
    for (const raw of substitutions) {
      const result = validate(IngredientSubstitution, raw);
      if (!result.ok) {
        throw new RepositoryValidationError(this.name, result.issues);
      }
      const substitution = result.data;
      if (substitution.recipeId !== recipeId) {
        throw new RepositoryError(
          `Substitusjon "${substitution.id}" har recipeId "${substitution.recipeId}", men forventet "${recipeId}".`,
        );
      }
      this.assertIdPolicy(substitution.id, "id");
      if (substitution.provenanceRunId !== undefined) {
        this.assertIdPolicy(substitution.provenanceRunId, "provenanceRunId");
      }
      if (seenIds.has(substitution.id)) {
        throw new RepositoryError(`Duplisert substitusjons-id (${substitution.id}).`);
      }
      seenIds.add(substitution.id);
      validated.push(substitution);
    }

    // Rask pre-sjekk for tydelig feilmelding/fail-fast. AUTORITATIV integritet håndheves
    // transaksjonelt i `replace_ingredient_substitutions`-RPC-en (validerer + låser linjene i samme
    // transaksjon), så den dekker også service-role-kallere som omgår denne pre-sjekken.
    if (validated.length > 0) {
      const positions = new Set(await this.store.selectIngredientPositions(recipeId));
      for (const substitution of validated) {
        if (!positions.has(substitution.recipeIngredientPosition)) {
          throw new RepositoryError(
            `Substitusjon "${substitution.id}" refererer ingredienslinje ${substitution.recipeIngredientPosition} som ikke finnes i oppskriften "${recipeId}".`,
          );
        }
      }
    }

    await this.store.replaceSubstitutions(recipeId, validated);
    return validated;
  }

  /**
   * Legger til ÉN substitusjon for en oppskrift (samtidighetstrygt append – ikke les-endre-skriv, så to
   * samtidige innlegg ikke overskriver hverandre). Validerer mot Zod, håndhever UUID-policy og at
   * substitusjonen tilhører oppskriften; linjeposisjonen valideres autoritativt i RPC-en.
   */
  async addForRecipe(recipeId: string, substitution: unknown): Promise<IngredientSubstitution> {
    this.assertIdPolicy(recipeId, "recipeId");
    const result = validate(IngredientSubstitution, substitution);
    if (!result.ok) {
      throw new RepositoryValidationError(this.name, result.issues);
    }
    const validated = result.data;
    if (validated.recipeId !== recipeId) {
      throw new RepositoryError(
        `Substitusjon "${validated.id}" har recipeId "${validated.recipeId}", men forventet "${recipeId}".`,
      );
    }
    this.assertIdPolicy(validated.id, "id");
    if (validated.provenanceRunId !== undefined) {
      this.assertIdPolicy(validated.provenanceRunId, "provenanceRunId");
    }
    await this.store.addSubstitution(recipeId, validated);
    return validated;
  }

  /**
   * Sletter ÉN substitusjon atomisk (enkeltrad-DELETE på id + recipeId) – samtidighetstrygt, i
   * motsetning til les-endre-skriv. No-op hvis raden ikke finnes.
   */
  async deleteForRecipe(recipeId: string, substitutionId: string): Promise<void> {
    this.assertIdPolicy(recipeId, "recipeId");
    this.assertIdPolicy(substitutionId, "id");
    await this.store.deleteSubstitution(recipeId, substitutionId);
  }

  /** Henter de lagrede substitusjonene for en oppskrift, ordnet etter linjeposisjon. */
  async listByRecipe(recipeId: string): Promise<IngredientSubstitution[]> {
    this.assertIdPolicy(recipeId, "recipeId");
    const rows = await this.store.selectByRecipeId(recipeId);
    return rows.map(fromIngredientSubstitutionRow);
  }
}
