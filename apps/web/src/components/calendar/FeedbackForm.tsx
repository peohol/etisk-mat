"use client";

import { useId, useState } from "react";
import { Difficulty, DishFeedback, NO_FEEDBACK, type SavedFeedback } from "@etisk-mat/domain";
import { RatingStarIcon } from "@etisk-mat/ui";
import { saveFeedback } from "@/app/kalender/actions";
import { useCalendarAction } from "./useCalendarAction";

const DIFFICULTY_LABELS: Readonly<Record<Difficulty, string>> = {
  easy: "Lett",
  medium: "Middels",
  hard: "Krevende",
};
const TASTES = [1, 2, 3, 4, 5] as const;

/** «45 min, middels, smak 4 av 5» */
export function feedbackText({ minutes, difficulty, taste }: DishFeedback): string {
  return [
    minutes === null ? null : `${minutes} min`,
    difficulty === null ? null : DIFFICULTY_LABELS[difficulty].toLowerCase(),
    taste === null ? null : `smak ${taste} av 5`,
  ]
    .filter(Boolean)
    .join(", ");
}

/** Tid, vanskelighet og smak for én matlaging. Alt er valgfritt, og et nytt trykk på samme valg tar det bort. */
export function FeedbackForm({
  cookedId,
  saved,
  measuredMinutes = null,
  onSaved,
}: {
  cookedId: string;
  /** Notatet brukeren ser nå. */
  saved: SavedFeedback | null;
  /** Tiden siden matlagingen startet, som forslag. */
  measuredMinutes?: number | null;
  onSaved: (saved: SavedFeedback | null) => void;
}) {
  const id = useId();
  // Det brukeren så da skjemaet ble åpnet, også om siden oppdateres imens.
  const [seenVersion] = useState(saved?.version ?? null);
  const [feedback, setFeedback] = useState<DishFeedback>(saved ?? NO_FEEDBACK);
  const { pending, error, run } = useCalendarAction();
  const update = (change: Partial<DishFeedback>) => setFeedback({ ...feedback, ...change });
  const { minutes, difficulty, taste } = feedback;

  return (
    <form
      className="emd-feedback"
      aria-busy={pending}
      onSubmit={(event) => {
        event.preventDefault();
        const chosen = DishFeedback.parse(feedback);
        run(() => saveFeedback(cookedId, seenVersion, chosen), {
          onSuccess: ({ version }) => onSaved(version ? { ...chosen, version } : null),
        });
      }}
    >
      <div className="emd-feedback__row">
        <label htmlFor={`${id}-tid`}>Tid brukt</label>
        <span className="emd-feedback__time">
          <input
            id={`${id}-tid`}
            className="em-input"
            type="number"
            inputMode="numeric"
            min={1}
            max={1440}
            step={1}
            value={minutes ?? ""}
            onChange={({ target }) =>
              update({ minutes: target.value === "" ? null : Math.trunc(target.valueAsNumber) })
            }
          />
          min
        </span>
        {measuredMinutes !== null && minutes !== measuredMinutes ? (
          <button
            type="button"
            className="em-linkbtn"
            onClick={() => update({ minutes: measuredMinutes })}
          >
            {measuredMinutes} min siden du startet
          </button>
        ) : null}
      </div>
      <div className="emd-feedback__row" role="group" aria-labelledby={`${id}-vansk`}>
        <span id={`${id}-vansk`}>Vanskelighet</span>
        <span className="em-seg">
          {Difficulty.options.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={difficulty === option}
              onClick={() => update({ difficulty: difficulty === option ? null : option })}
            >
              {DIFFICULTY_LABELS[option]}
            </button>
          ))}
        </span>
      </div>
      <div className="emd-feedback__row" role="group" aria-labelledby={`${id}-smak`}>
        <span id={`${id}-smak`}>Hvor god ble maten?</span>
        <span className="emd-feedback__stars">
          {TASTES.map((stars) => (
            <button
              key={stars}
              type="button"
              aria-label={`${stars} av 5`}
              aria-pressed={taste === stars}
              onClick={() => update({ taste: taste === stars ? null : stars })}
            >
              <RatingStarIcon
                size={24}
                fill={stars <= (taste ?? 0) ? "var(--em-accent-fg)" : "var(--em-line-strong)"}
              />
            </button>
          ))}
        </span>
      </div>
      {error ? (
        <p className="em-formerror" role="alert">
          {error}
        </p>
      ) : null}
      <div className="emd-feedback__row">
        <button type="submit" className="em-btn em-btn--ghost em-btn--sm" disabled={pending}>
          Lagre notatet
        </button>
        <span className="em-faint">Bare du ser dette.</span>
      </div>
    </form>
  );
}
