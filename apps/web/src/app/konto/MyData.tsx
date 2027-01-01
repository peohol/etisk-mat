"use client";

import { useRef, useState, useTransition } from "react";
import { clearMealHistory } from "@/app/kalender/actions";

/** Laste ned det man har lagret, og slette historikken uten å slette kontoen. */
export function MyData({ hasCalendar }: { hasCalendar: boolean }) {
  return (
    <div
      className="em-card em-card--pad"
      style={{ display: "flex", flexDirection: "column", gap: 18 }}
    >
      <div>
        <h2 className="em-display" style={{ fontSize: 17 }}>
          Dataene dine
        </h2>
        <p className="em-muted" style={{ fontSize: 13.5, marginTop: 4 }}>
          Last ned en fil med alt du har lagret: preferanser, favoritter, stjerner, kalender,
          notater og handleliste. Fila er privat, så ta vare på den deretter.
        </p>
        {/* En vanlig lenke, så nettleseren lagrer fila selv. */}
        <a
          href="/konto/mine-data"
          download
          className="em-btn em-btn--ghost em-btn--sm"
          style={{ marginTop: 12 }}
        >
          Last ned dataene mine
        </a>
      </div>
      {hasCalendar ? <ClearHistory /> : null}
    </div>
  );
}

function ClearHistory() {
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const start = useRef<HTMLButtonElement>(null);

  /** Bekreftelsen forsvinner, så fokus går tilbake til knappen som åpnet den. */
  function close() {
    setConfirming(false);
    setError(null);
    start.current?.focus();
  }

  function onClear() {
    setError(null);
    startTransition(async () => {
      const result = await clearMealHistory().catch(() => ({
        error: "Vi fikk ikke kontakt. Prøv igjen.",
      }));
      if (result.error) return setError(result.error);
      close();
      setDone(true);
    });
  }

  return (
    <div>
      <h3 className="em-cardtitle">Måltidshistorikk</h3>
      <p className="em-muted" style={{ fontSize: 13.5, marginTop: 4 }}>
        Slett det du har laget, spist og notert, og dagene som er passert i kalenderen. Planen fra i
        dag og fremover blir stående, men rester av retter som slettes, forsvinner også. Dette kan
        ikke angres.
      </p>
      {/* Knappen blir stående, og alt som dukker opp, kommer under den. Da treffer to raske trykk aldri «Ja, slett». */}
      <button
        ref={start}
        type="button"
        aria-expanded={confirming}
        onClick={() => {
          setDone(false);
          setConfirming(true);
        }}
        className="em-btn em-btn--ghost em-btn--sm"
        style={{ marginTop: 12 }}
      >
        Slett historikken
      </button>
      {confirming ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 12 }}>
          <button
            type="button"
            disabled={pending}
            onClick={close}
            className="em-btn em-btn--ghost em-btn--sm"
          >
            Avbryt
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={onClear}
            className="em-btn em-btn--ghost em-btn--sm"
            style={{ color: "var(--em-danger)" }}
          >
            {pending ? "Sletter …" : "Ja, slett historikken"}
          </button>
        </div>
      ) : null}
      {error ? (
        <p className="em-formerror" role="alert">
          {error}
        </p>
      ) : null}
      <p role="status" style={{ fontSize: 13.5, marginTop: 8 }}>
        {done ? "Historikken er slettet." : null}
      </p>
    </div>
  );
}
