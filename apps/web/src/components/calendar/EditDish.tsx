"use client";

import { useState } from "react";
import {
  canPlanOn,
  cookingDay,
  datesFrom,
  leftoverDays,
  leftoverTiming,
  moveTo,
  reversedMoves,
  swapDays,
  swapPartner,
  type DishMove,
  type IsoDate,
  type SeenDish,
} from "@etisk-mat/domain";
import { Icon, Sheet, type IconName } from "@etisk-mat/ui";
import { blockDish, lockDish, moveDishes, removeDish, replaceDish } from "@/app/kalender/actions";
import { formatDay, PLANNING_DAYS, relativeDay } from "@/lib/meal-calendar/dates";
import type { CalendarDish } from "@/lib/meal-calendar/server";
import { useCalendarEditor } from "./CalendarEditor";
import { useAnnounce } from "./CalendarNotices";
import { dishTitle } from "./dish-title";
import { DishPicker, type DishChoice } from "./DishPicker";
import { EditPortions } from "./EditPortions";
import { CHECK_FIRST } from "./StorageAdvice";
import { ShoppingPreviewSheet, useShoppingPreview } from "./ShoppingPreview";
import { useCalendarAction } from "./useCalendarAction";

type View = "menu" | "move" | "replace" | "portions";

type Titles = Readonly<Record<Exclude<View, "portions">, string>>;

const TITLES: Titles = {
  menu: "Endre retten",
  move: "Når vil du lage retten?",
  replace: "Velg en annen rett",
};
const LEFTOVER_TITLES: Titles = {
  ...TITLES,
  menu: "Endre restene",
  move: "Når vil du spise restene?",
};

/** «Endre» på en planlagt rett: porsjoner, flytting, bytte og låsing. Rester kan bare flyttes og tas bort. */
export function EditDish({ dish, today }: { dish: CalendarDish; today: IsoDate }) {
  const [view, setView] = useState<View | null>(null);
  const { usualEating, choices } = useCalendarEditor();
  const announce = useAnnounce();
  const { pending, run } = useCalendarAction();
  const close = () => {
    setView(null);
    cancel();
  };
  /** Er retten flyttet i mellomtiden, forsvinner arket med raden. Derfor vises feilen i beskjeden nederst. */
  const onError = (text: string) => {
    close();
    announce({ text });
  };
  const { preview, waiting, cancel } = useShoppingPreview(run, onError);
  const { recipe, leftoversOf } = dish;
  const title = dishTitle(dish);
  const blocked = choices.some((choice) => choice.id === dish.recipeId && choice.blocked);
  const seen: SeenDish = { id: dish.id, recipeId: dish.recipeId, date: dish.date };

  const move = (moves: DishMove[], text: string) =>
    preview({ kind: "move", moves }, moves.length > 1 ? "Bytt dag" : "Flytt", () =>
      run(() => moveDishes(moves), {
        onSuccess: () => {
          close();
          announce({ text, undo: () => moveDishes(reversedMoves(moves)) });
        },
        onError,
      }),
    );
  const replace = (choice: DishChoice) =>
    preview({ kind: "replace", id: dish.id, toRecipeId: choice.id }, "Bytt rett", () =>
      run(() => replaceDish(seen, choice.id), {
        onSuccess: () => {
          close();
          announce({
            text: `${title} er byttet ut med ${choice.title}.`,
            undo: () => replaceDish({ ...seen, recipeId: choice.id }, dish.recipeId),
          });
        },
        onError,
      }),
    );
  const remove = () =>
    preview({ kind: "remove", id: dish.id }, "Fjern fra kalenderen", () =>
      run(() => removeDish(seen), { onSuccess: close, onError }),
    );

  const block = () =>
    run(() => blockDish(dish.recipeId, true), {
      onSuccess: () => {
        close();
        announce({
          text: `${title} blir ikke foreslått igjen.`,
          undo: () => blockDish(dish.recipeId, false),
        });
      },
      onError,
    });

  return (
    <>
      <button
        type="button"
        className="em-linkbtn emd-dish__small"
        aria-label={`Endre ${title}`}
        onClick={() => setView("menu")}
      >
        Endre
      </button>
      {waiting ? (
        <ShoppingPreviewSheet
          waiting={waiting}
          subtitle={`${title}, ${formatDay(dish.date)}`}
          pending={pending}
          onBack={cancel}
          onClose={close}
        />
      ) : view === "portions" && recipe ? (
        <EditPortions
          dish={{ ...dish, recipe }}
          today={today}
          usualEating={usualEating}
          onClose={close}
        />
      ) : view && view !== "portions" ? (
        <Sheet
          title={(leftoversOf ? LEFTOVER_TITLES : TITLES)[view]}
          subtitle={`${title}, ${formatDay(dish.date)}`}
          onClose={close}
          centered={view !== "replace"}
        >
          {view === "menu" ? (
            <ul className="emd-choices" aria-busy={pending}>
              {recipe && !leftoversOf ? (
                <MenuItem
                  icon="portions"
                  label="Porsjoner og rester"
                  disabled={pending}
                  onClick={() => setView("portions")}
                />
              ) : null}
              {dish.locked ? null : (
                <>
                  <MenuItem
                    icon="calendar"
                    label="Flytt til en annen dag"
                    disabled={pending}
                    onClick={() => setView("move")}
                  />
                  {canPlanOn(dish.date, today) && !leftoversOf ? (
                    <MenuItem
                      icon="swap"
                      label="Bytt ut med en annen rett"
                      disabled={pending}
                      onClick={() => setView("replace")}
                    />
                  ) : null}
                </>
              )}
              {leftoversOf ? null : (
                <MenuItem
                  icon={dish.locked ? "restart" : "check"}
                  label={dish.locked ? "Lås opp" : "Lås til denne dagen"}
                  hint={
                    dish.locked
                      ? "Da kan retten flyttes, byttes ut og fjernes igjen."
                      : "Retten blir liggende, også når du lager noe annet denne dagen."
                  }
                  disabled={pending}
                  onClick={() =>
                    run(() => lockDish(seen, !dish.locked), { onSuccess: close, onError })
                  }
                />
              )}
              {recipe && !leftoversOf && !blocked ? (
                <MenuItem
                  icon="ban"
                  label="Ikke foreslå igjen"
                  hint="Retten blir liggende her, men vises ikke lenger når du velger rett. Du finner den med søk."
                  disabled={pending}
                  onClick={block}
                />
              ) : null}
              {dish.locked ? null : (
                <MenuItem
                  icon="close"
                  label="Fjern fra kalenderen"
                  hint={
                    dish.portions.leftovers.length > 0
                      ? "Restene du har lagt på andre dager, fjernes også."
                      : undefined
                  }
                  disabled={pending}
                  onClick={remove}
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
  const { leftoversOf } = dish;
  const cookedOn = leftoversOf && cookingDay(leftoversOf);
  const days = cookedOn
    ? leftoverDays(cookedOn).filter((date) => canPlanOn(date, today))
    : datesFrom(today, PLANNING_DAYS);

  return (
    <ul className="emd-choices" aria-busy={pending}>
      {days
        .filter((date) => date !== dish.date)
        .map((date) => {
          const ofTheDay = ahead.filter((other) => other.date === date);
          const already = ofTheDay.some((other) => other.recipeId === dish.recipeId);
          const partner = canSwap ? swapPartner(dish, ofTheDay) : null;
          const day = relativeDay(date, today);
          const moveHere = () =>
            onMove([moveTo(dish, date)], `${dishTitle(dish)} er flyttet til ${day}.`);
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
                          `${dishTitle(dish)} og ${dishTitle(partner)} har byttet dag.`,
                        )
                    : moveHere
                }
              >
                <span className="emd-choice__name">
                  {day === formatDay(date) ? day : `${day}, ${formatDay(date)}`}
                  {partner ? <small>Bytt dag med {dishTitle(partner)}</small> : null}
                  {cookedOn && leftoverTiming(cookedOn, date) === "check" ? (
                    <small>{CHECK_FIRST}</small>
                  ) : null}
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
