"use client";

import { useEffect } from "react";
import { describePageError } from "@/lib/page-error";

/**
 * Feilgrense for admin-flaten. Fanger klient-unntak (inkl. «utdatert» server-handling etter en ny
 * deploy: `UnrecognizedActionError: Server Action … was not found on the server`) og viser en vennlig,
 * ikke-teknisk beskjed med en «last inn på nytt»-knapp – i stedet for den rå «Application error»-
 * hvitskjermen. Admin er en ikke-teknisk innholdsredaktør (CLAUDE.md), så språket er dagligdags.
 */
export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Logg til konsollen for feilsøking; ingen sensitiv info vises til brukeren.
    console.error("Admin-feil:", error);
  }, [error]);

  const { title, text } = describePageError(error);

  return (
    <div className="mx-auto max-w-lg px-4 py-16 text-center">
      <h1 className="text-2xl font-bold text-gray-900">{title}</h1>
      <p className="mt-3 text-gray-700">{text}</p>
      <div className="mt-6 flex justify-center gap-3">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700"
        >
          Last inn siden på nytt
        </button>
        <button
          type="button"
          onClick={() => reset()}
          className="rounded border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          Prøv igjen
        </button>
      </div>
    </div>
  );
}
