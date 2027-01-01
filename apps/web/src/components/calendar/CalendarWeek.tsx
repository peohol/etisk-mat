"use client";

import { useState, type ReactNode } from "react";
import { Accessibility, PointerActivationConstraints, PointerSensor } from "@dnd-kit/dom";
import { DragDropProvider, useDragOperation, useDraggable, useDroppable } from "@dnd-kit/react";
import {
  canBeMoved,
  canPlanOn,
  datesFrom,
  moveToDay,
  withMoves,
  type DishMove,
  type IsoDate,
} from "@etisk-mat/domain";
import { AddDish } from "@/app/kalender/AddDish";
import { formatDay, relativeDay } from "@/lib/meal-calendar/dates";
import type { CalendarDish } from "@/lib/meal-calendar/server";
import { useAnnounce } from "./CalendarNotices";
import { dishTitle } from "./dish-title";
import { PlannedDishRow } from "./PlannedDishRow";
import { ShoppingPreviewSheet, useShoppingPreview } from "./ShoppingPreview";
import { useCalendarAction } from "./useCalendarAction";
import { useMoveDish } from "./useMoveDish";

/*
 * Dagene i kalenderen. En rett kan dras til en annen dag med mus eller finger. Det er det samme som «Flytt til en annen
 * dag» i menyen på retten, som også virker med tastatur og skjermleser. Derfor er håndtaket skjult for dem.
 */

/** Håndtaket er bare til å dra i, så fingeren trenger ikke å holde først. Et trykk flytter ingenting. */
const SENSORS = [
  PointerSensor.configure({
    activationConstraints: [new PointerActivationConstraints.Distance({ value: 5 })],
  }),
];

export function CalendarWeek({
  first,
  days,
  today,
  dishes,
}: {
  first: IsoDate;
  days: number;
  today: IsoDate;
  dishes: readonly CalendarDish[];
}) {
  const announce = useAnnounce();
  const { pending, run } = useCalendarAction();
  // Retten ligger der den ble sluppet til kalenderen er hentet på nytt, eller flyttingen er avbrutt.
  const [dropped, setDropped] = useState<{ on: readonly CalendarDish[]; moves: DishMove[] }>();
  const shown = dropped?.on === dishes ? withMoves(dishes, dropped.moves) : dishes;
  const back = () => setDropped(undefined);
  const onError = (text: string) => {
    cancel();
    back();
    announce({ text });
  };
  const { preview, waiting, cancel } = useShoppingPreview(run, onError);
  const move = useMoveDish({ run, preview, onDone: cancel, onError });
  const giveUp = () => {
    cancel();
    back();
  };

  function drop(id: unknown, date: IsoDate) {
    const dish = shown.find((candidate) => candidate.id === id);
    const change = dish && moveToDay(dish, date, shown, today);
    if (!change || pending) return;
    setDropped({ on: dishes, moves: change.moves });
    move(dish, change, date, today);
  }

  return (
    <DragDropProvider
      sensors={SENSORS}
      // Gir håndtaket en knapperolle og engelske beskjeder. Uten tastatur har det ingen nytte av dem.
      plugins={(defaults) => defaults.filter((plugin) => plugin !== Accessibility)}
      onDragEnd={({ canceled, operation: { source, target } }) => {
        if (canceled || !target) return;
        const [id, date] = [source?.id, String(target.id)];
        // dnd-kit kaller oss i en overgang, og da ville retten ikke blitt vist på den nye dagen før den er lagret.
        queueMicrotask(() => drop(id, date));
      }}
    >
      <ol className="emd-week">
        {datesFrom(first, days).map((date) => {
          const ofTheDay = shown.filter((dish) => dish.date === date);
          return (
            <Day
              key={date}
              date={date}
              today={today}
              planned={shown}
              isEmpty={ofTheDay.length === 0}
            >
              {ofTheDay.map((dish) => (
                <DraggableDish key={dish.id} dish={dish} disabled={pending}>
                  <PlannedDishRow dish={dish} today={today} editable />
                </DraggableDish>
              ))}
              {canPlanOn(date, today) ? (
                <AddDish
                  date={date}
                  label={ofTheDay.length > 0 ? "Legg til en rett til" : "Legg til middag"}
                />
              ) : ofTheDay.length === 0 ? (
                <p className="em-faint emd-day__empty">Ingenting planlagt</p>
              ) : null}
            </Day>
          );
        })}
      </ol>
      {waiting && dropped ? (
        <ShoppingPreviewSheet
          waiting={waiting}
          subtitle="Flytte i kalenderen"
          pending={pending}
          onBack={giveUp}
          onClose={giveUp}
        />
      ) : null}
    </DragDropProvider>
  );
}

function Day({
  date,
  today,
  planned,
  isEmpty,
  children,
}: {
  date: IsoDate;
  today: IsoDate;
  planned: readonly CalendarDish[];
  isEmpty: boolean;
  children: ReactNode;
}) {
  const { ref, isDropTarget } = useDroppable({ id: date });
  const { source } = useDragOperation();
  const dragged = isDropTarget ? planned.find(({ id }) => id === source?.id) : undefined;
  const change = dragged && moveToDay(dragged, date, planned, today);
  const near = relativeDay(date, today);
  const day = formatDay(date);
  return (
    <li
      ref={ref}
      className={[
        "emd-day",
        date === today && "is-today",
        isEmpty && "is-empty",
        change && "is-target",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <h2 className="emd-day__name">
        {near === day ? null : <strong>{near}</strong>}
        <span>{day}</span>
      </h2>
      {children}
      {change ? (
        <span className="emd-day__drop" aria-hidden="true">
          {change.partner ? `Bytt dag med ${dishTitle(change.partner)}` : "Flytt hit"}
        </span>
      ) : null}
    </li>
  );
}

function DraggableDish({
  dish,
  disabled,
  children,
}: {
  dish: CalendarDish;
  disabled: boolean;
  children: ReactNode;
}) {
  const movable = canBeMoved(dish);
  const { ref, handleRef } = useDraggable({ id: dish.id, disabled: disabled || !movable });
  return (
    <div ref={ref} className="emd-draggable">
      {children}
      {movable ? (
        <span ref={handleRef} className="emd-drag" title="Dra til en annen dag" aria-hidden="true">
          <svg viewBox="0 0 10 16" width="10" height="16" fill="currentColor">
            {[2, 8, 14].flatMap((y) =>
              [2, 8].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.6" />),
            )}
          </svg>
        </span>
      ) : null}
    </div>
  );
}
