"use client";

import { useState, useTransition } from "react";
import { answerQrLogin } from "../qr-actions";

const OUTCOMES = {
  approved: "Ferdig. Den andre enheten logges inn nå, og du kan lukke denne siden.",
  denied: "Innloggingen er avslått. Den andre enheten ble ikke logget inn.",
} as const;

/** Mobilens svar på QR-koden. Å velge tallet er selve godkjenningen, så det trengs ingen egen knapp. */
export function ApproveDevice({
  secret,
  email,
  device,
  choices,
}: {
  secret: string;
  email: string;
  device: string;
  choices: number[];
}) {
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function answer(chosen: number | null) {
    startTransition(async () => {
      const result = await answerQrLogin(secret, chosen);
      setMessage(result.outcome ? OUTCOMES[result.outcome] : (result.error ?? null));
    });
  }

  if (message) {
    return (
      <p role="status" style={{ fontSize: 14.5, margin: 0, lineHeight: 1.5 }}>
        {message}
      </p>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <p style={{ fontSize: 14.5, margin: 0, lineHeight: 1.5 }}>
        <strong>{device}</strong> vil logge inn som <strong>{email}</strong>. Trykk på tallet som
        står på den skjermen.
      </p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
        {choices.map((choice) => (
          <button
            key={choice}
            type="button"
            disabled={pending}
            onClick={() => answer(choice)}
            className="em-btn em-btn--ghost"
            style={{ fontSize: 24, minHeight: 64 }}
          >
            {choice}
          </button>
        ))}
      </div>
      <p className="em-muted" style={{ fontSize: 13, margin: 0, lineHeight: 1.5 }}>
        Godkjenn bare hvis du selv sitter ved den andre enheten. Har noen sendt deg koden, avslår
        du.
      </p>
      <button
        type="button"
        disabled={pending}
        onClick={() => answer(null)}
        className="em-btn em-btn--ghost em-btn--block"
      >
        Avslå
      </button>
    </div>
  );
}
