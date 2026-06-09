import { RecipeStep } from "@etisk-mat/domain";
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
import { fromRecipeStepRow, type RecipeStepRowStore } from "./recipeStepRow";
import { createSupabaseRecipeStepStore } from "./recipeStepStore";

const DEFAULT_OPTIONS: ProductionRepositoryOptions = {
  context: { environment: "production" },
};

/**
 * Repository for veiledede steg (`RecipeStep[]`), backet av `recipe_steps` (ADR 0027).
 *
 * Steg er en per-oppskrift-SAMLING (nøkkel `recipe_id`), ikke en frittstående entitet, så dette er
 * et fokusert aggregat-repository (ikke `Repository<RecipeStep>`). `Recipe`-kontrakten er urørt.
 *
 * Kontrakt for `replaceForRecipe`:
 *  - Validerer hvert steg mot Zod (`RecipeStep`).
 *  - Håndhever UUID-policy på `recipeId` (og `provenanceRunId` hvis satt).
 *  - Krever unik `order` per steg.
 *  - Rask pre-sjekk at hver `ingredientRefs.recipeIngredientPosition` finnes (fail-fast/tydelig feil).
 *    AUTORITATIV: `replace_recipe_steps`-RPC-en validerer referansene OG låser ingredienslinjene
 *    (FOR SHARE) i SAMME transaksjon som skrivingen, så en samtidig redigering ikke gir dinglende
 *    referanser (kan ikke være FK siden refs ligger i `jsonb`).
 *  - Skriver atomisk via `replace_recipe_steps` (slett + sett inn alle stegene).
 */
export class SupabaseRecipeStepRepository {
  private readonly store: RecipeStepRowStore;
  private readonly policy: ProductionRepositoryPolicy;
  private readonly name = "RecipeStep";

  constructor(store: RecipeStepRowStore, options: ProductionRepositoryOptions = DEFAULT_OPTIONS) {
    this.store = store;
    const base =
      options.context.environment === "production" ? DEFAULT_PRODUCTION_POLICY : FIXTURE_POLICY;
    this.policy = { ...base, ...(options.production ?? {}) };
  }

  static fromSupabaseClient(
    client: SupabaseClient,
    options: ProductionRepositoryOptions = DEFAULT_OPTIONS,
  ): SupabaseRecipeStepRepository {
    return new SupabaseRecipeStepRepository(createSupabaseRecipeStepStore(client), options);
  }

  private assertIdPolicy(id: string, label: string): void {
    if (!idMeetsPolicy(id, this.policy)) {
      throw new RepositoryError(
        `${label} "${id}" tilfredsstiller ikke lagringspolicyen (produksjon krever UUID).`,
      );
    }
  }

  /** Validerer, pre-sjekker og erstatter ALLE steg for en oppskrift. Returnerer de validerte stegene. */
  async replaceForRecipe(
    recipeId: string,
    steps: unknown[],
    provenanceRunId?: string,
  ): Promise<RecipeStep[]> {
    this.assertIdPolicy(recipeId, "recipeId");
    if (provenanceRunId !== undefined) {
      this.assertIdPolicy(provenanceRunId, "provenanceRunId");
    }

    const validated: RecipeStep[] = [];
    const seenOrders = new Set<number>();
    for (const raw of steps) {
      const result = validate(RecipeStep, raw);
      if (!result.ok) {
        throw new RepositoryValidationError(this.name, result.issues);
      }
      if (seenOrders.has(result.data.order)) {
        throw new RepositoryError(`Duplisert steg-rekkefølge (order=${result.data.order}).`);
      }
      seenOrders.add(result.data.order);
      validated.push(result.data);
    }

    // Rask pre-sjekk for tydelig feilmelding/fail-fast. AUTORITATIV integritet håndheves
    // transaksjonelt i `replace_recipe_steps`-RPC-en (validerer + låser linjene FOR SHARE i samme
    // transaksjon som skrivingen), så en samtidig redigering ikke gir dinglende referanser.
    const referenced = validated.some((step) => step.ingredientRefs.length > 0);
    if (referenced) {
      const positions = new Set(await this.store.selectIngredientPositions(recipeId));
      for (const step of validated) {
        for (const ref of step.ingredientRefs) {
          if (!positions.has(ref.recipeIngredientPosition)) {
            throw new RepositoryError(
              `Steg "${step.id}" refererer ingredienslinje ${ref.recipeIngredientPosition} som ikke finnes i oppskriften "${recipeId}".`,
            );
          }
        }
      }
    }

    await this.store.replaceSteps(recipeId, validated, provenanceRunId ?? null);
    return validated;
  }

  /** Henter de lagrede stegene for en oppskrift, ordnet etter `order`. */
  async listByRecipe(recipeId: string): Promise<RecipeStep[]> {
    this.assertIdPolicy(recipeId, "recipeId");
    const rows = await this.store.selectByRecipeId(recipeId);
    return rows.map(fromRecipeStepRow);
  }
}
