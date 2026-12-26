// Server-only live-lesing av de PUBLISERTE oppskriftene fra Supabase (ADR 0141, steg 2 – del B).
//
// Oppskriftene leses via `SupabaseRecipeRepository` (service-role, omgår RLS) og id-ene brokeres
// tilbake til fixture-id-er (`recipe-id-bridge.ts`) så overlegg/substitusjoner/vurderinger fortsatt
// matcher. Returnerer null bare når Supabase ikke er konfigurert (lokalt og i CI) – kaller viser da
// oppskriftene fra filene. Feiler lesingen, kastes `CatalogueUnavailableError`: filene inneholder også
// oppskrifter som ikke er gjort synlige, så de er ikke en trygg reserve (#721).
//
// Funksjonen er IKKE selv `react`-cachet: den kalles via den request-cachede seamen
// `loadPublishedPipelineData()`, så den kjører maks én gang per forespørsel.

import type { Recipe } from "@etisk-mat/domain";
import { SupabaseRecipeRepository } from "@etisk-mat/repository";
import { createSupabaseAdminClient } from "./admin";
import { assertDatabaseOptional, CatalogueUnavailableError } from "./catalogue-unavailable";
import { bridgeDbRecipes } from "./recipe-id-bridge";

export async function loadLivePublishedRecipes(
  ingredientDraftIds: readonly string[],
): Promise<Recipe[] | null> {
  if (typeof window !== "undefined") {
    throw new Error("loadLivePublishedRecipes er kun server-side (service-role).");
  }
  const client = createSupabaseAdminClient();
  if (!client) {
    assertDatabaseOptional();
    return null;
  }
  try {
    const all = await SupabaseRecipeRepository.fromSupabaseClient(client).list();
    const published = all.filter((recipe) => recipe.status === "published");
    const { recipes, unverified, unmappedIngredientIds } = bridgeDbRecipes(
      published,
      ingredientDraftIds,
    );
    if (unverified.length > 0) {
      // Aldri stille: en oppskrift uten verifisert fixture-id vises fortsatt, men overleggene dens
      // matcher kanskje ikke. Logg KUN server-side (kan inneholde interne id-er).
      console.warn(
        `Live DB-oppskrifter: ${unverified.length} uten verifisert fixture-id (overlegg kan mangle): ` +
          unverified.map((entry) => `${entry.slug} (${entry.reason})`).join(", "),
      );
    }
    if (unmappedIngredientIds.length > 0) {
      // Aldri stille: en ingrediens-UUID uten fixture-id betyr at bevis (næring/miljø/pris/velferd)
      // ikke løses for linjen. Logg KUN server-side.
      console.warn(
        `Live DB-oppskrifter: ${unmappedIngredientIds.length} ingrediens-id-er uten fixture-mapping ` +
          `(bevis løses ikke): ${unmappedIngredientIds.join(", ")}`,
      );
    }
    return recipes;
  } catch (error) {
    console.error("Feil ved live-lesing av publiserte oppskrifter fra Supabase:", error);
    throw new CatalogueUnavailableError(error);
  }
}
