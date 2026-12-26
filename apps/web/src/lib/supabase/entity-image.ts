import { cache } from "react";
import { canonicalizeRows, type EntityImageType, type StoredEntityImage } from "@etisk-mat/domain";
import { SupabaseEntityImageRepository } from "@etisk-mat/repository";
import type { EntityImageView } from "@/lib/image-format";
import { ingredientIdentity } from "@/data/ingredient-id-bridge";
import { createSupabaseAdminClient } from "./admin";

/**
 * Factory + lesehjelpere for entitetsbilder (`EntityImage`, ADR 0150), backet av Supabase via
 * service-role. Metadata bor i `entity_images`; selve filene i Storage-bucketen `entity-images`
 * (offentlig lesing). Returnerer `null`/tom map når Supabase ikke er konfigurert (lokal dev/CI),
 * så sidene degraderer pent til visning uten bilder. Samme mønster som `recipe-override.ts`.
 */
export function getEntityImageRepository(): SupabaseEntityImageRepository | null {
  const client = createSupabaseAdminClient();
  return client ? SupabaseEntityImageRepository.fromSupabaseClient(client) : null;
}

/** Storage-bucketen bildefilene bor i (opprettes av migrasjonen, ADR 0150). */
export const ENTITY_IMAGE_BUCKET = "entity-images";

/**
 * Offentlig URL til en bildefil i bucketen. Bygges fra `SUPABASE_URL` uten nettverkskall
 * (Storage sitt faste sti-mønster for offentlige buckets). Null uten Supabase-konfigurasjon.
 */
export function entityImagePublicUrl(storagePath: string): string | null {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return null;
  return `${url.replace(/\/+$/, "")}/storage/v1/object/public/${ENTITY_IMAGE_BUCKET}/${storagePath}`;
}

/**
 * Alle bilderader, eller en feil når de ikke kan leses. For beslutninger der «ingen bilder» og «vet ikke» må
 * holdes fra hverandre (hva som mangler bilde, og om et bilde blir erstattet).
 */
export async function listEntityImages(): Promise<StoredEntityImage[]> {
  const repo = getEntityImageRepository();
  if (!repo) return [];
  // Ingrediensbilder leses på den ene ingrediens-id-en (#608); oppskrifts-id-er er uberørt.
  return canonicalizeRows(await repo.list(), ingredientIdentity, {
    idOf: (image) => image.entityId,
    withId: (image, entityId) => ({ ...image, entityId }),
    discriminator: (image) => image.entityType,
  });
}

export const entityImageKey = (entityType: EntityImageType, entityId: string) =>
  `${entityType}:${entityId}`;

/**
 * Alle bilderader for én forespørsel, nøklet `entityType:entityId`. Tom map når Supabase mangler
 * eller kallet feiler – kaster aldri. Request-memoisert (`react`-cache): oppskriftssiden og
 * ingredienssiden gjør maks ett DB-kall hver forespørsel.
 */
export const loadAllEntityImages = cache(
  async (): Promise<ReadonlyMap<string, StoredEntityImage>> => {
    try {
      const images = await listEntityImages();
      return new Map(
        images.map((image) => [entityImageKey(image.entityType, image.entityId), image]),
      );
    } catch {
      return new Map();
    }
  },
);

/** Den lagrede bilderaden for én entitet (null uten bilde/Supabase). Brukes av admin-handlingene. */
export async function loadStoredEntityImage(
  entityType: EntityImageType,
  entityId: string,
): Promise<StoredEntityImage | null> {
  const images = await loadAllEntityImages();
  return images.get(entityImageKey(entityType, entityId)) ?? null;
}

/** Visningsklar bildemodell for én entitet (ferdig URL), eller null uten bilde. */
export async function loadEntityImageView(
  entityType: EntityImageType,
  entityId: string,
): Promise<EntityImageView | null> {
  const image = await loadStoredEntityImage(entityType, entityId);
  if (!image) return null;
  const url = entityImagePublicUrl(image.storagePath);
  if (!url) return null;
  return { url, alt: image.altText ?? null, width: image.width, height: image.height };
}

/**
 * Miniatyr-URL for én entitet fra et allerede lastet bildekart (`loadAllEntityImages`) – den samme
 * oppslagslogikken («type:id» → offentlig URL) som gjentas i alle liste-/søkevisninger. Null uten
 * bilde/Supabase.
 */
export function resolveEntityImageUrl(
  images: ReadonlyMap<string, StoredEntityImage>,
  entityType: EntityImageType,
  entityId: string,
): string | null {
  const image = images.get(entityImageKey(entityType, entityId));
  return image ? entityImagePublicUrl(image.storagePath) : null;
}
