"use client";

import { useState } from "react";
import {
  canPlanOn,
  fitLeftovers,
  leftoverDays,
  leftoverServings,
  leftoverTiming,
  MAX_SERVINGS,
  unplacedLeftovers,
  type IsoDate,
  type Portions,
  type SeenPortions,
} from "@etisk-mat/domain";
import { Sheet } from "@etisk-mat/ui";
import { setPortions } from "@/app/kalender/actions";
import { Stepper } from "@/components/Stepper";
import { portionCount, portionWord } from "@/lib/format-servings";
import { relativeDay } from "@/lib/meal-calendar/dates";
import { ShoppingPreviewSheet, useShoppingPreview } from "./ShoppingPreview";
import { CHECK_FIRST, StorageAdvice } from "./StorageAdvice";
import { useCalendarAction } from "./useCalendarAction";

/** Hvor mange porsjoner som lages og spises, og hvilke dager restene skal spises. */
export function PortionsSheet({
  title,
  seen,
  cookingDay,
  used = 0,
  recipeServings,
  usualEating = null,
  today,
  onSaved,
  onClose,
}: {
  title: string;
  seen: SeenPortions;
  /** Dagen retten er laget, eller skal lages. */
  cookingDay: IsoDate;
  /** Porsjonene som alt er spist eller kastet en senere dag. */
  used?: number;
  recipeServings: number;
  usualEating?: number | null;
  today: IsoDate;
  onSaved: (saved: Portions) => void;
  onClose: () => void;
}) {
  const { pending, error, run, clearError } = useCalendarAction();
  const { preview, waiting, cancel } = useShoppingPreview(run);
  const [chosen, setChosen] = useState<Portions>(() => {
    const servings = seen.servings ?? Math.min(recipeServings, MAX_SERVINGS);
    const eating = seen.eating ?? Math.min(usualEating ?? servings, servings - used);
    return { servings, eating: Math.max(0, eating), leftovers: seen.leftovers };
  });
  const cooked = seen.cookedId !== null;
  const servings = chosen.servings!;
  const eating = chosen.eating!;
  const left = leftoverServings(chosen, used) ?? 0;
  const unplaced = unplacedLeftovers(chosen, used);

  const update = (change: Partial<Portions>) => {
    const next = { ...chosen, ...change };
    setChosen({
      ...next,
      leftovers: fitLeftovers(next.leftovers, leftoverServings(next, used) ?? 0),
    });
  };
  const eatingOn = (date: IsoDate) =>
    chosen.leftovers.find((meal) => meal.date === date)?.servings ?? 0;
  const place = (date: IsoDate, count: number) => {
    // Første trykk legger et helt måltid på dagen. Deretter justeres det med én om gangen.
    const wanted = eatingOn(date) === 0 ? Math.min(Math.max(eating, 1), unplaced) : count;
    const others = chosen.leftovers.filter((meal) => meal.date !== date);
    update({
      leftovers: (wanted > 0 ? [...others, { date, servings: wanted }] : others).sort((a, b) =>
        a.date.localeCompare(b.date),
      ),
    });
  };
  // Dagene som passer, og dem brukeren alt har valgt.
  const days = [
    ...new Set([
      ...leftoverDays(cookingDay).filter((date) => canPlanOn(date, today)),
      ...seen.leftovers.map(({ date }) => date),
    ]),
  ].sort();

  const save = () => run(() => setPortions(seen, chosen), { onSuccess: () => onSaved(chosen) });

  if (waiting) {
    return (
      <ShoppingPreviewSheet
        waiting={waiting}
        subtitle={`${title}, ${portionCount(servings)}`}
        pending={pending}
        error={error}
        onBack={() => {
          clearError();
          cancel();
        }}
        onClose={onClose}
      />
    );
  }
  return (
    <Sheet title="Porsjoner og rester" subtitle={title} onClose={onClose} centered>
      <div className="emd-portions" aria-busy={pending}>
        <PortionRow label={cooked ? "Porsjoner du laget" : "Porsjoner du lager"}>
          <Stepper
            text={String(servings)}
            value={servings}
            min={Math.max(1, used)}
            max={MAX_SERVINGS}
            labels={{ fewer: "Lag færre porsjoner", more: "Lag flere porsjoner" }}
            onChange={(count) =>
              update({ servings: count, eating: Math.min(eating, count - used) })
            }
          />
        </PortionRow>
        <PortionRow label={cooked ? "Spist samme dag" : "Spises samme dag"}>
          <Stepper
            text={String(eating)}
            value={eating}
            min={0}
            max={servings - used}
            labels={{ fewer: "Spis færre samme dag", more: "Spis flere samme dag" }}
            onChange={(count) => update({ eating: count })}
          />
        </PortionRow>
        {used > 0 ? (
          <p className="em-muted">{portionCount(used)} er spist eller kastet senere.</p>
        ) : null}
        {left > 0 ? (
          <section aria-labelledby="rester">
            <h4 id="rester" className="em-cardtitle">
              {portionCount(left)} til overs
            </h4>
            {days.length > 0 ? (
              <ul className="emd-portions__days">
                {days.map((date) => {
                  const day = relativeDay(date, today);
                  const count = eatingOn(date);
                  return (
                    <li key={date}>
                      <PortionRow
                        label={day}
                        hint={
                          leftoverTiming(cookingDay, date) === "check" ? CHECK_FIRST : undefined
                        }
                      >
                        <Stepper
                          text={String(count)}
                          value={count}
                          min={0}
                          max={count + unplaced}
                          labels={{
                            fewer: `Færre rester ${day}`,
                            more: `Flere rester ${day}`,
                          }}
                          onChange={(next) => place(date, next)}
                        />
                      </PortionRow>
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {unplaced > 0 && days.length > 0 ? (
              <p className="em-muted">
                {unplaced} {portionWord(unplaced)} er ikke lagt på noen dag. Det kan du gjøre
                senere.
              </p>
            ) : null}
            <StorageAdvice />
          </section>
        ) : null}
        {error ? (
          <p className="em-formerror" role="alert">
            {error}
          </p>
        ) : null}
        <button
          type="button"
          className="em-btn em-btn--primary"
          disabled={pending}
          // Er retten laget, er varene alt brukt.
          onClick={() =>
            cooked ? save() : preview({ kind: "portions", id: seen.id, servings }, "Lagre", save)
          }
        >
          Lagre
        </button>
      </div>
    </Sheet>
  );
}

function PortionRow({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="emd-portions__row">
      <span className="emd-choice__name">
        {label}
        {hint ? <small>{hint}</small> : null}
      </span>
      {children}
    </div>
  );
}
