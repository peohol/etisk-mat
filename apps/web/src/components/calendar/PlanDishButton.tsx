"use client";

import Link from "next/link";
import { useState } from "react";
import { datesFrom, type IsoDate } from "@etisk-mat/domain";
import { Icon, Sheet } from "@etisk-mat/ui";
import { planDish } from "@/app/kalender/actions";
import { portionCount } from "@/lib/format-servings";
import { formatDay, PLANNING_DAYS, relativeDay } from "@/lib/meal-calendar/dates";
import { useCalendarAction } from "./useCalendarAction";

export interface PlannedDays {
  today: IsoDate;
  /** Det som alt ligger i kalenderen de dagene man kan velge mellom. */
  planned: readonly { date: IsoDate; sameRecipe: boolean }[];
}

/** «Legg i kalenderen» på oppskriftssiden: velg en dag, og retten er planlagt. */
export function PlanDishButton({
  slug,
  title,
  servings,
  today,
  planned,
}: {
  slug: string;
  title: string;
  /** Satt når brukeren har valgt et annet antall porsjoner enn oppskriften oppgir. */
  servings?: number;
} & PlannedDays) {
  const [open, setOpen] = useState(false);
  const [added, setAdded] = useState<IsoDate | null>(null);
  const { pending, error, run } = useCalendarAction();

  return (
    <>
      <button
        type="button"
        className="em-btn em-btn--ghost em-btn--sm"
        onClick={() => setOpen(true)}
      >
        <Icon name="calendar" size={15} /> Legg i kalenderen
      </button>
      {added ? (
        <span role="status" style={{ fontSize: 13 }}>
          Planlagt {relativeDay(added, today)}.{" "}
          <Link href="/kalender" className="em-link">
            Se kalenderen
          </Link>
        </span>
      ) : null}
      {open ? (
        <Sheet
          title="Når vil du lage retten?"
          subtitle={servings ? `${title}, ${portionCount(servings)}` : title}
          onClose={() => setOpen(false)}
          centered
        >
          {error ? (
            <p className="em-formerror" role="alert" style={{ marginBottom: 10 }}>
              {error}
            </p>
          ) : null}
          <ul className="emd-choices" aria-busy={pending}>
            {datesFrom(today, PLANNING_DAYS).map((date, index) => {
              const dishes = planned.filter((dish) => dish.date === date);
              const already = date === added || dishes.some((dish) => dish.sameRecipe);
              return (
                <li key={date}>
                  <button
                    type="button"
                    className="emd-choice"
                    disabled={pending || already}
                    onClick={() =>
                      run(() => planDish(slug, date, servings), {
                        onSuccess: () => {
                          setAdded(date);
                          setOpen(false);
                        },
                      })
                    }
                  >
                    <span className="emd-choice__name">
                      {index < 2 ? `${relativeDay(date, today)}, ` : ""}
                      {formatDay(date)}
                    </span>
                    {already ? (
                      <span className="em-faint">Ligger her</span>
                    ) : dishes.length > 0 ? (
                      <span className="em-faint">Har en rett</span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </Sheet>
      ) : null}
    </>
  );
}
