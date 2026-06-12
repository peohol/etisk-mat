"use client";

import { useState } from "react";

/* To passordfelt (nytt + gjenta) med LEVENDE tilbakemelding på om de er like, mens man skriver.
   Inndataene er kontrollerte (egen state) men submittes som vanlig via `name`, så server-
   handlingen leser dem fra FormData. Gjenbrukes i registrering, «glemt passord» og «endre
   passord». Server-siden validerer likheten på nytt – dette er kun en hjelp for brukeren. */

export function PasswordMatchFields({
  label = "Nytt passord",
  confirmLabel = "Gjenta nytt passord",
  name = "password",
  confirmName = "passwordConfirm",
  autoComplete = "new-password",
  minLength = 6,
}: {
  label?: string;
  confirmLabel?: string;
  name?: string;
  confirmName?: string;
  autoComplete?: "new-password";
  minLength?: number;
}) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const bothFilled = password.length > 0 && confirm.length > 0;
  const match = password === confirm;

  return (
    <>
      <label className="em-field">
        {label}
        <input
          type="password"
          name={name}
          required
          minLength={minLength}
          autoComplete={autoComplete}
          className="em-input"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </label>
      <label className="em-field">
        {confirmLabel}
        <input
          type="password"
          name={confirmName}
          required
          minLength={minLength}
          autoComplete={autoComplete}
          className="em-input"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          aria-describedby="password-match-hint"
        />
      </label>
      {bothFilled ? (
        <p
          id="password-match-hint"
          role="status"
          style={{ fontSize: 12.5, margin: 0, color: match ? "var(--em-good)" : "#9a3b2e" }}
        >
          {match ? "Passordene er like." : "Passordene er ikke like."}
        </p>
      ) : null}
    </>
  );
}
