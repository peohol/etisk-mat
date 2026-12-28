"use client";

import { useState } from "react";
import { leftoverTiming, usableLeftovers, type IsoDate } from "@etisk-mat/domain";
import { Sheet } from "@etisk-mat/ui";
import { handleLeftovers, undoLeftoverUse } from "@/app/kalender/actions";
import { Stepper } from "@/components/Stepper";
import { portionCount } from "@/lib/format-servings";
import { relativeDay } from "@/lib/meal-calendar/dates";
import type { KnownDish } from "@/lib/meal-calendar/server";
import { lowerFirst } from "@/lib/text";
import { useAnnounce } from "./CalendarNotices";
import { EditPortions } from "./EditPortions";
import { CHECK_FIRST } from "./StorageAdvice";
import { useCalendarAction } from "./useCalendarAction";

/** Restene som ikke er lagt på noen dag. Må stå inne i `CalendarNotices`. */
export function LeftoversToUse({
  dishes,
  today,
}: {
  dishes: readonly KnownDish[];
  today: IsoDate;
}) {
  if (dishes.length === 0) return null;
  return (
    <section className="emd-leftovers" aria-labelledby="rester-a-bruke">
      <h2 id="rester-a-bruke" className="em-cardtitle">
        Rester du kan bruke
      </h2>
      <ul>
        {dishes.map((dish) => (
          <Leftovers key={dish.id} dish={dish} today={today} />
        ))}
      </ul>
    </section>
  );
}

function Leftovers({ dish, today }: { dish: KnownDish; today: IsoDate }) {
  const [view, setView] = useState<"use" | "plan" | null>(null);
  const left = usableLeftovers(dish, today);
  const cookedOn = dish.cooked!.on;
  const close = () => setView(null);

  return (
    <li>
      <span className="emd-choice__name">
        {portionCount(left)} {lowerFirst(dish.recipe.title)}
        <small>
          Laget {relativeDay(cookedOn, today)}
          {leftoverTiming(cookedOn, today) === "check" ? `. ${CHECK_FIRST}` : ""}
        </small>
      </span>
      <button
        type="button"
        className="em-btn em-btn--ghost em-btn--sm"
        aria-label={`Bruk restene av ${lowerFirst(dish.recipe.title)}`}
        onClick={() => setView("use")}
      >
        Bruk restene
      </button>
      {view === "use" ? (
        <UseLeftovers dish={dish} left={left} onPlan={() => setView("plan")} onClose={close} />
      ) : view === "plan" ? (
        <EditPortions dish={dish} today={today} onClose={close} />
      ) : null}
    </li>
  );
}

const KINDS = [
  { kind: "eaten", label: "Spist i dag", done: "spist" },
  { kind: "discarded", label: "Kastet", done: "kastet" },
] as const;

function UseLeftovers({
  dish,
  left,
  onPlan,
  onClose,
}: {
  dish: KnownDish;
  left: number;
  onPlan: () => void;
  onClose: () => void;
}) {
  const [count, setCount] = useState(left);
  const announce = useAnnounce();
  const { pending, run } = useCalendarAction();

  return (
    <Sheet title="Bruk restene" subtitle={dish.recipe.title} onClose={onClose} centered>
      <div className="emd-portions" aria-busy={pending}>
        {left > 1 ? (
          <div className="emd-portions__row">
            <span className="emd-choice__name">Porsjoner</span>
            <Stepper
              text={String(count)}
              value={count}
              min={1}
              max={left}
              labels={{ fewer: "Færre porsjoner", more: "Flere porsjoner" }}
              onChange={setCount}
            />
          </div>
        ) : null}
        <div className="emd-portions__actions">
          {KINDS.map(({ kind, label, done }) => (
            <button
              key={kind}
              type="button"
              className={`em-btn ${kind === "eaten" ? "em-btn--primary" : "em-btn--ghost"}`}
              disabled={pending}
              onClick={() =>
                run(() => handleLeftovers(dish.id, left, kind, count), {
                  onSuccess: ({ useId }) => {
                    onClose();
                    announce({
                      text: `${portionCount(count)} er registrert som ${done}.`,
                      undo: useId ? () => undoLeftoverUse(useId) : undefined,
                    });
                  },
                  onError: (text) => {
                    onClose();
                    announce({ text });
                  },
                })
              }
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            className="em-btn em-btn--ghost"
            disabled={pending}
            onClick={onPlan}
          >
            Legg på en dag
          </button>
        </div>
      </div>
    </Sheet>
  );
}
