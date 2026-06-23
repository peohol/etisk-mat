import type { Metadata } from "next";
import Link from "next/link";
import { CaveatBox, Icon } from "@etisk-mat/ui";
import { getAuthenticatedUser, isSupabaseAuthConfigured } from "@/lib/supabase/server";
import { ingredientSearchItems } from "@/lib/search-data";
import type { PersistedPreferences } from "@/lib/preferences/types";
import { AllergenPreferences } from "./AllergenPreferences";
import { AuthForms } from "./AuthForms";
import { ChangePasswordForm } from "./ChangePasswordForm";
import { DeleteAccount } from "./DeleteAccount";
import { loadPreferences } from "./preferences-actions";
import { signOut } from "./actions";

export const metadata: Metadata = {
  title: "Min konto – Etisk mat",
};

// Auth leser cookies per forespørsel – siden kan ikke prerendres statisk.
export const dynamic = "force-dynamic";

export default async function KontoPage({
  searchParams,
}: {
  searchParams: Promise<{ feil?: string; slettet?: string; passordEndret?: string }>;
}) {
  const configured = isSupabaseAuthConfigured();
  const user = configured ? await getAuthenticatedUser() : null;
  const { feil, slettet, passordEndret } = await searchParams;

  // Allergen-/ingrediensvalg lagres i brukerpreferansene (Supabase for innloggede).
  const userPrefs = user ? await loadPreferences() : null;
  const serverInitial: PersistedPreferences | null = userPrefs
    ? {
        pantryIngredientIds: userPrefs.pantryIngredientIds,
        ingredients: userPrefs.ingredients,
        recipeFilters: userPrefs.recipeFilters,
      }
    : null;

  return (
    <div className="emd-page">
      <div className="emd-pagehead">
        <div>
          <h1 className="emd-h1">
            <Icon name="user" size={26} />
            Min konto
          </h1>
          <p className="em-muted" style={{ fontSize: 14, marginTop: 6, maxWidth: 560 }}>
            Logg inn for å lagre favoritter, handleliste og preferanser – så følger de deg på alle
            enheter.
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
        {passordEndret === "1" ? (
          <CaveatBox icon="check">Passordet er endret, og du er logget inn.</CaveatBox>
        ) : null}

        {!configured ? (
          <CaveatBox warn>
            Innlogging er ikke konfigurert i dette miljøet ennå (mangler SUPABASE_URL /
            SUPABASE_ANON_KEY).
          </CaveatBox>
        ) : user ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 18, maxWidth: 760 }}>
            <div className="em-card em-card--pad" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <p style={{ fontSize: 14.5 }}>
                Du er logget inn som <strong>{user.email}</strong>.
              </p>
              <p className="em-muted" style={{ fontSize: 13 }}>
                Handlelista og favorittene dine har egne sider:
              </p>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <Link href="/handleliste" className="em-btn em-btn--ghost em-btn--sm">
                  <Icon name="list" size={15} /> Handleliste
                </Link>
                <Link href="/favoritter" className="em-btn em-btn--ghost em-btn--sm">
                  <Icon name="heart" size={15} /> Favoritter
                </Link>
              </div>
              <form action={signOut}>
                <button type="submit" className="em-btn em-btn--ghost em-btn--sm">
                  Logg ut
                </button>
              </form>
            </div>

            <AllergenPreferences
              isLoggedIn
              serverInitial={serverInitial}
              ingredients={ingredientSearchItems}
            />

            <ChangePasswordForm />

            <DeleteAccount />
          </div>
        ) : (
          <AuthForms />
        )}
      </div>
    </div>
  );
}
