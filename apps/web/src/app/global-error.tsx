"use client";

import { useEffect } from "react";

/**
 * Global feilgrense (ytterste sikkerhetsnett i App Router). Fanger unntak som skjer i rot-layouten
 * eller utenfor mer spesifikke `error.tsx`-grenser, og erstatter hele siden – derfor må den rendre
 * egne `<html>`/`<body>`. Viser en vennlig, ikke-teknisk beskjed med «last inn på nytt», i stedet for
 * Next sin rå «Application error»-hvitskjerm. Dekker bl.a. «utdatert» server-handling etter en ny deploy.
 */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error("Uventet feil:", error);
  }, [error]);

  const isStale =
    /server action/i.test(error.message) ||
    /was not found on the server/i.test(error.message) ||
    error.name === "UnrecognizedActionError";

  return (
    <html lang="nb">
      <body
        style={{
          fontFamily: "system-ui, sans-serif",
          display: "flex",
          minHeight: "100vh",
          alignItems: "center",
          justifyContent: "center",
          margin: 0,
          padding: "24px",
          background: "#fafafa",
          color: "#1a1a1a",
        }}
      >
        <div style={{ maxWidth: 520, textAlign: "center" }}>
          <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0 }}>
            {isStale ? "Siden ble oppdatert" : "Noe gikk galt"}
          </h1>
          <p style={{ marginTop: 12, lineHeight: 1.5, color: "#444" }}>
            {isStale
              ? "En nyere versjon av siden er tilgjengelig. Last inn siden på nytt for å fortsette – det du fylte inn ble ikke lagret."
              : "Vi klarte ikke å vise siden akkurat nå. Prøv å laste den inn på nytt."}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              marginTop: 24,
              border: "none",
              borderRadius: 6,
              background: "#1a1a1a",
              color: "#fff",
              padding: "10px 18px",
              fontSize: 14,
              fontWeight: 500,
              cursor: "pointer",
            }}
          >
            Last inn siden på nytt
          </button>
        </div>
      </body>
    </html>
  );
}
