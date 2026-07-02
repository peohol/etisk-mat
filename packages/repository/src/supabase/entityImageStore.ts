import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError } from "../errors";
import type { EntityImageRow, EntityImageRowStore } from "./entityImageRow";

const ENTITY_IMAGES = "entity_images";

/**
 * Supabase-adapter for `entity_images` (ADR 0150).
 *
 * Skriving går via de atomiske RPC-ene `upsert_entity_image` / `delete_entity_image` (service_role).
 * Lesing henter alle bilderader, nyeste først. Selve bildefilene bor i Storage-bucketen
 * `entity-images` og håndteres av app-laget – dette laget rører kun metadata-radene.
 */
export function createSupabaseEntityImageStore(client: SupabaseClient): EntityImageRowStore {
  return {
    async upsertImage(image: unknown): Promise<void> {
      const { error } = await client.rpc("upsert_entity_image", { image });
      if (error) {
        throw new RepositoryError(`Supabase upsert_entity_image feilet: ${error.message}`);
      }
    },

    async deleteImage(entityType: string, entityId: string): Promise<void> {
      const { error } = await client.rpc("delete_entity_image", {
        p_entity_type: entityType,
        p_entity_id: entityId,
      });
      if (error) {
        throw new RepositoryError(`Supabase delete_entity_image feilet: ${error.message}`);
      }
    },

    async selectAll(): Promise<EntityImageRow[]> {
      const { data, error } = await client
        .from(ENTITY_IMAGES)
        .select("*")
        .order("updated_at", { ascending: false });
      if (error) {
        throw new RepositoryError(`Supabase select (entity_images) feilet: ${error.message}`);
      }
      return (data ?? []) as EntityImageRow[];
    },
  };
}
