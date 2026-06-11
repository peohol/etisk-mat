"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { Favorite, FavoriteKind } from "@etisk-mat/domain";
import { DuplicateEntityError, SupabaseFavoriteRepository } from "@etisk-mat/repository";
import { resolveFavoriteSubject } from "@/lib/favorites/favorites";
import { createSupabaseAuthClient, getAuthenticatedUser } from "@/lib/supabase/server";

export interface FavoriteActionState {
  ok?: boolean;
  /** Tilstanden ETTER handlingen (markert/ikke markert). */
  active?: boolean;
  error?: string;
}

/**
 * Slår favorittmarkering av/på for innlogget bruker. userId settes ALLTID fra økten, skrivingen
 * går via auth-klienten (RLS: auth.uid() = user_id håndhever egne rader), og subjektet slås opp på
 * (kind, slug) i appens egne data – det kan ikke favoriseres vilkårlige id-er.
 */
export async function toggleFavorite(kindInput: string, slug: string): Promise<FavoriteActionState> {
  const kindParsed = FavoriteKind.safeParse(kindInput);
  if (!kindParsed.success) return { error: "Ugyldig favorittype." };
  const kind = kindParsed.data;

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
    if (existing) {
      await repo.delete(existing.id);
      revalidateFavoritePaths(kind, slug);
      return { ok: true, active: false };
    }
    await repo.save(
      Favorite.parse({
        id: randomUUID(),
        userId: user.id,
        kind,
        subjectId: subject.subjectId,
        createdAt: new Date().toISOString(),
      }),
    );
    revalidateFavoritePaths(kind, slug);
    return { ok: true, active: true };
  } catch (error) {
    // To raske klikk kan kappløpe om samme rad: duplikat ved insert = allerede markert.
    if (error instanceof DuplicateEntityError) {
      revalidateFavoritePaths(kind, slug);
      return { ok: true, active: true };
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
  revalidatePath("/konto");
}

function revalidateFavoritePaths(kind: FavoriteKind, slug: string): void {
  revalidatePath(kind === "recipe" ? `/recipes/${slug}` : `/ingredients/${slug}`);
  revalidatePath("/konto");
}
