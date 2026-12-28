"use client";

import { useState, useTransition } from "react";
import { RESEND_WAIT_SECONDS } from "@/lib/auth/login-code";
import { deleteAccount, sendDeletionCode } from "./actions";
import { CodeField } from "./CodeField";

/** Sletting bekreftes med en ny engangskode på e-post, så det ikke skjer ved et uhell eller uten eier. */
export function DeleteAccount() {
  const [confirming, setConfirming] = useState(false);
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function cancel() {
    setConfirming(false);
    setCode("");
    setError(null);
  }

  function onStart() {
    setError(null);
    // Avbrøt man nettopp, gjelder koden fortsatt, og det går ikke an å få en ny ennå.
    if (sentAt !== null && Date.now() - sentAt < RESEND_WAIT_SECONDS * 1000) {
      setConfirming(true);
      return;
    }
    startTransition(async () => {
      const result = await sendDeletionCode();
      if (result.error) {
        setError(result.error);
        return;
      }
      setSentAt(Date.now());
      setConfirming(true);
    });
  }

  function onDelete() {
    setError(null);
    startTransition(async () => {
      const result = await deleteAccount(code);
      // Ved suksess redirecter server-handlingen; vi kommer hit kun ved feil.
      if (result?.error) setError(result.error);
    });
  }

  return (
    <div className="em-card em-card--pad">
      <h2 className="em-display" style={{ fontSize: 16.5, color: "#9a3b2e" }}>
        Slett konto
      </h2>
      <p
        className="em-muted"
        style={{ fontSize: 13, marginTop: 4, maxWidth: 560, lineHeight: 1.5 }}
      >
        Dette sletter kontoen din og alle data knyttet til den (vurderinger, favoritter, kalender,
        lagrede preferanser og handlelista). Handlingen kan ikke angres.
      </p>
      {error ? (
        <p className="em-formerror" style={{ marginTop: 8 }}>
          {error}
        </p>
      ) : null}
      {!confirming ? (
        <button
          type="button"
          onClick={onStart}
          disabled={pending}
          className="em-btn em-btn--ghost em-btn--sm"
          style={{ marginTop: 12, color: "#9a3b2e", borderColor: "#d8b2a6" }}
        >
          {pending ? "Vent litt …" : "Slett kontoen min"}
        </button>
      ) : (
        <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
          <p style={{ fontSize: 13, margin: 0, lineHeight: 1.5 }}>
            Vi har sendt en kode til e-posten din. Skriv den inn for å bekrefte.
          </p>
          <div style={{ maxWidth: 320 }}>
            <CodeField value={code} onChange={setCode} disabled={pending} />
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={onDelete}
              disabled={pending || code.trim().length === 0}
              className="em-btn em-btn--primary em-btn--sm"
              style={{ background: "#9a3b2e", borderColor: "#9a3b2e" }}
            >
              {pending ? "Sletter …" : "Ja, slett alt permanent"}
            </button>
            <button
              type="button"
              onClick={cancel}
              disabled={pending}
              className="em-btn em-btn--ghost em-btn--sm"
            >
              Avbryt
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
