"use client";

import { useEffect } from "react";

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

  // «Utdatert side»-tilfellet: nettleseren hadde en eldre versjon lastet da en ny versjon ble
  // publisert. Da hjelper det å laste inn på nytt (henter den nye versjonen).
  const isStale =
    /server action/i.test(error.message) ||
    /was not found on the server/i.test(error.message) ||
    error.name === "UnrecognizedActionError";

  return (
    <div className="mx-auto max-w-lg px-4 py-16 text-center">
      <h1 className="text-2xl font-bold text-gray-900">
        {isStale ? "Siden ble oppdatert" : "Noe gikk galt"}
      </h1>
      <p className="mt-3 text-gray-700">
        {isStale
          ? "En nyere versjon av siden er tilgjengelig. Last inn siden på nytt, så kan du fortsette der du var – det du fylte inn ble ikke lagret."
          : "Vi klarte ikke å vise denne siden akkurat nå. Prøv å laste den inn på nytt."}
      </p>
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
