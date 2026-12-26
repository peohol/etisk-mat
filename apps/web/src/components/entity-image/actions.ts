"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { EntityImageType } from "@etisk-mat/domain";
import { canonicalIngredientId, resolveIngredientStorageId } from "@/data/ingredient-id-bridge";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  ENTITY_IMAGE_BUCKET,
  getEntityImageRepository,
  loadStoredEntityImage,
} from "@/lib/supabase/entity-image";
import { ENTITY_IMAGE_MAX_UPLOAD_BYTES, sniffImageMimeType } from "@/lib/image-format";

export type EntityImageActionResult = { ok: true } | { ok: false; error: string };

function revalidate(entityType: EntityImageType, slug: string): void {
  revalidatePath(entityType === "recipe" ? `/oppskrifter/${slug}` : `/ingredienser/${slug}`);
}

/** Ingredienser lagres på den ene ingrediens-id-en (#608); oppskrifter på sin egen. */
function canonicalEntityId(entityType: EntityImageType, entityId: string): string {
  return entityType === "ingredient" ? canonicalIngredientId(entityId) : entityId;
}

const DB_UNAVAILABLE = "Databasen er ikke tilgjengelig akkurat nå. Prøv igjen senere.";

/**
 * Lagre (nytt eller erstattet) bilde for en oppskrift/ingrediens (ADR 0150). ADMIN-only.
 * Klienten har allerede beskåret til 3:2 og nedskalert (canvas → JPEG); serveren re-sjekker
 * defensivt (størrelse + magiske byte) og stoler aldri på filnavn/Content-Type. Filen lastes opp
 * til Storage under en NY unik sti først, deretter upsert-es metadata-raden – og den gamle filen
 * ryddes best-effort til slutt (unik sti gjør at CDN-cache aldri viser feil bilde etter bytte).
 * Aktøren (e-post) settes fra økten, aldri fra klienten.
 */
export async function saveEntityImage(formData: FormData): Promise<EntityImageActionResult> {
  await assertAdminAction();

  const entityType = EntityImageType.safeParse(formData.get("entityType"));
  const rawEntityId = String(formData.get("entityId") ?? "").trim();
  const slug = String(formData.get("slug") ?? "").trim();
  const altText = String(formData.get("altText") ?? "")
    .trim()
    .slice(0, 500);
  const width = Number(formData.get("width"));
  const height = Number(formData.get("height"));
  const file = formData.get("file");

  if (!entityType.success || rawEntityId.length === 0 || slug.length === 0) {
    return { ok: false, error: "Noe manglet i forespørselen. Last siden på nytt og prøv igjen." };
  }
  const entityId = canonicalEntityId(entityType.data, rawEntityId);
  // entityId inngår i Storage-stien – lås til tegnsettet fixture-id-er/UUID-er faktisk bruker.
  if (!/^[A-Za-z0-9._-]+$/.test(entityId)) {
    return { ok: false, error: "Noe manglet i forespørselen. Last siden på nytt og prøv igjen." };
  }
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: "Fant ikke noe bilde å laste opp. Velg et bilde først." };
  }
  if (file.size > ENTITY_IMAGE_MAX_UPLOAD_BYTES) {
    return { ok: false, error: "Bildet er for stort. Prøv et mindre bilde." };
  }
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    width > 10_000 ||
    height > 10_000
  ) {
    return { ok: false, error: "Klarte ikke å lese bildets størrelse. Prøv igjen." };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const mimeType = sniffImageMimeType(bytes);
  if (!mimeType) {
    return { ok: false, error: "Filen ser ikke ut som et bilde. Bruk JPEG, PNG eller WebP." };
  }

  const client = createSupabaseAdminClient();
  const repo = getEntityImageRepository();
  if (!client || !repo) return { ok: false, error: DB_UNAVAILABLE };

  // Den gamle raden (om noen) – for opprydding av den gamle filen ETTER vellykket bytte.
  const previous = await loadStoredEntityImage(entityType.data, entityId);

  const extension = mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
  const storagePath = `${entityType.data}/${entityId}/${randomUUID()}.${extension}`;

  const upload = await client.storage
    .from(ENTITY_IMAGE_BUCKET)
    .upload(storagePath, bytes, { contentType: mimeType, upsert: false });
  if (upload.error) {
    return { ok: false, error: "Klarte ikke å lagre bildefilen. Prøv igjen." };
  }

  const user = await getAuthenticatedUser();
  try {
    await repo.upsert({
      entityType: entityType.data,
      entityId,
      storagePath,
      ...(altText.length > 0 ? { altText } : {}),
      width,
      height,
      source: {
        kind: "manual_upload",
        ...(user?.email ? { uploadedBy: user.email } : {}),
      },
    });
  } catch {
    // Metadata-raden feilet → rydd bort den nyopplastede filen så vi ikke lekker foreldreløse filer.
    await client.storage
      .from(ENTITY_IMAGE_BUCKET)
      .remove([storagePath])
      .catch(() => {});
    return { ok: false, error: "Klarte ikke å lagre bildet. Prøv igjen." };
  }

  if (previous && previous.storagePath !== storagePath) {
    // Best-effort: den gamle filen er allerede frakoblet (raden peker på den nye).
    await client.storage
      .from(ENTITY_IMAGE_BUCKET)
      .remove([previous.storagePath])
      .catch(() => {});
  }

  revalidate(entityType.data, slug);
  return { ok: true };
}

/** Fjern bildet for en oppskrift/ingrediens (rad + best-effort fil). ADMIN-only. */
export async function removeEntityImage(input: {
  entityType: string;
  entityId: string;
  slug: string;
}): Promise<EntityImageActionResult> {
  await assertAdminAction();

  const entityType = EntityImageType.safeParse(input.entityType);
  const rawEntityId = input.entityId.trim();
  const slug = input.slug.trim();
  if (!entityType.success || rawEntityId.length === 0 || slug.length === 0) {
    return { ok: false, error: "Noe manglet i forespørselen. Last siden på nytt og prøv igjen." };
  }
  const entityId = canonicalEntityId(entityType.data, rawEntityId);

  const client = createSupabaseAdminClient();
  const repo = getEntityImageRepository();
  if (!client || !repo) return { ok: false, error: DB_UNAVAILABLE };

  const existing = await loadStoredEntityImage(entityType.data, entityId);
  try {
    await repo.delete(entityType.data, entityId);
    // Et eldre bilde kan stå på databasens id; uten dette ville det dukket opp igjen.
    if (entityType.data === "ingredient") {
      await repo.delete(entityType.data, resolveIngredientStorageId(entityId));
    }
  } catch {
    return { ok: false, error: "Klarte ikke å fjerne bildet. Prøv igjen." };
  }
  if (existing) {
    await client.storage
      .from(ENTITY_IMAGE_BUCKET)
      .remove([existing.storagePath])
      .catch(() => {});
  }

  revalidate(entityType.data, slug);
  return { ok: true };
}
