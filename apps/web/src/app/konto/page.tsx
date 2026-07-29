import type { Metadata } from "next";
import { CaveatBox, Icon } from "@etisk-mat/ui";
import { getAuthenticatedUser, isSupabaseAuthConfigured } from "@/lib/supabase/server";
import { ingredientSearchItems, withIngredientImages } from "@/lib/search-data";
import type { PersistedPreferences } from "@/lib/preferences/types";
import { AuthChangeBeacon } from "./AuthChangeBeacon";
import { AuthForms } from "./AuthForms";
import { ChangePasswordForm } from "./ChangePasswordForm";
import { DeleteAccount } from "./DeleteAccount";
import { SubstitutionPreferences } from "./SubstitutionPreferences";
import { loadPreferences } from "./preferences-actions";
import { signOut } from "./actions";

export const metadata: Metadata = {
  title: "Konto – Etisk mat",
};

// Auth leser cookies per forespørsel – siden kan ikke prerendres statisk.
export const dynamic = "force-dynamic";

export default async function KontoPage({
  searchParams,
}: {
  searchParams: Promise<{
    feil?: string;
    slettet?: string;
    passordEndret?: string;
    neste?: string;
  }>;
}) {
  const configured = isSupabaseAuthConfigured();
  const user = configured ? await getAuthenticatedUser() : null;
  const { feil, slettet, passordEndret, neste } = await searchParams;

  // Globale bytteregler lagres i brukerpreferansene (Supabase for innloggede).
  const userPrefs = user ? await loadPreferences() : null;
  // Miniatyrbilder (ADR 0150) på ingrediens-søket i bytteregel-plukkeren – kun når det faktisk vises.
  const searchIngredients = user ? await withIngredientImages(ingredientSearchItems) : ingredientSearchItems;
  const serverInitial: PersistedPreferences | null = userPrefs
    ? {
        pantryIngredientIds: userPrefs.pantryIngredientIds,
        ingredients: userPrefs.ingredients,
        recipeFilters: userPrefs.recipeFilters,
      }
    : null;

  return (
    // Smal, midtstilt side: skjema/kontokort trenger ikke full sidebredde. Vi snevrer inn HELE
    // sida (tittel + kort sammen) så innholdet står symmetrisk midt på siden, ikke mot venstre.
    // 576 = ~520px innhold + sidens vannrette padding (border-box).
    <div className="emd-page" style={{ maxWidth: 576 }}>
      {/* Varsler AppShell ved inn-/utlogging, så «Admin»-menyvalget oppdateres uten full nylasting.
          Ligger utenfor det betingede innholdet under, så instansen består når økten endres. */}
      <AuthChangeBeacon signedIn={Boolean(user)} />
      <div className="emd-pagehead">
        <div>
          <h1 className="emd-h1">
            <Icon name="user" size={26} />
            Konto
          </h1>
          <p className="em-muted" style={{ fontSize: 14, marginTop: 6, maxWidth: 560 }}>
            Favoritter, handleliste og preferanser lagres på kontoen din og følger deg på alle
            enheter.
          </p>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        {feil === "bekreftelse" ? (
          <CaveatBox warn icon="alert">
            Bekreftelseslenken virket ikke (utløpt eller allerede brukt). Logg inn under, eller be
            om en ny lenke ved å registrere deg på nytt.
          </CaveatBox>
        ) : null}
        {slettet === "1" ? (
          <CaveatBox icon="check">
            Kontoen din er slettet. Takk for at du prøvde Etisk mat.
          </CaveatBox>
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
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div
              className="em-card em-card--pad"
              style={{ display: "flex", flexDirection: "column", gap: 12 }}
            >
              <p style={{ fontSize: 14.5 }}>
                Du er logget inn som <strong>{user.email}</strong>.
              </p>
              <form action={signOut}>
                <button type="submit" className="em-btn em-btn--ghost em-btn--sm">
                  Logg ut
                </button>
              </form>
            </div>

            <SubstitutionPreferences
              isLoggedIn
              serverInitial={serverInitial}
              ingredients={searchIngredients}
            />

            <ChangePasswordForm />

            <DeleteAccount />
          </div>
        ) : (
          <AuthForms next={neste} />
        )}
      </div>
    </div>
  );
}
