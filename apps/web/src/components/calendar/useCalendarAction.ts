"use client";

import { useState, useTransition } from "react";
import { useExample } from "@/lib/example";
import type { CalendarResult } from "@/app/kalender/actions";

const OFFLINE = "Fikk ikke kontakt. Sjekk nettet og prøv igjen.";

/** Kjører en endring i kalenderen: ett trykk om gangen, og en feil vises der brukeren trykket. */
export function useCalendarAction() {
  const example = useExample();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function run<Result extends CalendarResult>(
    action: () => Promise<Result>,
    { before, onSuccess }: { before?: () => void; onSuccess?: (result: Result) => void } = {},
  ) {
    if (pending || example) return;
    setError(null);
    startTransition(async () => {
      before?.();
      const result = await action().catch(() => null);
      if (!result) setError(OFFLINE);
      else if (result.error) setError(result.error);
      else onSuccess?.(result);
    });
  }

  return { pending, error, run };
}
