import type { Metadata } from "next";
import { Icon } from "@etisk-mat/ui";
import { listMyFavorites } from "@/lib/favorites/favorites";
import { getAuthenticatedUser, isSupabaseAuthConfigured } from "@/lib/supabase/server";
import { MyFavorites } from "@/app/konto/MyFavorites";
import { LoginGate } from "@/components/LoginGate";

export const metadata: Metadata = {
  title: "Favoritter – Etisk mat",
};

// Leser innlogget bruker (cookies) per forespørsel – kan ikke prerendres statisk.
export const dynamic = "force-dynamic";

export default async function FavoritterPage() {
  const user = isSupabaseAuthConfigured() ? await getAuthenticatedUser() : null;
  const favorites = user ? await listMyFavorites() : null;

  return (
    // Smal, midtstilt side: listene er smale av natur, så vi snevrer inn hele sida (tittel + kort)
    // slik at innholdet står symmetrisk midt på siden i stedet for å henge mot venstre.
    // 656 = ~600px innhold + sidens vannrette padding (border-box).
    <div className="emd-page lx-page lx-page--lists" style={{ maxWidth: 656 }}>
      <div className="emd-pagehead">
        <div>
          <h1 className="emd-h1">
            <Icon name="favorite" size={26} />
            Favoritter
          </h1>
          <p className="em-muted" style={{ fontSize: 14, marginTop: 6, maxWidth: 560 }}>
            Oppskrifter og ingredienser du har lagret som favoritt, samlet på ett sted.
          </p>
        </div>
      </div>

      {user ? (
        favorites ? (
          <MyFavorites favorites={favorites} />
        ) : (
          <p className="em-muted" style={{ fontSize: 14 }}>
            Kunne ikke laste favorittene akkurat nå. Prøv igjen senere.
          </p>
        )
      ) : (
        <LoginGate
          title="Logg inn for å se favorittene dine"
          body="Du må ha en bruker for å lagre favoritter. Det er gratis, og vi lagrer bare e-postadressen din."
          next="/favoritter"
        />
      )}
    </div>
  );
}
