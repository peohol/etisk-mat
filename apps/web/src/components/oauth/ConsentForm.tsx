"use client";

import { useState } from "react";
import { useActionLoading } from "@/components/NavigationLoader";
import type { ConsentAnswer } from "@/lib/oauth/server";

/**
 * Ja eller nei til at en KI-tjeneste kobles til. Klienten navigerer selv, fordi nettsidens innholdsregler
 * (form-action) ikke lar et skjema føre til et annet nettsted.
 */
export function ConsentForm({
  onAnswer,
}: {
  onAnswer: (approved: boolean) => Promise<ConsentAnswer>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useActionLoading(busy);

  async function answer(approved: boolean) {
    setBusy(true);
    setError(null);
    try {
      const result = await onAnswer(approved);
      if ("url" in result) {
        window.location.assign(result.url);
        return;
      }
      setError(result.error);
    } catch {
      setError("Fikk ikke svar fra serveren. Prøv igjen.");
    }
    setBusy(false);
  }

  return (
    <div>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className="em-btn em-btn--primary"
          disabled={busy}
          onClick={() => answer(true)}
        >
          Koble til
        </button>
        <button
          type="button"
          className="em-btn em-btn--ghost"
          disabled={busy}
          onClick={() => answer(false)}
        >
          Avbryt
        </button>
      </div>
      {error ? (
        <p className="em-formerror mt-3" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
