import type { Metadata } from "next";
import { CaveatBox } from "@etisk-mat/ui";
import { listMyFavorites } from "@/lib/favorites/favorites";
import { loadMyShoppingList } from "@/lib/shopping-list/shopping-list";
import { getAuthenticatedUser, isSupabaseAuthConfigured } from "@/lib/supabase/server";
import { AuthForms } from "./AuthForms";
import { ChangePasswordForm } from "./ChangePasswordForm";
import { DeleteAccount } from "./DeleteAccount";
import { MyFavorites } from "./MyFavorites";
import { MyShoppingList } from "./MyShoppingList";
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
  const favorites = user ? await listMyFavorites() : null;
  const shoppingList = user ? await loadMyShoppingList() : null;
  const { feil, slettet, passordEndret } = await searchParams;

  return (
    <div className="emd-page">
      <div className="emd-pagehead">
        <div>
          <h1 className="emd-h1">Min konto</h1>
          <p className="em-muted" style={{ fontSize: 14, marginTop: 6, maxWidth: 560 }}>
            Logger du inn, følger preferansene dine (lagret utvalg og filtre) deg på tvers av
            enheter. Innstillingene gjør du der de hører hjemme – på «Hva kan jeg lage?» og
            «Oppskrifter».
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
            <div className="em-card em-card--pad" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <p style={{ fontSize: 14.5 }}>
                Du er logget inn som <strong>{user.email}</strong>.
              </p>
              <p className="em-muted" style={{ fontSize: 13 }}>
                Valgene du gjør på «Hva kan jeg lage?» og «Oppskrifter» lagres automatisk på kontoen
                din og følger deg på alle enheter.
              </p>
              <form action={signOut}>
                <button type="submit" className="em-btn em-btn--ghost em-btn--sm">
                  Logg ut
                </button>
              </form>
            </div>

            <ChangePasswordForm />

            {shoppingList !== null ? <MyShoppingList data={shoppingList} /> : null}

            {favorites !== null ? <MyFavorites favorites={favorites} /> : null}

            <DeleteAccount />
          </div>
        ) : (
          <AuthForms />
        )}
      </div>
    </div>
  );
}
