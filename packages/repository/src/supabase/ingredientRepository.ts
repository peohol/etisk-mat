import { Ingredient } from "@etisk-mat/domain";
import { validate } from "@etisk-mat/validation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { EntityNotFoundError, RepositoryError, RepositoryValidationError } from "../errors";
import {
  DEFAULT_PRODUCTION_POLICY,
  FIXTURE_POLICY,
  idMeetsPolicy,
  type ProductionRepositoryOptions,
  type ProductionRepositoryPolicy,
} from "../policy";
import type { Repository } from "../types";
import { fromIngredientRow, toIngredientRow, type IngredientRowStore } from "./ingredientRow";
import { createSupabaseIngredientStore } from "./ingredientStore";
import {
  createSupabaseProvenanceRunReferenceChecker,
  type ProvenanceRunReferenceChecker,
} from "./provenanceRunReferenceChecker";
import {
  createSupabaseEvidenceReferenceChecker,
  type EvidenceReferenceChecker,
} from "./referenceChecker";

const DEFAULT_OPTIONS: ProductionRepositoryOptions = {
  context: { environment: "production" },
};

/**
 * Repository for Ingredient, backet av `ingredients` (+ koblingstabellen `ingredient_evidence`).
 *
 * Kontrakt: `save`/`upsert` tar `unknown`, validerer mot Zod (inkl. "publisert krever bevis"),
 * håndhever UUID-policy på `id`, hver `evidenceId` og (hvis satt) `provenanceRunId` (uuid-kolonner)
 * før DB, og returnerer domenetyper. `evidenceIds` lagres/les via koblingstabellen. Referanse-
 * pre-sjekk: hver `evidenceId` må finnes, og (hvis satt) må `provenanceRunId` finnes.
 */
export class SupabaseIngredientRepository implements Repository<Ingredient> {
  private readonly store: IngredientRowStore;
  private readonly evidence: EvidenceReferenceChecker;
  private readonly provenanceRuns: ProvenanceRunReferenceChecker;
  private readonly policy: ProductionRepositoryPolicy;
  private readonly name = "Ingredient";

  constructor(
    store: IngredientRowStore,
    evidence: EvidenceReferenceChecker,
    provenanceRuns: ProvenanceRunReferenceChecker,
    options: ProductionRepositoryOptions = DEFAULT_OPTIONS,
  ) {
    this.store = store;
    this.evidence = evidence;
    this.provenanceRuns = provenanceRuns;
    const base =
      options.context.environment === "production" ? DEFAULT_PRODUCTION_POLICY : FIXTURE_POLICY;
    this.policy = { ...base, ...(options.production ?? {}) };
  }

  static fromSupabaseClient(
    client: SupabaseClient,
    options: ProductionRepositoryOptions = DEFAULT_OPTIONS,
  ): SupabaseIngredientRepository {
    return new SupabaseIngredientRepository(
      createSupabaseIngredientStore(client),
      createSupabaseEvidenceReferenceChecker(client),
      createSupabaseProvenanceRunReferenceChecker(client),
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

  private validateAndCheck(input: unknown): Ingredient {
    const result = validate(Ingredient, input);
    if (!result.ok) {
      throw new RepositoryValidationError(this.name, result.issues);
    }
    const ingredient = result.data;
    this.assertIdPolicy(ingredient.id, "Id");
    // evidenceIds behandles som et sett (duplikater har ingen domeneverdi) og lagres som uuid-er.
    const evidenceIds = [...new Set(ingredient.evidenceIds)];
    for (const evidenceId of evidenceIds) {
      this.assertIdPolicy(evidenceId, "evidenceId");
    }
    if (ingredient.provenanceRunId !== undefined) {
      this.assertIdPolicy(ingredient.provenanceRunId, "provenanceRunId");
    }
    return { ...ingredient, evidenceIds };
  }

  private async checkReferences(ingredient: Ingredient): Promise<void> {
    for (const evidenceId of ingredient.evidenceIds) {
      if (!(await this.evidence.evidenceExists(evidenceId))) {
        throw new RepositoryError(
          `EvidenceItem "${evidenceId}" finnes ikke; ingrediensen kan ikke lagres.`,
        );
      }
    }
    if (
      ingredient.provenanceRunId !== undefined &&
      !(await this.provenanceRuns.provenanceRunExists(ingredient.provenanceRunId))
    ) {
      throw new RepositoryError(
        `ProvenanceRun "${ingredient.provenanceRunId}" finnes ikke; ingrediensen kan ikke lagres.`,
      );
    }
  }

  async save(input: unknown): Promise<Ingredient> {
    const ingredient = this.validateAndCheck(input);
    await this.checkReferences(ingredient);
    await this.store.insert(toIngredientRow(ingredient), ingredient.evidenceIds);
    return ingredient;
  }

  async upsert(input: unknown): Promise<Ingredient> {
    const ingredient = this.validateAndCheck(input);
    await this.checkReferences(ingredient);
    await this.store.upsert(toIngredientRow(ingredient), ingredient.evidenceIds);
    return ingredient;
  }

  async findById(id: string): Promise<Ingredient | null> {
    if (!idMeetsPolicy(id, this.policy)) {
      return null;
    }
    const stored = await this.store.selectById(id);
    return stored === null ? null : fromIngredientRow(stored.row, stored.evidenceIds);
  }

  async getById(id: string): Promise<Ingredient> {
    const found = await this.findById(id);
    if (found === null) {
      throw new EntityNotFoundError(this.name, id);
    }
    return found;
  }

  async list(): Promise<Ingredient[]> {
    const stored = await this.store.selectAll();
    return stored.map((entry) => fromIngredientRow(entry.row, entry.evidenceIds));
  }

  async delete(id: string): Promise<void> {
    if (!idMeetsPolicy(id, this.policy)) {
      throw new EntityNotFoundError(this.name, id);
    }
    const deleted = await this.store.deleteById(id);
    if (!deleted) {
      throw new EntityNotFoundError(this.name, id);
    }
  }

  async clear(): Promise<void> {
    throw new RepositoryError("clear() er ikke støttet for SupabaseIngredientRepository.");
  }
}
