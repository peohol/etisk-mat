"use client";

import { useId, useState } from "react";
import type { RecipeStep, StepKind } from "@etisk-mat/domain";
import { Icon } from "@etisk-mat/ui";
import { enteredSeconds, formatClock, isPaused, secondsLeft, type CookingTimer } from "./timers";

/** Steg der noe står og koker, steker eller hviler. Koketiden kan stå på pakken og ikke i oppskriften. */
const HAS_DURATION: ReadonlySet<StepKind> = new Set(["cook", "bake", "wait", "rest"]);

/** Timeren til steget: start den, eller se hvor lenge den har igjen. Andre timere går uforstyrret videre. */
export function StepTimer({
  step,
  title,
  timer,
  now,
  onStart,
}: {
  step: RecipeStep;
  /** Navnet på en timer kokken setter selv. */
  title: string;
  /** Timeren som er startet for steget, også når den er ferdig. */
  timer: CookingTimer | undefined;
  now: number;
  onStart: (stepId: string, label: string, seconds: number) => void;
}) {
  const inputId = useId();
  const [minutes, setMinutes] = useState<string | null>(null);

  if (timer && !timer.done) {
    return (
      <div className="emd-cook__runningtimer">
        <p className="emd-cook__timerbtn is-running">
          <Icon name="clock" size={15} mono /> {formatClock(secondsLeft(timer, now))} igjen
          {isPaused(timer) ? ", på pause" : ""}
        </p>
        <p className="emd-cook__timernote">
          Den ringer bare når denne siden er åpen og skjermen er på.
        </p>
      </div>
    );
  }
  if (step.timer) {
    const { durationSeconds, label } = step.timer;
    return (
      <button
        type="button"
        className="emd-cook__timerbtn"
        onClick={() => onStart(step.id, label, durationSeconds)}
      >
        <Icon name="clock" size={15} mono /> Start timer ({formatClock(durationSeconds)})
      </button>
    );
  }
  if (!HAS_DURATION.has(step.kind)) return null;
  if (minutes === null) {
    return (
      <button type="button" className="emd-cook__owntimer" onClick={() => setMinutes("")}>
        <Icon name="clock" size={14} mono /> Sett egen timer
      </button>
    );
  }
  const seconds = enteredSeconds(minutes);
  return (
    <form
      className="emd-cook__timerform"
      onSubmit={(event) => {
        event.preventDefault();
        if (seconds === undefined) return;
        onStart(step.id, title, seconds);
        setMinutes(null);
      }}
    >
      <label htmlFor={inputId}>Minutter</label>
      <input
        id={inputId}
        className="em-input"
        inputMode="decimal"
        autoComplete="off"
        autoFocus
        value={minutes}
        onChange={(event) => setMinutes(event.target.value)}
      />
      <button type="submit" className="emd-cook__timerbtn" disabled={seconds === undefined}>
        Start timer
      </button>
    </form>
  );
}
