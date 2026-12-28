import type { Metadata } from "next";
import Link from "next/link";
import { addDays, IsoDate } from "@etisk-mat/domain";
import { Icon } from "@etisk-mat/ui";
import { LoginGate } from "@/components/LoginGate";
import { LEFTOVER_LOOKBACK_DAYS, PLANNING_DAYS, todayInNorway } from "@/lib/meal-calendar/dates";
import { loadCalendarSettings, loadPlannedDishes } from "@/lib/meal-calendar/server";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { Days, DAYS_SHOWN } from "./Days";

export const metadata: Metadata = { title: "Kalender – Etisk mat" };

// Leser innlogget bruker (cookies) per forespørsel.
export const dynamic = "force-dynamic";

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ fra?: string | string[] }>;
}) {
  const today = todayInNorway();
  const [{ fra }, user] = await Promise.all([searchParams, getAuthenticatedUser()]);
  const first = IsoDate.catch(today).parse(fra);
  const [planned, near, settings] = user
    ? await Promise.all([
        loadPlannedDishes(first, DAYS_SHOWN),
        loadPlannedDishes(
          addDays(today, -LEFTOVER_LOOKBACK_DAYS),
          LEFTOVER_LOOKBACK_DAYS + PLANNING_DAYS,
        ),
        loadCalendarSettings(),
      ])
    : [null, null, null];

  return (
    <div className="emd-page lx-page lx-page--calendar">
      <div className="emd-pagehead">
        <h1 className="emd-h1">
          <Icon name="calendar" size={26} />
          Kalender
        </h1>
        {planned ? (
          <nav className="emd-weeknav" aria-label="Bla i kalenderen">
            <Link href={`/kalender?fra=${addDays(first, -DAYS_SHOWN)}`} className="em-linkbtn">
              Forrige uke
            </Link>
            {first === today ? null : (
              <Link href="/kalender" className="em-linkbtn">
                I dag
              </Link>
            )}
            <Link href={`/kalender?fra=${addDays(first, DAYS_SHOWN)}`} className="em-linkbtn">
              Neste uke
            </Link>
          </nav>
        ) : null}
      </div>
      {!user ? (
        <LoginGate
          title="Logg inn for å planlegge middager"
          body="Legg en rett på en dag, og finn den igjen på forsiden når du skal lage mat."
          next="/kalender"
        />
      ) : planned && near && settings ? (
        <Days first={first} today={today} planned={planned} near={near} settings={settings} />
      ) : (
        <p className="em-muted" style={{ fontSize: 14 }}>
          Kalenderen er ikke tilgjengelig akkurat nå. Det du har planlagt, er ikke borte. Prøv igjen
          senere.
        </p>
      )}
    </div>
  );
}
