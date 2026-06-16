"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { UserRating } from "@etisk-mat/domain";
import { createFixtureIdToUuidMapper, SupabaseUserRatingRepository } from "@etisk-mat/repository";
import { publishedRecipeViewBySlug } from "@/lib/recipe-data";
import { isRecipeSlugVisible, loadRecipeVisibility } from "@/lib/recipe-visibility";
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
  const view = await publishedRecipeViewBySlug(slug);
  if (!view) return { error: "Ukjent oppskrift." };
  // Skjulte/slettede oppskrifter (ADR 0085) skal ikke kunne motta nye vurderinger.
  if (!isRecipeSlugVisible(slug, await loadRecipeVisibility())) {
    return { error: "Denne oppskriften er ikke tilgjengelig lenger." };
  }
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
  revalidatePath(`/oppskrifter/${slug}`);
  return { ok: true };
}

/**
 * Fjern innlogget brukers egen stemme på en oppskrift.
 *
 * Som i {@link rateRecipe} settes userId ALLTID fra økten, og slettingen går via auth-klienten slik
 * at RLS (auth.uid() = user_id) håndhever at man kun kan fjerne sin egen stemme. Sletter atomisk på
 * (user_id, recipe_id). Det er ikke en feil å «fjerne» når det ikke finnes en stemme – resultatet er
 * uansett at brukeren ikke har noen vurdering.
 */
export async function removeRating(slug: string): Promise<RateRecipeState> {
  const view = await publishedRecipeViewBySlug(slug);
  if (!view) return { error: "Ukjent oppskrift." };

  const user = await getAuthenticatedUser();
  const client = await createSupabaseAuthClient();
  if (!user || !client) return { error: "Du må være logget inn for å vurdere." };

  try {
    await SupabaseUserRatingRepository.fromSupabaseClient(client).deleteByUserRecipe(
      user.id,
      mapRecipeId(view.id),
    );
  } catch {
    return { error: "Klarte ikke å fjerne vurderingen. Prøv igjen." };
  }
  revalidatePath(`/oppskrifter/${slug}`);
  return { ok: true };
}
