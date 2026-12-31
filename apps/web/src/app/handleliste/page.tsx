import type { Metadata } from "next";
import Link from "next/link";
import { addDays } from "@etisk-mat/domain";
import { EmptyState, Icon } from "@etisk-mat/ui";
import { loadMyShoppingList, type MyShoppingListData } from "@/lib/shopping-list/shopping-list";
import { getAuthenticatedUser, isSupabaseAuthConfigured } from "@/lib/supabase/server";
import { MyShoppingList } from "@/app/konto/MyShoppingList";
import { LoginGate } from "@/components/LoginGate";
import { CalendarTripList } from "@/components/shopping/CalendarTrip";
import { OwnItems } from "@/components/shopping/OwnItems";
import { ShoppingDays } from "@/components/shopping/ShoppingDays";
import { formatDay } from "@/lib/meal-calendar/dates";
import {
  loadCalendarShopping,
  type CalendarShoppingData,
} from "@/lib/shopping-list/calendar-shopping";
import type { CalendarTrip } from "@/lib/shopping-list/trips";
import { upperFirst } from "@/lib/text";

export const metadata: Metadata = {
  title: "Handleliste – Etisk mat",
};

// Leser innlogget bruker (cookies) per forespørsel – kan ikke prerendres statisk.
export const dynamic = "force-dynamic";

/** «Lørdag 2. januar», «Før lørdag 2. januar», eller «De neste sju dagene» uten handledager. */
function tripTitle({ from, to, shoppingDay }: CalendarTrip, hasWeekdays: boolean): string {
  if (shoppingDay) return upperFirst(formatDay(from));
  return hasWeekdays ? `Før ${formatDay(addDays(to, 1))}` : "De neste sju dagene";
}

function FromCalendar({ today, weekdays, trips, items }: CalendarShoppingData) {
  return (
    <>
      <ShoppingDays weekdays={weekdays} />
      {trips.length === 0 ? (
        <div className="emd-shop__part">
          <EmptyState
            illustration={{ name: "tom-handleliste", height: 176 }}
            title="Ingen retter å handle til"
            text="Legg en rett i kalenderen, så kommer varene hit."
            action={
              <Link href="/kalender" className="em-btn em-btn--primary">
                Åpne kalenderen
              </Link>
            }
          />
        </div>
      ) : (
        trips.map((trip) => (
          <CalendarTripList
            key={trip.from}
            trip={trip}
            title={tripTitle(trip, weekdays.length > 0)}
            today={today}
          />
        ))
      )}
      <OwnItems items={items} />
    </>
  );
}

/** Rettene fra «Hva kan jeg lage?». De har ingen dag, så de står for seg selv. */
function Undated({ data, withHeading }: { data: MyShoppingListData; withHeading: boolean }) {
  return withHeading ? (
    <section className="emd-shop__part" aria-labelledby="uten-dag">
      <h2 id="uten-dag" className="em-cardtitle">
        Retter uten dag
      </h2>
      <MyShoppingList data={data} />
    </section>
  ) : (
    <MyShoppingList data={data} />
  );
}

const Unavailable = () => (
  <p className="em-muted" style={{ fontSize: 14 }}>
    Kunne ikke laste handlelista akkurat nå. Prøv igjen senere.
  </p>
);

export default async function HandlelistePage() {
  const user = isSupabaseAuthConfigured() ? await getAuthenticatedUser() : null;
  const [calendar, undated] = user
    ? await Promise.all([loadCalendarShopping(), loadMyShoppingList()])
    : [null, null];

  return (
    // Smal, midtstilt side: listene er smale av natur, så vi snevrer inn hele sida (tittel + kort)
    // slik at innholdet står symmetrisk midt på siden i stedet for å henge mot venstre.
    // 656 = ~600px innhold + sidens vannrette padding (border-box).
    <div className="emd-page" style={{ maxWidth: 656 }}>
      <div className="emd-pagehead">
        <div>
          <h1 className="emd-h1">
            <Icon name="cart" size={26} />
            Handleliste
          </h1>
          <p className="em-muted" style={{ fontSize: 14, marginTop: 6, maxWidth: 560 }}>
            Varene til rettene du har planlagt, summert og med et grovt prisanslag. Kryss av det du
            har handlet.
          </p>
        </div>
      </div>

      {user ? (
        <>
          {calendar === "failed" ? (
            <Unavailable />
          ) : calendar ? (
            <FromCalendar {...calendar} />
          ) : null}
          {!undated ? (
            calendar === "failed" ? null : (
              <Unavailable />
            )
          ) : calendar === null || undated.plannedRecipes.length > 0 ? (
            <Undated data={undated} withHeading={calendar !== null} />
          ) : null}
        </>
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
