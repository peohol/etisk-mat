import { ProvenanceRun } from "@etisk-mat/domain";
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
  fromProvenanceRunRow,
  toProvenanceRunWrite,
  type ProvenanceRunRowStore,
} from "./provenanceRunRow";
import { createSupabaseProvenanceRunStore } from "./provenanceRunStore";

const DEFAULT_OPTIONS: ProductionRepositoryOptions = {
  context: { environment: "production" },
};

/**
 * Repository for ProvenanceRun, backet av provenance-tabellene.
 *
 * Kontrakt:
 *  - `save`/`upsert` tar `unknown`, validerer mot ProvenanceRun-skjemaet (inkl. invarianter:
 *    succeeded krever outputHash; output lagret krever validated).
 *  - UUID-policy håndheves på `run.id`, hver `step.id`, alle `sourceIds`/`evidenceIds` og
 *    alle `storedEntityIds` (produksjonsentiteter) FØR DB.
 *  - Hele aggregatet (run + steps + outputs + join-rader) lagres ATOMISK via RPC.
 *  - Returnerer domenetype; rekkefølgen på steps bevares.
 */
export class SupabaseProvenanceRunRepository implements Repository<ProvenanceRun> {
  private readonly store: ProvenanceRunRowStore;
  private readonly policy: ProductionRepositoryPolicy;
  private readonly name = "ProvenanceRun";

  constructor(
    store: ProvenanceRunRowStore,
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
  ): SupabaseProvenanceRunRepository {
    return new SupabaseProvenanceRunRepository(createSupabaseProvenanceRunStore(client), options);
  }

  private assertIdPolicy(id: string, label: string): void {
    if (!idMeetsPolicy(id, this.policy)) {
      throw new RepositoryError(
        `${label} "${id}" tilfredsstiller ikke lagringspolicyen (produksjon krever UUID).`,
      );
    }
  }

  private validateAndCheck(input: unknown): ProvenanceRun {
    const result = validate(ProvenanceRun, input);
    if (!result.ok) {
      throw new RepositoryValidationError(this.name, result.issues);
    }
    const run = result.data;
    this.assertIdPolicy(run.id, "Id");
    for (const step of run.steps) {
      this.assertIdPolicy(step.id, "step.id");
      for (const storedId of step.output?.storedEntityIds ?? []) {
        this.assertIdPolicy(storedId, "storedEntityId");
      }
    }
    for (const output of run.outputs) {
      for (const storedId of output.storedEntityIds) {
        this.assertIdPolicy(storedId, "storedEntityId");
      }
    }
    for (const sourceId of run.sourceIds) {
      this.assertIdPolicy(sourceId, "sourceId");
    }
    for (const evidenceId of run.evidenceIds) {
      this.assertIdPolicy(evidenceId, "evidenceId");
    }
    return run;
  }

  async save(input: unknown): Promise<ProvenanceRun> {
    const run = this.validateAndCheck(input);
    await this.store.insert(toProvenanceRunWrite(run));
    return run;
  }

  async upsert(input: unknown): Promise<ProvenanceRun> {
    const run = this.validateAndCheck(input);
    await this.store.upsert(toProvenanceRunWrite(run));
    return run;
  }

  async findById(id: string): Promise<ProvenanceRun | null> {
    if (!idMeetsPolicy(id, this.policy)) {
      return null;
    }
    const data = await this.store.selectById(id);
    return data === null ? null : fromProvenanceRunRow(data);
  }

  async getById(id: string): Promise<ProvenanceRun> {
    const found = await this.findById(id);
    if (found === null) {
      throw new EntityNotFoundError(this.name, id);
    }
    return found;
  }

  async list(): Promise<ProvenanceRun[]> {
    const all = await this.store.selectAll();
    return all.map((data) => fromProvenanceRunRow(data));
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
    throw new RepositoryError("clear() er ikke støttet for SupabaseProvenanceRunRepository.");
  }
}
