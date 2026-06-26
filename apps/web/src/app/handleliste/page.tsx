import type { Metadata } from "next";
import { Icon } from "@etisk-mat/ui";
import { loadMyShoppingList } from "@/lib/shopping-list/shopping-list";
import { getAuthenticatedUser, isSupabaseAuthConfigured } from "@/lib/supabase/server";
import { MyShoppingList } from "@/app/konto/MyShoppingList";
import { LoginGate } from "@/components/LoginGate";

export const metadata: Metadata = {
  title: "Handleliste – Etisk mat",
};

// Leser innlogget bruker (cookies) per forespørsel – kan ikke prerendres statisk.
export const dynamic = "force-dynamic";

export default async function HandlelistePage() {
  const user = isSupabaseAuthConfigured() ? await getAuthenticatedUser() : null;
  const shoppingList = user ? await loadMyShoppingList() : null;

  return (
    <div className="emd-page">
      <div className="emd-pagehead">
        <div>
          <h1 className="emd-h1">
            <Icon name="cart" size={26} />
            Handleliste
          </h1>
          <p className="em-muted" style={{ fontSize: 14, marginTop: 6, maxWidth: 560 }}>
            Legg til retter fra «Hva kan jeg lage?». Ingrediensene du mangler samles her – summert,
            sortert etter kategori og med et grovt prisanslag.
          </p>
        </div>
      </div>

      {user ? (
        shoppingList ? (
          <MyShoppingList data={shoppingList} />
        ) : (
          <p className="em-muted" style={{ fontSize: 14 }}>
            Kunne ikke laste handlelista akkurat nå. Prøv igjen senere.
          </p>
        )
      ) : (
        <LoginGate
          title="Logg inn for å bruke handlelista"
          body="Du må ha en bruker for å lage en handleliste. Det er gratis, og vi lagrer bare e-postadressen din."
          next="/handleliste"
        />
      )}
    </div>
  );
}
