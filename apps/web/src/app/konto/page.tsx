import type { Metadata } from "next";
import { getAuthenticatedUser, isSupabaseAuthConfigured } from "@/lib/supabase/server";
import { AuthForms } from "./AuthForms";
import { DeleteAccount } from "./DeleteAccount";
import { signOut } from "./actions";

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
  const { feil, slettet } = await searchParams;

  return (
    <div className="emd-page space-y-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold">Min konto</h1>
        <p className="text-gray-600">
          Logger du inn, følger preferansene dine (lagret utvalg og filtre) deg på tvers av enheter.
          Innstillingene gjør du der de hører hjemme – på «Hva kan jeg lage?» og «Oppskrifter».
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
          <form action={signOut}>
            <button type="submit" className="em-btn">
              Logg ut
            </button>
          </form>
          <DeleteAccount />
        </div>
      ) : (
        <AuthForms />
      )}
    </div>
  );
}
