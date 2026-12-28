"use client";

import { useState } from "react";
import {
  canPlanOn,
  datesFrom,
  moveTo,
  reversedMoves,
  swapDays,
  swapPartner,
  type DishMove,
  type IsoDate,
  type SeenDish,
} from "@etisk-mat/domain";
import { Icon, Sheet, type IconName } from "@etisk-mat/ui";
import { lockDish, moveDishes, removeDish, replaceDish } from "@/app/kalender/actions";
import { formatDay, PLANNING_DAYS, relativeDay } from "@/lib/meal-calendar/dates";
import type { CalendarDish } from "@/lib/meal-calendar/server";
import { useCalendarEditor } from "./CalendarEditor";
import { DishPicker, type DishChoice } from "./DishPicker";
import { useCalendarAction } from "./useCalendarAction";

type View = "menu" | "move" | "replace";

const TITLES: Readonly<Record<View, string>> = {
  menu: "Endre retten",
  move: "Når vil du lage retten?",
  replace: "Velg en annen rett",
};

const titleOf = (dish: CalendarDish) => dish.recipe?.title ?? "Retten";

/** «Endre» på en planlagt rett: flytt den, bytt den ut, lås den eller ta den bort. */
export function EditDish({ dish, today }: { dish: CalendarDish; today: IsoDate }) {
  const [view, setView] = useState<View | null>(null);
  const { announce } = useCalendarEditor();
  const { pending, error, run } = useCalendarAction();
  const close = () => setView(null);
  const seen: SeenDish = { id: dish.id, recipeId: dish.recipeId, date: dish.date };

  const move = (moves: DishMove[], text: string) =>
    run(() => moveDishes(moves), {
      onSuccess: () => {
        close();
        announce({ text, undo: () => moveDishes(reversedMoves(moves)) });
      },
    });
  const replace = (choice: DishChoice) =>
    run(() => replaceDish(seen, choice.id), {
      onSuccess: () => {
        close();
        announce({
          text: `${titleOf(dish)} er byttet ut med ${choice.title}.`,
          undo: () => replaceDish({ ...seen, recipeId: choice.id }, dish.recipeId),
        });
      },
    });

  return (
    <>
      <button
        type="button"
        className="em-linkbtn emd-dish__small"
        aria-label={`Endre ${titleOf(dish)}`}
        onClick={() => setView("menu")}
      >
        Endre
      </button>
      {view ? (
        <Sheet
          title={TITLES[view]}
          subtitle={`${titleOf(dish)}, ${formatDay(dish.date)}`}
          onClose={close}
          centered={view !== "replace"}
        >
          {error ? (
            <p className="em-formerror" role="alert" style={{ marginBottom: 10 }}>
              {error}
            </p>
          ) : null}
          {view === "menu" ? (
            <ul className="emd-choices" aria-busy={pending}>
              {dish.locked ? null : (
                <>
                  <MenuItem
                    icon="calendar"
                    label="Flytt til en annen dag"
                    disabled={pending}
                    onClick={() => setView("move")}
                  />
                  {canPlanOn(dish.date, today) ? (
                    <MenuItem
                      icon="swap"
                      label="Bytt ut med en annen rett"
                      disabled={pending}
                      onClick={() => setView("replace")}
                    />
                  ) : null}
                </>
              )}
              <MenuItem
                icon={dish.locked ? "restart" : "check"}
                label={dish.locked ? "Lås opp" : "Lås til denne dagen"}
                hint={
                  dish.locked
                    ? "Da kan retten flyttes, byttes ut og fjernes igjen."
                    : "Retten blir liggende, også når du lager noe annet denne dagen."
                }
                disabled={pending}
                onClick={() => run(() => lockDish(seen, !dish.locked), { onSuccess: close })}
              />
              {dish.locked ? null : (
                <MenuItem
                  icon="close"
                  label="Fjern fra kalenderen"
                  disabled={pending}
                  onClick={() => run(() => removeDish(seen), { onSuccess: close })}
                />
              )}
            </ul>
          ) : view === "move" ? (
            <DayChoices dish={dish} today={today} pending={pending} onMove={move} />
          ) : (
            <DishPicker pending={pending} without={dish.recipeId} onPick={replace} />
          )}
        </Sheet>
      ) : null}
    </>
  );
}

function MenuItem({
  icon,
  label,
  hint,
  disabled,
  onClick,
}: {
  icon: IconName;
  label: string;
  hint?: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        className="emd-choice emd-choice--menu"
        disabled={disabled}
        onClick={onClick}
      >
        <Icon name={icon} size={18} />
        <span className="emd-choice__name">
          {label}
          {hint ? <small>{hint}</small> : null}
        </span>
      </button>
    </li>
  );
}

/** Dagene retten kan flyttes til. Ligger det en rett der, er å bytte dag det første valget. */
function DayChoices({
  dish,
  today,
  pending,
  onMove,
}: {
  dish: CalendarDish;
  today: IsoDate;
  pending: boolean;
  onMove: (moves: DishMove[], text: string) => void;
}) {
  const { ahead } = useCalendarEditor();
  // En rett fra i går kan ikke bytte plass: dagen som har vært, skal ikke få en ny rett.
  const canSwap = canPlanOn(dish.date, today);

  return (
    <ul className="emd-choices" aria-busy={pending}>
      {datesFrom(today, PLANNING_DAYS)
        .filter((date) => date !== dish.date)
        .map((date) => {
          const ofTheDay = ahead.filter((other) => other.date === date);
          const already = ofTheDay.some((other) => other.recipeId === dish.recipeId);
          const partner = canSwap ? swapPartner(dish, ofTheDay) : null;
          const day = relativeDay(date, today);
          const moveHere = () =>
            onMove([moveTo(dish, date)], `${titleOf(dish)} er flyttet til ${day}.`);
          return (
            <li key={date}>
              <button
                type="button"
                className="emd-choice"
                disabled={pending || already}
                onClick={
                  partner
                    ? () =>
                        onMove(
                          swapDays(dish, partner),
                          `${titleOf(dish)} og ${titleOf(partner)} har byttet dag.`,
                        )
                    : moveHere
                }
              >
                <span className="emd-choice__name">
                  {day === formatDay(date) ? day : `${day}, ${formatDay(date)}`}
                  {partner ? <small>Bytt dag med {titleOf(partner)}</small> : null}
                </span>
                {already ? (
                  <span className="em-faint">Ligger her</span>
                ) : ofTheDay.length > 0 && !partner ? (
                  <span className="em-faint">Har en rett</span>
                ) : null}
              </button>
              {partner ? (
                <button
                  type="button"
                  className="em-linkbtn emd-dish__small"
                  disabled={pending}
                  onClick={moveHere}
                >
                  Legg den ved siden av i stedet
                </button>
              ) : null}
            </li>
          );
        })}
    </ul>
  );
}
