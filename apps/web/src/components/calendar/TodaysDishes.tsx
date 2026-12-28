import Link from "next/link";
import type { IsoDate } from "@etisk-mat/domain";
import { Icon } from "@etisk-mat/ui";
import { relativeDay } from "@/lib/meal-calendar/dates";
import type { FrontPageDishes } from "@/lib/meal-calendar/server";
import { CalendarNotices } from "./CalendarNotices";
import { dishTitle } from "./dish-title";
import { LeftoversToUse } from "./LeftoversToUse";
import { PlannedDishRow } from "./PlannedDishRow";

/** Øverst på forsiden når noe er planlagt, eller når det er rester å bruke. */
export function TodaysDishes({
  todays,
  upcoming,
  leftovers,
  today,
}: FrontPageDishes & { today: IsoDate }) {
  const heading =
    todays.length > 0
      ? "Dagens middag"
      : upcoming.length > 0
        ? "Dette har du planlagt"
        : "Fra kalenderen";
  return (
    <CalendarNotices>
      <section className="em-card em-card--pad emd-today" aria-labelledby="dagens-middag">
        <div className="emd-listbar">
          <h2 id="dagens-middag" className="em-display" style={{ fontSize: 22 }}>
            {heading}
          </h2>
          <Link href="/kalender" className="em-linkbtn">
            Kalender <Icon name="chevron" size={13} />
          </Link>
        </div>
        {todays.map((dish) => (
          <PlannedDishRow key={dish.id} dish={dish} today={today} large />
        ))}
        <LeftoversToUse dishes={leftovers} today={today} />
        {upcoming.length > 0 ? (
          <ul className="emd-upcoming">
            {upcoming.map((dish) => (
              <li key={dish.id}>
                <span className="em-muted">{relativeDay(dish.date, today)}</span>
                <Link href={`/oppskrifter/${dish.recipe.slug}`} className="em-link">
                  {dishTitle(dish)}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </CalendarNotices>
  );
}
