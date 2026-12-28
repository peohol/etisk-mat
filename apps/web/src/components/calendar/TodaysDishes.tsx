import Link from "next/link";
import type { IsoDate } from "@etisk-mat/domain";
import { Icon } from "@etisk-mat/ui";
import { relativeDay } from "@/lib/meal-calendar/dates";
import type { CalendarDish } from "@/lib/meal-calendar/server";
import { PlannedDishRow } from "./PlannedDishRow";

/** Hvor mange av de neste rettene forsiden viser. Resten står i kalenderen. */
const MAX_UPCOMING = 3;

/** Øverst på forsiden når noe er planlagt. Uten plan vises ingenting. */
export function TodaysDishes({
  dishes,
  today,
}: {
  dishes: readonly CalendarDish[];
  today: IsoDate;
}) {
  if (dishes.length === 0) return null;
  const todays = dishes.filter((dish) => dish.date === today);
  const upcoming = dishes
    .filter((dish) => dish.date > today && !dish.cookedOn && dish.recipe)
    .slice(0, MAX_UPCOMING);

  return (
    <section className="em-card em-card--pad emd-today" aria-labelledby="dagens-middag">
      <div className="emd-listbar">
        <h2 id="dagens-middag" className="em-display" style={{ fontSize: 22 }}>
          {todays.length > 0 ? "Dagens middag" : "Dette har du planlagt"}
        </h2>
        <Link href="/kalender" className="em-linkbtn">
          Kalender <Icon name="chevron" size={13} />
        </Link>
      </div>
      {todays.map((dish) => (
        <PlannedDishRow key={dish.id} dish={dish} today={today} large />
      ))}
      {upcoming.length > 0 ? (
        <ul className="emd-upcoming">
          {upcoming.map((dish) => (
            <li key={dish.id}>
              <span className="em-muted">{relativeDay(dish.date, today)}</span>
              <Link href={`/oppskrifter/${dish.recipe!.slug}`} className="em-link">
                {dish.recipe!.title}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
