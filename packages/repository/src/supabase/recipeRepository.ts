import { Recipe, type SourceMetadata } from "@etisk-mat/domain";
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
import {
  fromRecipeRow,
  toRecipeIngredientRow,
  toRecipeRow,
  type RecipeRowStore,
} from "./recipeRow";
import { createSupabaseRecipeStore } from "./recipeStore";
import { fromSourceSnapshotRow, type SourceSnapshotRowStore } from "./sourceSnapshotRow";
import { createSupabaseSourceSnapshotStore } from "./sourceSnapshotStore";
import { createSupabaseSourceRecordStore } from "./sourceRecordStore";
import {
  createReferenceChecker,
  createSupabaseIngredientReferenceChecker,
  type IngredientReferenceChecker,
  type ReferenceChecker,
} from "./referenceChecker";
import {
  createSupabaseProvenanceRunReferenceChecker,
  type ProvenanceRunReferenceChecker,
} from "./provenanceRunReferenceChecker";

const DEFAULT_OPTIONS: ProductionRepositoryOptions = {
  context: { environment: "production" },
};

/**
 * Repository for Recipe, backet av `recipes` (+ `recipe_ingredients`).
 *
 * Kontrakt:
 *  - `save`/`upsert` tar `unknown`, validerer mot Zod (inkl. mengdekonsistens på linjer),
 *    håndhever UUID-policy på `id`, `source.id` og hver linjes `ingredientId` før DB.
 *  - Referansesjekk mot det LAGREDE snapshotet: `source.id` må finnes, og dets
 *    `source_record_id` må være `approved` (hvis satt).
 *  - Oppskriftsraden og linjene lagres atomisk (RPC). Kilden rekonstrueres ved lesing.
 *
 * Oppskriftsskårer (`scores`) persisteres IKKE i denne fasen; de håndteres via en egen
 * scores-tabell senere. `scores` settes derfor til [] på lagrede/leste oppskrifter.
 */
export class SupabaseRecipeRepository implements Repository<Recipe> {
  private readonly store: RecipeRowStore;
  private readonly snapshots: SourceSnapshotRowStore;
  private readonly references: ReferenceChecker;
  private readonly ingredients: IngredientReferenceChecker;
  private readonly provenanceRuns: ProvenanceRunReferenceChecker;
  private readonly policy: ProductionRepositoryPolicy;
  private readonly name = "Recipe";

  constructor(
    store: RecipeRowStore,
    snapshots: SourceSnapshotRowStore,
    references: ReferenceChecker,
    ingredients: IngredientReferenceChecker,
    provenanceRuns: ProvenanceRunReferenceChecker,
    options: ProductionRepositoryOptions = DEFAULT_OPTIONS,
  ) {
    this.store = store;
    this.snapshots = snapshots;
    this.references = references;
    this.ingredients = ingredients;
    this.provenanceRuns = provenanceRuns;
    const base =
      options.context.environment === "production" ? DEFAULT_PRODUCTION_POLICY : FIXTURE_POLICY;
    this.policy = { ...base, ...(options.production ?? {}) };
  }

  static fromSupabaseClient(
    client: SupabaseClient,
    options: ProductionRepositoryOptions = DEFAULT_OPTIONS,
  ): SupabaseRecipeRepository {
    const snapshots = createSupabaseSourceSnapshotStore(client);
    const references = createReferenceChecker({
      sourceRecords: createSupabaseSourceRecordStore(client),
      sourceSnapshots: snapshots,
    });
    return new SupabaseRecipeRepository(
      createSupabaseRecipeStore(client),
      snapshots,
      references,
      createSupabaseIngredientReferenceChecker(client),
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

  private validateAndCheck(input: unknown): Recipe {
    const result = validate(Recipe, input);
    if (!result.ok) {
      throw new RepositoryValidationError(this.name, result.issues);
    }
    const recipe = result.data;
    this.assertIdPolicy(recipe.id, "Id");
    // source.id brukes som source_snapshot_id mot en uuid-kolonne.
    this.assertIdPolicy(recipe.source.id, "source.id");
    // ingredientId lagres som uuid i recipe_ingredients.
    for (const line of recipe.ingredients) {
      this.assertIdPolicy(line.ingredientId, "ingredientId");
    }
    if (recipe.provenanceRunId !== undefined) {
      this.assertIdPolicy(recipe.provenanceRunId, "provenanceRunId");
    }
    // scores persisteres ikke i denne fasen.
    return { ...recipe, scores: [] };
  }

  private async checkReferences(recipe: Recipe): Promise<void> {
    // Valider mot det LAGREDE snapshotet, ikke det innebygde source-objektet.
    const snapshotRow = await this.snapshots.selectById(recipe.source.id);
    if (snapshotRow === null) {
      throw new RepositoryError(
        `Source-snapshot "${recipe.source.id}" finnes ikke; lagre snapshotet før oppskriften.`,
      );
    }
    const sourceRecordId = snapshotRow.source_record_id;
    if (
      sourceRecordId !== null &&
      !(await this.references.sourceRecordIsApproved(sourceRecordId))
    ) {
      throw new RepositoryError(
        `Kilde-record "${sourceRecordId}" (fra lagret snapshot) er ikke 'approved'; oppskriften kan ikke lagres.`,
      );
    }
    for (const line of recipe.ingredients) {
      if (!(await this.ingredients.ingredientExists(line.ingredientId))) {
        throw new RepositoryError(
          `Ingrediens "${line.ingredientId}" finnes ikke; oppskriften kan ikke lagres.`,
        );
      }
    }
    if (
      recipe.provenanceRunId !== undefined &&
      !(await this.provenanceRuns.provenanceRunExists(recipe.provenanceRunId))
    ) {
      throw new RepositoryError(
        `ProvenanceRun "${recipe.provenanceRunId}" finnes ikke; oppskriften kan ikke lagres.`,
      );
    }
  }

  private async resolveSource(snapshotId: string): Promise<SourceMetadata> {
    const row = await this.snapshots.selectById(snapshotId);
    if (row === null) {
      throw new RepositoryError(
        `Fant ikke source_snapshot "${snapshotId}" referert av en oppskrift.`,
      );
    }
    return fromSourceSnapshotRow(row);
  }

  async save(input: unknown): Promise<Recipe> {
    const recipe = this.validateAndCheck(input);
    await this.checkReferences(recipe);
    await this.store.insert(toRecipeRow(recipe), recipe.ingredients.map(toRecipeIngredientRow));
    return recipe;
  }

  async upsert(input: unknown): Promise<Recipe> {
    const recipe = this.validateAndCheck(input);
    await this.checkReferences(recipe);
    await this.store.upsert(toRecipeRow(recipe), recipe.ingredients.map(toRecipeIngredientRow));
    return recipe;
  }

  async findById(id: string): Promise<Recipe | null> {
    if (!idMeetsPolicy(id, this.policy)) {
      return null;
    }
    const stored = await this.store.selectById(id);
    if (stored === null) {
      return null;
    }
    const source = await this.resolveSource(stored.row.source_snapshot_id);
    return fromRecipeRow(stored.row, stored.lines, source);
  }

  async getById(id: string): Promise<Recipe> {
    const found = await this.findById(id);
    if (found === null) {
      throw new EntityNotFoundError(this.name, id);
    }
    return found;
  }

  async list(): Promise<Recipe[]> {
    const stored = await this.store.selectAll();
    // Løs opp kildesnapshotene DEDUPET og PARALLELT (én selectById per distinkt snapshot-id), siden
    // list() nå er på web-ens per-forespørsel-lese-sti (ADR 0141): unngå N+1 serielle rundturer der
    // de fleste oppskriftene deler et fåtall snapshots.
    const distinctSnapshotIds = [...new Set(stored.map((entry) => entry.row.source_snapshot_id))];
    const sourceById = new Map<string, SourceMetadata>(
      await Promise.all(
        distinctSnapshotIds.map(async (id) => [id, await this.resolveSource(id)] as const),
      ),
    );
    return stored.map((entry) => {
      const source = sourceById.get(entry.row.source_snapshot_id);
      if (source === undefined) {
        throw new RepositoryError(
          `Fant ikke source_snapshot "${entry.row.source_snapshot_id}" referert av en oppskrift.`,
        );
      }
      return fromRecipeRow(entry.row, entry.lines, source);
    });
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
    throw new RepositoryError("clear() er ikke støttet for SupabaseRecipeRepository.");
  }
}
