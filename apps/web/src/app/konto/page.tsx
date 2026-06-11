import type { Metadata } from "next";
import { CaveatBox } from "@etisk-mat/ui";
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
  title: "Min konto – Etisk mat",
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
    <div className="emd-page">
      <div className="emd-pagehead">
        <div>
          <h1 className="emd-h1">Min konto</h1>
          <p className="em-muted" style={{ fontSize: 14, marginTop: 6, maxWidth: 560 }}>
            Med en konto kan du vurdere retter, lagre favoritter og sette egne standardvalg for
            filtrering og ingredienser.
          </p>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        {feil === "bekreftelse" ? (
          <CaveatBox warn icon="alert">
            Bekreftelseslenken virket ikke (utløpt eller allerede brukt). Logg inn under, eller be om
            en ny lenke ved å registrere deg på nytt.
          </CaveatBox>
        ) : null}
        {slettet === "1" ? (
          <CaveatBox icon="check">Kontoen din er slettet. Takk for at du prøvde Etisk mat.</CaveatBox>
        ) : null}

        {!configured ? (
          <CaveatBox warn>
            Innlogging er ikke konfigurert i dette miljøet ennå (mangler SUPABASE_URL /
            SUPABASE_ANON_KEY).
          </CaveatBox>
        ) : user ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 18, maxWidth: 760 }}>
            <div className="em-card em-card--pad" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <p style={{ fontSize: 14.5 }}>
                Du er logget inn som <strong>{user.email}</strong>.
              </p>
              <p className="em-muted" style={{ fontSize: 13 }}>
                Favoritter, egne vurderinger og lagrede preferanser kobles på her i neste steg.
              </p>
              <form action={signOut}>
                <button type="submit" className="em-btn em-btn--ghost em-btn--sm">
                  Logg ut
                </button>
              </form>
            </div>

            {preferences ? (
              <div className="em-card em-card--pad">
                <h2 className="em-display" style={{ fontSize: 19 }}>
                  Mine preferanser
                </h2>
                <p className="em-muted" style={{ fontSize: 13, marginTop: 4, marginBottom: 18 }}>
                  Disse brukes i «Hva kan jeg lage?» og som standard i oppskriftslisten.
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
    </div>
  );
}
