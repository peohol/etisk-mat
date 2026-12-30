"use client";

import { useEffect } from "react";
import { describePageError } from "@/lib/page-error";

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

  const { title, text } = describePageError(error);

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
          // Fargene kommer fra enheten, for stilen til appen er ikke alltid lastet her.
          colorScheme: "light dark",
          background: "Canvas",
          color: "CanvasText",
        }}
      >
        <div style={{ maxWidth: 520, textAlign: "center" }}>
          <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0 }}>{title}</h1>
          <p style={{ marginTop: 12, lineHeight: 1.5 }}>{text}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              marginTop: 24,
              border: "none",
              borderRadius: 6,
              background: "CanvasText",
              color: "Canvas",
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
