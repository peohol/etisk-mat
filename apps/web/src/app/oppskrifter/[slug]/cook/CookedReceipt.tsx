"use client";

import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import type { IsoDate } from "@etisk-mat/domain";
import { Icon } from "@etisk-mat/ui";
import { markCooked, undoCooked, type CalendarResult } from "@/app/kalender/actions";
import { useCalendarAction } from "@/components/calendar/useCalendarAction";

/* Registreringen når en planlagt rett er ferdig: skjer av seg selv på «Ferdig!», og kan angres. */

export interface PlannedCooking {
  /** Retten i kalenderen. */
  dishId: string;
  /** Dagen matlagingen startet. */
  cookedOn: IsoDate;
}

interface CookedRegistration {
  /** Er retten registrert som laget akkurat nå? */
  registered: boolean;
  pending: boolean;
  error: string | null;
  register(): void;
  undo(): void;
}

/** Uten en planlagt rett gjør `register` ingenting. */
export function useCookedRegistration(planned: PlannedCooking | null): CookedRegistration {
  const [registered, setRegistered] = useState(false);
  const { pending, error, run } = useCalendarAction();
  // Endres ikke underveis, så matlagingsmodusen kan bruke `register` uten å starte effektene sine på nytt.
  const latest = useRef({ planned, run });
  latest.current = { planned, run };

  const change = useCallback(
    (action: (planned: PlannedCooking) => Promise<CalendarResult>, result: boolean) => {
      const { planned: cooking, run: runAction } = latest.current;
      if (cooking) runAction(() => action(cooking), { onSuccess: () => setRegistered(result) });
    },
    [],
  );
  const register = useCallback(
    () => change(({ dishId, cookedOn }) => markCooked(dishId, cookedOn), true),
    [change],
  );
  const undo = useCallback(() => change(({ dishId }) => undoCooked(dishId), false), [change]);

  return { registered, pending, error, register, undo };
}

export function CookedReceipt({ registered, pending, error, register, undo }: CookedRegistration) {
  return (
    <div className="emd-receipt">
      <p role="status">
        {pending ? (
          "Lagrer …"
        ) : registered ? (
          <>
            <Icon name="check" size={16} /> Registrert som laget
          </>
        ) : error ? null : (
          "Retten er ikke registrert som laget"
        )}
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
