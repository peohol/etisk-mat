"use client";

import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import {
  feedbackKey,
  leftoverServings,
  type IsoDate,
  type SavedFeedback,
  type SeenPortions,
} from "@etisk-mat/domain";
import { Icon } from "@etisk-mat/ui";
import { markCooked, undoCooked, type MovedWhenCooked } from "@/app/kalender/actions";
import { FeedbackForm, feedbackText } from "@/components/calendar/FeedbackForm";
import { PortionsSheet } from "@/components/calendar/PortionsSheet";
import { useCalendarAction } from "@/components/calendar/useCalendarAction";
import { portionCount } from "@/lib/format-servings";
import { formatDay } from "@/lib/meal-calendar/dates";

/* Registreringen når en planlagt rett er ferdig: skjer av seg selv på «Ferdig!», og kan angres. */

export interface PlannedCooking {
  /** Retten i kalenderen. */
  dishId: string;
  /** Oppskriften som lages. Er retten byttet ut i kalenderen imens, registreres den ikke. */
  recipeId: string;
  /** Dagen matlagingen startet. */
  cookedOn: IsoDate;
  recipeTitle: string;
  recipeServings: number;
  /** Brukeren har valgt å notere tid, vanskelighet og smak. */
  tracksCooking: boolean;
}

type Outcome = "registered" | "undone";

interface CookedRegistration {
  /** Null til noe er lagret. */
  outcome: Outcome | null;
  pending: boolean;
  error: string | null;
  /** Satt når retten var planlagt til en senere dag. */
  moved: MovedWhenCooked | null;
  /** Porsjonene som er registrert, og som kan rettes. */
  portions: SeenPortions | null;
  setPortions(portions: SeenPortions): void;
  /** Notatet som er lagret for akkurat denne registreringen. */
  feedback: SavedFeedback | null;
  setFeedback(feedback: SavedFeedback | null): void;
  register(): void;
  undo(): void;
}

/** Uten en planlagt rett gjør `register` ingenting. */
export function useCookedRegistration(planned: PlannedCooking | null): CookedRegistration {
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [cookedId, setCookedId] = useState<string | null>(null);
  const [moved, setMoved] = useState<MovedWhenCooked | null>(null);
  const [portions, setPortions] = useState<SeenPortions | null>(null);
  const [feedback, setFeedback] = useState<SavedFeedback | null>(null);
  const { pending, error, run } = useCalendarAction();

  const registerNow = () => {
    if (!planned) return;
    run(() => markCooked(planned.dishId, planned.recipeId, planned.cookedOn), {
      onSuccess: (result) => {
        setCookedId(result.cookedId ?? null);
        setMoved(result.moved ?? null);
        setPortions(result.portions ?? null);
        setFeedback(result.feedback ?? null);
        setOutcome("registered");
      },
    });
  };
  const undo = () => {
    if (!cookedId) return;
    run(() => undoCooked(cookedId, moved?.moves), { onSuccess: () => setOutcome("undone") });
  };

  // Endres ikke underveis, så matlagingsmodusen kan bruke `register` uten å starte effektene sine på nytt.
  const latest = useRef(registerNow);
  latest.current = registerNow;
  const register = useCallback(() => latest.current(), []);

  return {
    outcome,
    pending,
    error,
    moved,
    portions,
    setPortions,
    feedback,
    setFeedback,
    register,
    undo,
  };
}

/** Skjemaet til noe er notert, og så notatet. Med `feedbackKey` som nøkkel starter det på nytt når notatet er et annet. */
function ReceiptFeedback({
  cookedId,
  saved,
  measuredMinutes,
  onSaved,
}: {
  cookedId: string;
  saved: SavedFeedback | null;
  measuredMinutes: number | null;
  onSaved: (saved: SavedFeedback | null) => void;
}) {
  const [editing, setEditing] = useState(saved === null);
  return editing || !saved ? (
    <FeedbackForm
      cookedId={cookedId}
      saved={saved}
      measuredMinutes={measuredMinutes}
      onSaved={onSaved}
    />
  ) : (
    <p className="emd-receipt__portions" role="status">
      <span className="em-muted">Notert: {feedbackText(saved)}</span>
      <button type="button" className="em-linkbtn" onClick={() => setEditing(true)}>
        Endre notatet
      </button>
    </p>
  );
}

export function CookedReceipt({
  planned,
  measuredMinutes,
  outcome,
  pending,
  error,
  moved,
  portions,
  setPortions,
  feedback,
  setFeedback,
  register,
  undo,
}: CookedRegistration & {
  planned: PlannedCooking;
  /** Tiden siden matlagingen startet. */
  measuredMinutes: number | null;
}) {
  const registered = outcome === "registered";
  const [editing, setEditing] = useState(false);
  const left = portions && leftoverServings(portions);
  return (
    <div className="emd-receipt">
      <p role="status">
        {pending ? (
          "Lagrer …"
        ) : registered ? (
          <>
            <Icon name="check" size={16} /> Registrert som laget
          </>
        ) : outcome === "undone" ? (
          "Registreringen er angret"
        ) : null}
      </p>
      {registered && moved ? (
        <p className="em-muted emd-receipt__moved">
          {moved.swappedWith
            ? `Rettene har byttet dag. ${moved.swappedWith.title} ligger nå på ${formatDay(moved.swappedWith.date)}.`
            : "Retten er flyttet til dagen du laget den."}{" "}
          <Link href="/kalender" className="em-link">
            Se kalenderen
          </Link>
        </p>
      ) : null}
      {registered && portions ? (
        <p className="emd-receipt__portions">
          {portions.servings === null ? null : (
            <span className="em-muted">
              {portionCount(portions.servings)}
              {left ? `, ${left} til overs` : ""}
            </span>
          )}
          <button type="button" className="em-linkbtn" onClick={() => setEditing(true)}>
            Porsjoner og rester
          </button>
        </p>
      ) : null}
      {registered && planned.tracksCooking && portions?.cookedId ? (
        <ReceiptFeedback
          key={feedbackKey(portions.cookedId, feedback)}
          cookedId={portions.cookedId}
          saved={feedback}
          measuredMinutes={measuredMinutes}
          onSaved={setFeedback}
        />
      ) : null}
      {editing && portions ? (
        <PortionsSheet
          title={planned.recipeTitle}
          seen={portions}
          cookingDay={planned.cookedOn}
          recipeServings={planned.recipeServings}
          today={planned.cookedOn}
          onSaved={(saved) => {
            setPortions({ ...portions, ...saved });
            setEditing(false);
          }}
          onClose={() => setEditing(false)}
        />
      ) : null}
      {error ? (
        <p className="em-formerror" role="alert">
          {error}
        </p>
      ) : null}
      <div className="emd-receipt__actions">
        <Link href="/" className="em-btn em-btn--primary em-btn--sm">
          Til forsiden
        </Link>
        <button
          type="button"
          className="em-btn em-btn--ghost em-btn--sm"
          disabled={pending}
          onClick={registered ? undo : register}
        >
          {registered ? "Angre" : error ? "Prøv igjen" : "Registrer som laget"}
        </button>
      </div>
    </div>
  );
}
