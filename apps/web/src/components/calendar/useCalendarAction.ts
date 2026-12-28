"use client";

import { useState, useTransition } from "react";
import type { CalendarResult } from "@/app/kalender/actions";

const OFFLINE = "Fikk ikke kontakt. Sjekk nettet og prøv igjen.";

/** Kjører en endring i kalenderen: ett trykk om gangen, og en feil vises der brukeren trykket. */
export function useCalendarAction() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function run(
    action: () => Promise<CalendarResult>,
    { before, onSuccess }: { before?: () => void; onSuccess?: () => void } = {},
  ) {
    if (pending) return;
    setError(null);
    startTransition(async () => {
      before?.();
      const result = await action().catch((): CalendarResult => ({ error: OFFLINE }));
      if (result.error) setError(result.error);
      else onSuccess?.();
    });
  }

  return { pending, error, run };
}
