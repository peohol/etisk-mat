"use client";

import Link from "next/link";
import { useOptimistic } from "react";
import { assumedCookingDate, canHaveCookedOn, type IsoDate } from "@etisk-mat/domain";
import { Icon } from "@etisk-mat/ui";
import { markCooked, undoCooked } from "@/app/kalender/actions";
import { EntityThumbnail } from "@/components/EntityThumbnail";
import { relativeDay } from "@/lib/meal-calendar/dates";
import type { CalendarDish } from "@/lib/meal-calendar/server";
import { EditDish } from "./EditDish";
import { useCalendarAction } from "./useCalendarAction";

/* En planlagt rett, på forsiden og i kalenderen: lag den, merk den som laget, angre eller endre. */

export function PlannedDishRow({
  dish,
  today,
  large = false,
  editable = false,
}: {
  dish: CalendarDish;
  today: IsoDate;
  /** Dagens rett på forsiden har et større bilde. */
  large?: boolean;
  /** Krever at raden står i en `CalendarEditor`. */
  editable?: boolean;
}) {
  const { pending, error, run } = useCalendarAction();
  const [cookedOn, setCookedOn] = useOptimistic(dish.cooked?.on ?? null);
  const { recipe } = dish;
  const cookedDate = assumedCookingDate(dish.date, today);

  return (
    <div className={`emd-dish${large ? " emd-dish--large" : ""}`} aria-busy={pending}>
      <EntityThumbnail imageUrl={recipe?.imageUrl} icon="book" size={large ? 96 : 56} radius={12} />
      <div className="emd-dish__text">
        {recipe ? (
          <Link href={`/oppskrifter/${recipe.slug}`} className="emd-dish__title">
            {recipe.title}
          </Link>
        ) : (
          <span className="em-muted">Oppskriften er ikke tilgjengelig lenger</span>
        )}
        {cookedOn ? (
          <span className="emd-dish__cooked">
            <Icon name="check" size={14} />{" "}
            {cookedOn === dish.date ? "Laget" : `Laget ${relativeDay(cookedOn, today)}`}
            <button
              type="button"
              className="em-linkbtn emd-dish__small"
              disabled={pending}
              onClick={() => {
                const cookedId = dish.cooked?.id;
                if (cookedId) run(() => undoCooked(cookedId), { before: () => setCookedOn(null) });
              }}
            >
              Angre
            </button>
          </span>
        ) : recipe?.totalTimeMinutes || (editable && dish.locked) ? (
          <span className="emd-dish__meta">
            {recipe?.totalTimeMinutes ? (
              <>
                <Icon name="clock" size={14} /> {recipe.totalTimeMinutes} min
              </>
            ) : null}
            {editable && dish.locked ? (
              <span className="em-chip em-chip--neutral">Låst</span>
            ) : null}
          </span>
        ) : null}
      </div>
      {cookedOn ? null : (
        <div className="emd-dish__actions">
          {recipe ? (
            <Link
              href={`/oppskrifter/${recipe.slug}/cook?rett=${dish.id}`}
              className="em-btn em-btn--primary em-btn--sm"
            >
              <Icon name="play" size={14} mono /> Lag nå
            </Link>
          ) : null}
          {recipe && canHaveCookedOn(dish.date, today) ? (
            <button
              type="button"
              className="em-btn em-btn--ghost em-btn--sm"
              disabled={pending}
              onClick={() =>
                run(() => markCooked(dish.id, dish.recipeId, cookedDate), {
                  before: () => setCookedOn(cookedDate),
                })
              }
            >
              Merk som laget
            </button>
          ) : null}
          {editable ? <EditDish dish={dish} today={today} /> : null}
        </div>
      )}
      {error ? (
        <p className="em-formerror emd-dish__error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
