"use client";

import { useEffect, useState, useTransition } from "react";
import { startAuthentication } from "@simplewebauthn/browser";
import { browserSupportsWebAuthn, passkeyCeremonyError } from "@/lib/auth/passkey-client";
import { finishPasskeyLogin, startPasskeyLogin } from "./passkey-actions";

/** Nettleseren finner selv riktig konto, så man trenger ikke skrive e-postadressen. */
export function PasskeyLogin({
  next,
  onError,
}: {
  next?: string;
  onError: (message: string | null) => void;
}) {
  const [supported, setSupported] = useState(false);
  const [pending, startTransition] = useTransition();
  useEffect(() => setSupported(browserSupportsWebAuthn()), []);

  function login() {
    onError(null);
    startTransition(async () => {
      const challenge = await startPasskeyLogin();
      if ("error" in challenge) return onError(challenge.error);
      try {
        const credential = await startAuthentication({ optionsJSON: challenge.options });
        const result = await finishPasskeyLogin(challenge.challengeId, credential, next);
        // Ved suksess sender serveren brukeren videre.
        if (result?.error) onError(result.error);
      } catch (error) {
        onError(passkeyCeremonyError(error));
      }
    });
  }

  if (!supported) return null;
  return (
    <button
      type="button"
      onClick={login}
      disabled={pending}
      className="em-btn em-btn--ghost em-btn--block"
    >
      {pending ? "Vent litt …" : "Bruk passkey"}
    </button>
  );
}
