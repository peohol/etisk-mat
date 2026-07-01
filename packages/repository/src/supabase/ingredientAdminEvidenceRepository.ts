import { EvidenceItem } from "@etisk-mat/domain";
import { validate } from "@etisk-mat/validation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError, RepositoryValidationError } from "../errors";
import {
  createSupabaseIngredientAdminEvidenceStore,
  type IngredientAdminEvidenceRowStore,
} from "./ingredientAdminEvidenceStore";

/**
 * Repository for admin-godkjente, kildebelagte bevis (`EvidenceItem`, ADR 0113/0147), backet av
 * `ingredient_admin_evidence`. Lest LIVE og union-et inn i skåringen ved siden av de kuraterte
 * datasettene, så et godkjent «fyll hull»-forslag teller uten deploy/commit.
 *
 * Kontrakt for `replaceFor`: hvert bevis valideres mot Zod (`EvidenceItem`) FØR skriving, og må gjelde
 * ingrediensen + dimensjonen vi godkjenner for (subjectType `ingredient`, riktig subjectId/dimension) –
 * så en feilkoblet rad avvises deterministisk (prinsipp 3/9). Selve tallet er alltid deterministisk
 * hentet av kode mot en godkjent kilde; repositoryet lagrer bare det validerte beviset.
 */
export class SupabaseIngredientAdminEvidenceRepository {
  private readonly store: IngredientAdminEvidenceRowStore;
  private readonly name = "IngredientAdminEvidence";

  constructor(store: IngredientAdminEvidenceRowStore) {
    this.store = store;
  }

  static fromSupabaseClient(client: SupabaseClient): SupabaseIngredientAdminEvidenceRepository {
    return new SupabaseIngredientAdminEvidenceRepository(
      createSupabaseIngredientAdminEvidenceStore(client),
    );
  }

  /**
   * Bytter ut HELE bevis-settet for én ingrediens + dimensjon (atomisk). Validerer hvert bevis, og at
   * det er bundet til ingrediensen/dimensjonen. Et tomt sett fjerner dimensjonens admin-bevis.
   */
  async replaceFor(
    subjectId: string,
    dimension: string,
    items: readonly unknown[],
  ): Promise<EvidenceItem[]> {
    const validated: EvidenceItem[] = [];
    for (const raw of items) {
      const result = validate(EvidenceItem, raw);
      if (!result.ok) {
        throw new RepositoryValidationError(this.name, result.issues);
      }
      const item = result.data;
      if (item.subjectType !== "ingredient" || item.subjectId !== subjectId) {
        throw new RepositoryError(
          `Bevis "${item.id}" gjelder ikke ingrediensen "${subjectId}" (subjectType/subjectId).`,
        );
      }
      if (item.dimension !== dimension) {
        throw new RepositoryError(
          `Bevis "${item.id}" gjelder dimensjonen "${item.dimension}", men vi godkjenner "${dimension}".`,
        );
      }
      validated.push(item);
    }
    await this.store.replaceForSubjectDimension(subjectId, dimension, validated);
    return validated;
  }

  /** Fjerner alle admin-bevis for én ingrediens + dimensjon (angre en godkjenning). */
  async deleteFor(subjectId: string, dimension: string): Promise<void> {
    await this.store.deleteForSubjectDimension(subjectId, dimension);
  }

  /** Henter alle lagrede admin-bevis, validert mot `EvidenceItem`. Ugyldige rader hoppes trygt over. */
  async list(): Promise<EvidenceItem[]> {
    const rows = await this.store.selectAll();
    const items: EvidenceItem[] = [];
    for (const row of rows) {
      const result = validate(EvidenceItem, row.evidence);
      if (result.ok) items.push(result.data);
    }
    return items;
  }
}
