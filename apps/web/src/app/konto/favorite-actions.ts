"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { Favorite, FavoriteKind } from "@etisk-mat/domain";
import {
  DuplicateEntityError,
  EntityNotFoundError,
  SupabaseFavoriteRepository,
} from "@etisk-mat/repository";
import { resolveFavoriteSubject } from "@/lib/favorites/favorites";
import { createSupabaseAuthClient, getAuthenticatedUser } from "@/lib/supabase/server";

export interface FavoriteActionState {
  ok?: boolean;
  /** Tilstanden ETTER handlingen (markert/ikke markert). */
  active?: boolean;
  error?: string;
}

/**
 * Setter favorittmarkering til ØNSKET tilstand for innlogget bruker. Klienten sender intensjonen
 * (`nextActive`) eksplisitt – ikke «toggle» – slik at et klikk i en utdatert fane aldri gjør det
 * motsatte av det brukeren ser; «allerede i ønsket tilstand» er suksess (idempotent).
 *
 * userId settes ALLTID fra økten, skrivingen går via auth-klienten (RLS: auth.uid() = user_id
 * håndhever egne rader), og subjektet slås opp på (kind, slug) i appens egne data – det kan ikke
 * favoriseres vilkårlige id-er.
 */
export async function setFavorite(
  kindInput: string,
  slug: string,
  nextActive: boolean,
): Promise<FavoriteActionState> {
  const kindParsed = FavoriteKind.safeParse(kindInput);
  if (!kindParsed.success) return { error: "Ugyldig favorittype." };
  const kind = kindParsed.data;
  if (typeof nextActive !== "boolean") return { error: "Ugyldig favorittilstand." };

  const user = await getAuthenticatedUser();
  const client = await createSupabaseAuthClient();
  if (!user || !client) return { error: "Du må være logget inn for å lagre favoritter." };

  const subject = await resolveFavoriteSubject(kind, slug);
  if (!subject) return { error: "Fant ikke det du prøvde å favorisere." };

  const repo = SupabaseFavoriteRepository.fromSupabaseClient(client);
  try {
    const existing = (await repo.listForUser(user.id)).find(
      (favorite) => favorite.kind === kind && favorite.subjectId === subject.subjectId,
    );

    if (nextActive) {
      if (!existing) {
        await repo.save(
          Favorite.parse({
            id: randomUUID(),
            userId: user.id,
            kind,
            subjectId: subject.subjectId,
            createdAt: new Date().toISOString(),
          }),
        );
      }
    } else if (existing) {
      await repo.delete(existing.id);
    }

    revalidateFavoritePaths(kind, slug);
    return { ok: true, active: nextActive };
  } catch (error) {
    // Kappløp med en annen fane/økt: raden kom til/forsvant mellom les og skriv. Begge utfall
    // betyr at ønsket tilstand alt er nådd.
    if (error instanceof DuplicateEntityError && nextActive) {
      revalidateFavoritePaths(kind, slug);
      return { ok: true, active: true };
    }
    if (error instanceof EntityNotFoundError && !nextActive) {
      revalidateFavoritePaths(kind, slug);
      return { ok: true, active: false };
    }
    return { error: "Klarte ikke å lagre favoritten. Prøv igjen." };
  }
}

/**
 * Fjerner én av innlogget brukers favoritter (fra «Mine favoritter»). RLS sikrer egne rader.
 * Brukes som form-action (void-retur); en allerede fjernet favoritt behandles som suksess, og
 * listen oppdateres uansett via revalidatePath.
 */
export async function removeFavorite(favoriteId: string): Promise<void> {
  const user = await getAuthenticatedUser();
  const client = await createSupabaseAuthClient();
  if (!user || !client) return;
  try {
    await SupabaseFavoriteRepository.fromSupabaseClient(client).delete(favoriteId);
  } catch {
    // Raden finnes ikke (lenger) – målet er uansett nådd; listen under revalideres.
  }
  revalidatePath("/favoritter");
}

function revalidateFavoritePaths(kind: FavoriteKind, slug: string): void {
  revalidatePath(kind === "recipe" ? `/oppskrifter/${slug}` : `/ingredienser/${slug}`);
  revalidatePath("/favoritter");
}
