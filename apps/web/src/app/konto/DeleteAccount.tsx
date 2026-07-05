"use client";

import { useState, useTransition } from "react";
import { deleteAccount } from "./actions";

/** Slett-konto med to-trinns bekreftelse + passord, så det ikke skjer ved et uhell eller uten eier. */
export function DeleteAccount() {
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function cancel() {
    setConfirming(false);
    setPassword("");
    setError(null);
  }

  function onDelete() {
    setError(null);
    startTransition(async () => {
      const result = await deleteAccount(password);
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
        Dette sletter kontoen din og alle data knyttet til den (vurderinger, favoritter, lagrede
        preferanser og handlelista). Handlingen kan ikke angres.
      </p>
      {error ? (
        <p className="em-formerror" style={{ marginTop: 8 }}>
          {error}
        </p>
      ) : null}
      {!confirming ? (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="em-btn em-btn--ghost em-btn--sm"
          style={{ marginTop: 12, color: "#9a3b2e", borderColor: "#d8b2a6" }}
        >
          Slett kontoen min
        </button>
      ) : (
        <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, maxWidth: 320 }}>
            <span className="em-muted" style={{ fontSize: 12.5 }}>
              Skriv inn passordet ditt for å bekrefte
            </span>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              disabled={pending}
              className="em-input"
              aria-label="Passord"
            />
          </label>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={onDelete}
              disabled={pending || password.length === 0}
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
