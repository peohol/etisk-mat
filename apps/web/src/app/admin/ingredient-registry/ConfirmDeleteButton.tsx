"use client";

import { useState } from "react";

/**
 * To-trinns bekreftelse for en permanent sletting, slik at det ikke skjer ved et uhell. Selve
 * submit-knappen poster det omsluttende `<form action={…}>` (server-handling) – komponenten styrer
 * bare visningen av bekreftelsessteget.
 */
export function ConfirmDeleteButton({
  label = "Slett",
  confirmLabel = "Ja, slett permanent",
}: {
  label?: string;
  confirmLabel?: string;
}) {
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="rounded border border-red-300 px-3 py-1 text-sm font-medium text-red-700 hover:bg-red-50"
      >
        {label}
      </button>
    );
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="submit"
        className="rounded bg-red-600 px-3 py-1 text-sm font-medium text-white hover:bg-red-700"
      >
        {confirmLabel}
      </button>
      <button
        type="button"
        onClick={() => setConfirming(false)}
        className="rounded border border-gray-300 px-3 py-1 text-sm font-medium text-gray-700 hover:bg-gray-50"
      >
        Avbryt
      </button>
    </span>
  );
}
