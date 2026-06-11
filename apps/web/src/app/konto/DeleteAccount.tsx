"use client";

import { useState, useTransition } from "react";
import { deleteAccount } from "./actions";

/** Slett-konto med to-trinns bekreftelse, så det ikke skjer ved et uhell. */
export function DeleteAccount() {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onDelete() {
    setError(null);
    startTransition(async () => {
      const result = await deleteAccount();
      // Ved suksess redirecter server-handlingen; vi kommer hit kun ved feil.
      if (result?.error) setError(result.error);
    });
  }

  return (
    <div className="mt-8 border-t border-gray-200 pt-4">
      <h2 className="text-base font-semibold text-red-800">Slett konto</h2>
      <p className="mt-1 text-sm text-gray-600">
        Dette sletter kontoen din og alle data knyttet til den (vurderinger, favoritter og lagrede
        preferanser). Handlingen kan ikke angres.
      </p>
      {error ? <p className="mt-2 text-sm text-red-700">{error}</p> : null}
      {!confirming ? (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="em-btn mt-3 border-red-300 text-red-800"
        >
          Slett kontoen min
        </button>
      ) : (
        <div className="mt-3 flex items-center gap-3">
          <button
            type="button"
            onClick={onDelete}
            disabled={pending}
            className="em-btn em-btn--primary"
            style={{ background: "#b91c1c", borderColor: "#b91c1c" }}
          >
            {pending ? "Sletter…" : "Ja, slett alt permanent"}
          </button>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            disabled={pending}
            className="em-btn"
          >
            Avbryt
          </button>
        </div>
      )}
    </div>
  );
}
