import { EntityImage, type StoredEntityImage } from "@etisk-mat/domain";
import { validate } from "@etisk-mat/validation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryValidationError } from "../errors";
import {
  fromEntityImageRow,
  toEntityImageRpcPayload,
  type EntityImageRowStore,
} from "./entityImageRow";
import { createSupabaseEntityImageStore } from "./entityImageStore";

/**
 * Repository for `entity_images` (ADR 0150): metadata-raden for ett bilde per oppskrift/ingrediens.
 * Validerer mot `EntityImage`-domeneskjemaet FØR skriving og flater source-unionen ut til RPC-formen.
 * Selve bildefilen (Storage) håndteres av app-laget.
 */
export class SupabaseEntityImageRepository {
  private readonly store: EntityImageRowStore;
  private readonly name = "EntityImage";

  constructor(store: EntityImageRowStore) {
    this.store = store;
  }

  static fromSupabaseClient(client: SupabaseClient): SupabaseEntityImageRepository {
    return new SupabaseEntityImageRepository(createSupabaseEntityImageStore(client));
  }

  async upsert(image: unknown): Promise<EntityImage> {
    const result = validate(EntityImage, image);
    if (!result.ok) {
      throw new RepositoryValidationError(this.name, result.issues);
    }
    await this.store.upsertImage(toEntityImageRpcPayload(result.data));
    return result.data;
  }

  async delete(entityType: string, entityId: string): Promise<void> {
    await this.store.deleteImage(entityType, entityId);
  }

  async list(): Promise<StoredEntityImage[]> {
    const rows = await this.store.selectAll();
    return rows.map(fromEntityImageRow);
  }
}
