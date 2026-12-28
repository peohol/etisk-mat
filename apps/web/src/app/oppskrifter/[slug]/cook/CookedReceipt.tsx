"use client";

import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import type { IsoDate } from "@etisk-mat/domain";
import { Icon } from "@etisk-mat/ui";
import { markCooked, undoCooked } from "@/app/kalender/actions";
import { useCalendarAction } from "@/components/calendar/useCalendarAction";

/* Registreringen når en planlagt rett er ferdig: skjer av seg selv på «Ferdig!», og kan angres. */

export interface PlannedCooking {
  /** Retten i kalenderen. */
  dishId: string;
  /** Dagen matlagingen startet. */
  cookedOn: IsoDate;
}

type Outcome = "registered" | "undone";

interface CookedRegistration {
  /** Null til noe er lagret. */
  outcome: Outcome | null;
  pending: boolean;
  error: string | null;
  register(): void;
  undo(): void;
}

/** Uten en planlagt rett gjør `register` ingenting. */
export function useCookedRegistration(planned: PlannedCooking | null): CookedRegistration {
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [cookedId, setCookedId] = useState<string | null>(null);
  const { pending, error, run } = useCalendarAction();

  const registerNow = () => {
    if (!planned) return;
    run(() => markCooked(planned.dishId, planned.cookedOn), {
      onSuccess: (result) => {
        setCookedId(result.cookedId ?? null);
        setOutcome("registered");
      },
    });
  };
  const undo = () => {
    if (cookedId) run(() => undoCooked(cookedId), { onSuccess: () => setOutcome("undone") });
  };

  // Endres ikke underveis, så matlagingsmodusen kan bruke `register` uten å starte effektene sine på nytt.
  const latest = useRef(registerNow);
  latest.current = registerNow;
  const register = useCallback(() => latest.current(), []);

  return { outcome, pending, error, register, undo };
}

export function CookedReceipt({ outcome, pending, error, register, undo }: CookedRegistration) {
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
