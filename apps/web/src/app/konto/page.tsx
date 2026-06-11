import type { Metadata } from "next";
import { getAuthenticatedUser, isSupabaseAuthConfigured } from "@/lib/supabase/server";
import { recipeViews } from "@/lib/recipe-data";
import { ingredients } from "@/data/ingredients";
import { AuthForms } from "./AuthForms";
import { DeleteAccount } from "./DeleteAccount";
import { PreferenceForm, type PrefIngredient } from "./PreferenceForm";
import { loadPreferences } from "./preferences-actions";
import { signOut } from "./actions";

/** Ingredienser som faktisk brukes i oppskriftene (de matchingen/forslagene kan dekke). */
function selectablePrefIngredients(): PrefIngredient[] {
  const usedIds = new Set(
    recipeViews.flatMap((recipe) => recipe.ingredients.map((line) => line.ingredientId)),
  );
  return ingredients
    .filter((ingredient) => usedIds.has(ingredient.id))
    .map((ingredient) => ({
      id: ingredient.id,
      name: ingredient.canonicalName,
      category: ingredient.category,
    }));
}

export const metadata: Metadata = {
  title: "Min konto – Etisk Mat",
};

// Auth leser cookies per forespørsel – siden kan ikke prerendres statisk.
export const dynamic = "force-dynamic";

export default async function KontoPage({
  searchParams,
}: {
  searchParams: Promise<{ feil?: string; slettet?: string }>;
}) {
  const configured = isSupabaseAuthConfigured();
  const user = configured ? await getAuthenticatedUser() : null;
  const preferences = user ? await loadPreferences() : null;
  const { feil, slettet } = await searchParams;

  return (
    <div className="emd-page space-y-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold">Min konto</h1>
        <p className="text-gray-600">
          Med en konto kan du vurdere retter, lagre favoritter og sette egne standardvalg for
          filtrering og ingredienser.
        </p>
      </header>

      {feil === "bekreftelse" ? (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          Bekreftelseslenken virket ikke (utløpt eller allerede brukt). Logg inn under, eller be om en
          ny lenke ved å registrere deg på nytt.
        </div>
      ) : null}
      {slettet === "1" ? (
        <div className="rounded-lg border border-green-300 bg-green-50 p-4 text-sm text-green-900">
          Kontoen din er slettet. Takk for at du prøvde Etisk Mat.
        </div>
      ) : null}

      {!configured ? (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          Innlogging er ikke konfigurert i dette miljøet ennå (mangler SUPABASE_URL /
          SUPABASE_ANON_KEY).
        </div>
      ) : user ? (
        <div className="space-y-4">
          <p>
            Du er logget inn som <strong>{user.email}</strong>.
          </p>
          <p className="text-sm text-gray-600">
            Favoritter, egne vurderinger og lagrede preferanser kobles på her i neste steg.
          </p>
          <form action={signOut}>
            <button type="submit" className="em-btn">
              Logg ut
            </button>
          </form>

          {preferences ? (
            <div className="rounded-lg border border-gray-200 p-4">
              <h2 className="mb-1 text-xl font-semibold">Mine preferanser</h2>
              <p className="mb-4 text-sm text-gray-600">
                Disse brukes i «hva kan jeg lage» og som standard i oppskriftslisten.
              </p>
              <PreferenceForm ingredients={selectablePrefIngredients()} initial={preferences} />
            </div>
          ) : null}

          <DeleteAccount />
        </div>
      ) : (
        <AuthForms />
      )}
    </div>
  );
}
