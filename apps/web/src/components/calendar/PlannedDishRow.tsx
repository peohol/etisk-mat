"use client";

import Link from "next/link";
import { useOptimistic, useState } from "react";
import {
  assumedCookingDate,
  canHaveCookedOn,
  cookingDay,
  leftoverServings,
  leftoverTiming,
  type IsoDate,
} from "@etisk-mat/domain";
import { Icon } from "@etisk-mat/ui";
import {
  eatPlannedLeftovers,
  markCooked,
  undoCooked,
  undoLeftoverUse,
  type CalendarResult,
} from "@/app/kalender/actions";
import { EntityThumbnail } from "@/components/EntityThumbnail";
import { portionCount } from "@/lib/format-servings";
import { relativeDay } from "@/lib/meal-calendar/dates";
import type { CalendarDish } from "@/lib/meal-calendar/server";
import { EditFeedback, FeedbackSummary } from "./CookedFeedback";
import { dishTitle, sidesText } from "./dish-title";
import { EditDish } from "./EditDish";
import { EditPortions } from "./EditPortions";
import { CHECK_FIRST } from "./StorageAdvice";
import { useCalendarAction } from "./useCalendarAction";

/* En planlagt rett eller rester på en dag, på forsiden og i kalenderen: lag eller spis, angre og endre. */

/** Porsjonene på raden, og hvor mange av dem som blir til overs. */
function portionsText({ portions, cooked, leftoversOf }: CalendarDish): string | null {
  if (leftoversOf) return portionCount(portions.eating ?? 0);
  if (portions.servings === null) return null;
  const left = leftoverServings(portions, cooked?.used);
  return `${portionCount(portions.servings)}${left ? `, ${left} til overs` : ""}`;
}

/** Det som må sies om restene på denne dagen. */
function leftoversNote({ date, leftoversOf }: CalendarDish, today: IsoDate): string | null {
  if (!leftoversOf || leftoversOf.eaten) return null;
  const from = cookingDay(leftoversOf);
  const timing = leftoverTiming(from, date);
  if (timing === "before") return "Retten lages ikke før denne dagen. Flytt restene.";
  if (timing === "late")
    return "Mer enn fire dager etter at retten lages. Flytt eller fjern restene.";
  if (!leftoversOf.cooked && date <= today) return "Merk først retten som laget.";
  return timing === "check" ? CHECK_FIRST : null;
}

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
  /** I kalenderen. Krever at raden står i en `CalendarEditor`. */
  editable?: boolean;
}) {
  const { pending, error, run } = useCalendarAction();
  const { recipe, leftoversOf } = dish;
  const registered = leftoversOf ? leftoversOf.eaten : dish.cooked;
  const [doneOn, setDoneOn] = useOptimistic(registered?.on ?? null);
  const [editingPortions, setEditingPortions] = useState(false);
  const assumedDate = assumedCookingDate(dish.date, today);
  const done = leftoversOf ? "Spist" : "Laget";
  const canRegister =
    recipe !== null &&
    canHaveCookedOn(dish.date, today) &&
    (!leftoversOf ||
      (leftoversOf.cooked !== null && leftoverTiming(leftoversOf.cooked.on, dish.date) !== "late"));
  const portions = portionsText(dish);
  const sides = doneOn ? null : sidesText(dish);
  const note = leftoversNote(dish, today);
  const locked = editable && dish.locked;

  return (
    <div className={`emd-dish${large ? " emd-dish--large" : ""}`} aria-busy={pending}>
      <EntityThumbnail imageUrl={recipe?.imageUrl} icon="book" size={large ? 96 : 56} />
      <div className="emd-dish__text">
        {recipe ? (
          <Link href={`/oppskrifter/${recipe.slug}`} className="emd-dish__title">
            {dishTitle(dish)}
          </Link>
        ) : (
          <span className="em-muted">Oppskriften er ikke tilgjengelig lenger</span>
        )}
        {doneOn ? (
          <span className="emd-dish__cooked">
            <Icon name="check" size={14} />{" "}
            {doneOn === dish.date ? done : `${done} ${relativeDay(doneOn, today)}`}
            <button
              type="button"
              className="em-linkbtn emd-dish__small"
              disabled={pending}
              onClick={() => {
                if (!registered) return;
                const undo = leftoversOf ? undoLeftoverUse : undoCooked;
                run(() => undo(registered.id), { before: () => setDoneOn(null) });
              }}
            >
              Angre
            </button>
          </span>
        ) : null}
        {portions || locked || (!doneOn && !leftoversOf && recipe?.timeLabel) ? (
          <span className="emd-dish__meta">
            {!doneOn && !leftoversOf && recipe?.timeLabel ? (
              <span className="emd-dish__time">
                <Icon name="clock" size={14} /> {recipe.timeLabel}
              </span>
            ) : null}
            {portions ? <span>{portions}</span> : null}
            {locked ? <span className="em-chip em-chip--neutral">Låst</span> : null}
          </span>
        ) : null}
        {sides ? <span className="emd-dish__meta">med {sides}</span> : null}
        {note ? <span className="emd-dish__meta">{note}</span> : null}
        {editable && dish.cooked?.feedback && doneOn ? (
          <FeedbackSummary feedback={dish.cooked.feedback} />
        ) : null}
        {dish.cooked && doneOn && recipe ? (
          <div className="emd-dish__links">
            <button
              type="button"
              className="em-linkbtn emd-dish__small"
              onClick={() => setEditingPortions(true)}
            >
              Porsjoner og rester
            </button>
            {editable ? (
              <EditFeedback
                title={recipe.title}
                cookedId={dish.cooked.id}
                saved={dish.cooked.feedback}
              />
            ) : null}
          </div>
        ) : null}
      </div>
      {doneOn ? null : (
        <div className="emd-dish__actions">
          {recipe && !leftoversOf ? (
            <Link
              href={`/oppskrifter/${recipe.slug}/cook?rett=${dish.id}`}
              className="em-btn em-btn--primary em-btn--sm"
            >
              <Icon name="play" size={14} mono /> Lag nå
            </Link>
          ) : null}
          {canRegister ? (
            <button
              type="button"
              className="em-btn em-btn--ghost em-btn--sm"
              disabled={pending}
              onClick={() =>
                run<CalendarResult>(
                  () =>
                    leftoversOf
                      ? eatPlannedLeftovers({
                          id: dish.id,
                          recipeId: dish.recipeId,
                          date: dish.date,
                        })
                      : markCooked(dish.id, dish.recipeId, assumedDate),
                  { before: () => setDoneOn(assumedDate) },
                )
              }
            >
              {leftoversOf ? "Merk som spist" : "Merk som laget"}
            </button>
          ) : null}
          {editable ? <EditDish dish={dish} today={today} /> : null}
        </div>
      )}
      {editingPortions && recipe ? (
        <EditPortions
          dish={{ ...dish, recipe }}
          today={today}
          onClose={() => setEditingPortions(false)}
        />
      ) : null}
      {error ? (
        <p className="em-formerror emd-dish__error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
