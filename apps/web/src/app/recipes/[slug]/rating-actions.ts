"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { UserRating } from "@etisk-mat/domain";
import { createFixtureIdToUuidMapper, SupabaseUserRatingRepository } from "@etisk-mat/repository";
import { recipeViewBySlug } from "@/lib/recipe-data";
import { createSupabaseAuthClient, getAuthenticatedUser } from "@/lib/supabase/server";

export interface RateRecipeState {
  ok?: boolean;
  error?: string;
}

// Samme deterministiske mapping som dev-seeden (ADR 0049): fixture-id → lagrings-UUID.
const mapRecipeId = createFixtureIdToUuidMapper();

/**
 * Avgi eller endre innlogget brukers stemme (1–5 stjerner) på en oppskrift.
 *
 * userId settes ALLTID fra økten (aldri fra klienten), og skrivingen går via auth-klienten slik at
 * RLS (auth.uid() = user_id) håndhever at man kun kan skrive sin egen stemme. Én stemme per
 * (bruker, oppskrift) – en ny erstatter den forrige (DB-upsert, ADR 0043). Oppskriften slås opp på
 * slug i appens egne data, så det kan ikke stemmes på vilkårlige id-er.
 */
export async function rateRecipe(slug: string, stars: number): Promise<RateRecipeState> {
  const view = recipeViewBySlug(slug);
  if (!view) return { error: "Ukjent oppskrift." };
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
    return { error: "Vurderingen må være et helt tall fra 1 til 5 stjerner." };
  }

  const user = await getAuthenticatedUser();
  const client = await createSupabaseAuthClient();
  if (!user || !client) return { error: "Du må være logget inn for å vurdere." };

  const now = new Date().toISOString();
  const parsed = UserRating.safeParse({
    id: randomUUID(),
    recipeId: mapRecipeId(view.id),
    userId: user.id,
    stars,
    createdAt: now,
    updatedAt: now,
    isExampleData: false,
  });
  if (!parsed.success) return { error: "Ugyldig vurdering." };

  try {
    await SupabaseUserRatingRepository.fromSupabaseClient(client).upsert(parsed.data);
  } catch {
    return { error: "Klarte ikke å lagre vurderingen. Prøv igjen." };
  }
  revalidatePath(`/recipes/${slug}`);
  return { ok: true };
}
