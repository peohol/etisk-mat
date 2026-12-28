"use client";

import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import type { IsoDate } from "@etisk-mat/domain";
import { Icon } from "@etisk-mat/ui";
import { markCooked, undoCooked, type MovedWhenCooked } from "@/app/kalender/actions";
import { useCalendarAction } from "@/components/calendar/useCalendarAction";
import { formatDay } from "@/lib/meal-calendar/dates";

/* Registreringen når en planlagt rett er ferdig: skjer av seg selv på «Ferdig!», og kan angres. */

export interface PlannedCooking {
  /** Retten i kalenderen. */
  dishId: string;
  /** Oppskriften som lages. Er retten byttet ut i kalenderen imens, registreres den ikke. */
  recipeId: string;
  /** Dagen matlagingen startet. */
  cookedOn: IsoDate;
}

type Outcome = "registered" | "undone";

interface CookedRegistration {
  /** Null til noe er lagret. */
  outcome: Outcome | null;
  pending: boolean;
  error: string | null;
  /** Satt når retten var planlagt til en senere dag. */
  moved: MovedWhenCooked | null;
  register(): void;
  undo(): void;
}

/** Uten en planlagt rett gjør `register` ingenting. */
export function useCookedRegistration(planned: PlannedCooking | null): CookedRegistration {
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [cookedId, setCookedId] = useState<string | null>(null);
  const [moved, setMoved] = useState<MovedWhenCooked | null>(null);
  const { pending, error, run } = useCalendarAction();

  const registerNow = () => {
    if (!planned) return;
    run(() => markCooked(planned.dishId, planned.recipeId, planned.cookedOn), {
      onSuccess: (result) => {
        setCookedId(result.cookedId ?? null);
        setMoved(result.moved ?? null);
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

  return { outcome, pending, error, moved, register, undo };
}

export function CookedReceipt({
  outcome,
  pending,
  error,
  moved,
  register,
  undo,
}: CookedRegistration) {
  const registered = outcome === "registered";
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
