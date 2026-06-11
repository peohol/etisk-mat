import type { Metadata } from "next";
import { getAuthenticatedUser, isSupabaseAuthConfigured } from "@/lib/supabase/server";
import { AuthForms } from "./AuthForms";
import { signOut } from "./actions";

export const metadata: Metadata = {
  title: "Min konto – Etisk Mat",
};

// Auth leser cookies per forespørsel – siden kan ikke prerendres statisk.
export const dynamic = "force-dynamic";

export default async function KontoPage() {
  const configured = isSupabaseAuthConfigured();
  const user = configured ? await getAuthenticatedUser() : null;

  return (
    <div className="emd-page space-y-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold">Min konto</h1>
        <p className="text-gray-600">
          Med en konto kan du vurdere retter, lagre favoritter og sette egne standardvalg for
          filtrering og ingredienser.
        </p>
      </header>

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
        </div>
      ) : (
        <AuthForms />
      )}
    </div>
  );
}
