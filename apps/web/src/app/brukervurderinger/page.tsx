import type { Metadata } from "next";
import { Icon } from "@etisk-mat/ui";
import { listMyRatings } from "@/lib/ratings/my-ratings";
import { getAuthenticatedUser, isSupabaseAuthConfigured } from "@/lib/supabase/server";
import { LoginGate } from "@/components/LoginGate";
import { MyRatings } from "./MyRatings";

export const metadata: Metadata = {
  title: "Brukervurderinger – Etisk mat",
};

// Leser innlogget bruker (cookies) per forespørsel – kan ikke prerendres statisk.
export const dynamic = "force-dynamic";

export default async function BrukervurderingerPage() {
  const user = isSupabaseAuthConfigured() ? await getAuthenticatedUser() : null;
  const ratings = user ? await listMyRatings() : null;

  return (
    // Smal, midtstilt side: listene er smale av natur, så vi snevrer inn hele sida (tittel + kort)
    // slik at innholdet står symmetrisk midt på siden i stedet for å henge mot venstre.
    // 656 = ~600px innhold + sidens vannrette padding (border-box).
    <div className="emd-page" style={{ maxWidth: 656 }}>
      <div className="emd-pagehead">
        <div>
          <h1 className="emd-h1">
            <Icon name="ratings" size={26} />
            Brukervurderinger
          </h1>
          <p className="em-muted" style={{ fontSize: 14, marginTop: 6, maxWidth: 560 }}>
            Rettene du har vurdert. Trykk på stjernene for å endre en vurdering, eller fjern den.
          </p>
        </div>
      </div>

      {user ? (
        ratings ? (
          <MyRatings ratings={ratings} />
        ) : (
          <p className="em-muted" style={{ fontSize: 14 }}>
            Kunne ikke laste vurderingene akkurat nå. Prøv igjen senere.
          </p>
        )
      ) : (
        <LoginGate
          title="Logg inn for å se vurderingene dine"
          body="Du må ha en bruker for å vurdere oppskrifter. Det er gratis, og vi lagrer bare e-postadressen din."
          next="/brukervurderinger"
        />
      )}
    </div>
  );
}
