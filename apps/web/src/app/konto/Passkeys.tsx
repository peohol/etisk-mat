"use client";

import { useEffect, useState, useTransition } from "react";
import { startRegistration } from "@simplewebauthn/browser";
import type { AuthResult } from "@/lib/auth/auth-result";
import { browserSupportsWebAuthn, passkeyCeremonyError } from "@/lib/auth/passkey-client";
import {
  deletePasskey,
  finishPasskeyRegistration,
  startPasskeyRegistration,
} from "./passkey-actions";

export interface PasskeyView {
  id: string;
  name: string;
  /** «Lagt til 27. desember 2026» */
  detail: string;
}

/** Legge til og slette passkeys på kontosiden. */
export function Passkeys({ passkeys }: { passkeys: PasskeyView[] }) {
  const [supported, setSupported] = useState(true);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  useEffect(() => setSupported(browserSupportsWebAuthn()), []);

  function run(action: () => Promise<AuthResult>) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await action();
        setError(result.error ?? null);
        if (!result.error) setDeleting(null);
      } catch (cause) {
        setError(passkeyCeremonyError(cause));
      }
    });
  }

  async function register(): Promise<AuthResult> {
    const challenge = await startPasskeyRegistration();
    if ("error" in challenge) return challenge;
    const credential = await startRegistration({ optionsJSON: challenge.options });
    return finishPasskeyRegistration(challenge.challengeId, credential);
  }

  return (
    <div
      className="em-card em-card--pad"
      style={{ display: "flex", flexDirection: "column", gap: 12 }}
    >
      <div>
        <h2 className="em-display" style={{ fontSize: 17 }}>
          Passkey
        </h2>
        <p className="em-muted" style={{ fontSize: 13.5, marginTop: 4, lineHeight: 1.5 }}>
          Logg inn med fingeravtrykk, ansikt eller skjermlås i stedet for kode på e-post. Koden
          virker fortsatt. Mister du en enhet, sletter du passkeyen her, for «Logg ut på alle
          enheter» gjør ikke det.
        </p>
      </div>
      {passkeys.length > 0 ? (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>
          {passkeys.map((passkey) => (
            <li
              key={passkey.id}
              style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}
            >
              <span style={{ flex: "1 1 180px", fontSize: 14 }}>
                <strong>{passkey.name}</strong>
                <span className="em-muted" style={{ display: "block", fontSize: 12.5 }}>
                  {passkey.detail}
                </span>
              </span>
              {deleting === passkey.id ? (
                <>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => run(() => deletePasskey(passkey.id))}
                    className="em-btn em-btn--ghost em-btn--sm"
                    style={{ color: "#9a3b2e", borderColor: "#d8b2a6" }}
                  >
                    Ja, slett
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => setDeleting(null)}
                    className="em-btn em-btn--ghost em-btn--sm"
                  >
                    Avbryt
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => setDeleting(passkey.id)}
                  aria-label={`Slett passkeyen ${passkey.name}`}
                  className="em-btn em-btn--ghost em-btn--sm"
                >
                  Slett
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {error ? (
        <p className="em-formerror" role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      ) : null}
      {supported ? (
        <div>
          <button
            type="button"
            disabled={pending}
            onClick={() => run(register)}
            className="em-btn em-btn--primary em-btn--sm"
          >
            {pending ? "Vent litt …" : "Legg til passkey"}
          </button>
        </div>
      ) : (
        <p className="em-muted" style={{ fontSize: 13, margin: 0 }}>
          Denne nettleseren støtter ikke passkey.
        </p>
      )}
    </div>
  );
}
