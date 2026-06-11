"use client";

import { useActionState, useState } from "react";
import { signIn, signUp, type AuthFormState } from "./actions";

const INITIAL: AuthFormState = {};

/** Innloggings-/registreringsskjema. Kun e-post + passord – ingen andre personopplysninger.
    Skjemaet ligger i et kort med «Logg inn»/«Ny konto» som flapper festet øverst, så det er
    tydelig hvilken modus man står i. */
export function AuthForms() {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [signInState, signInAction, signInPending] = useActionState(signIn, INITIAL);
  const [signUpState, signUpAction, signUpPending] = useActionState(signUp, INITIAL);

  const state = mode === "signin" ? signInState : signUpState;
  const pending = mode === "signin" ? signInPending : signUpPending;

  return (
    <div style={{ maxWidth: 420 }}>
      <div className="em-flaps" role="tablist" aria-label="Innlogging eller registrering">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "signin"}
          className="em-flap"
          onClick={() => setMode("signin")}
        >
          Logg inn
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "signup"}
          className="em-flap"
          onClick={() => setMode("signup")}
        >
          Ny konto
        </button>
      </div>

      <div className="em-card em-card--pad">
        <form
          action={mode === "signin" ? signInAction : signUpAction}
          style={{ display: "flex", flexDirection: "column", gap: 14 }}
        >
          <label className="em-field">
            E-post
            <input type="email" name="email" required autoComplete="email" className="em-input" />
          </label>
          <label className="em-field">
            Passord
            <input
              type="password"
              name="password"
              required
              minLength={6}
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              className="em-input"
            />
          </label>
          {state.error ? (
            <p style={{ fontSize: 13, color: "#9a3b2e", margin: 0 }}>{state.error}</p>
          ) : null}
          {state.message ? (
            <p style={{ fontSize: 13, color: "var(--em-good)", margin: 0 }}>{state.message}</p>
          ) : null}
          <button type="submit" disabled={pending} className="em-btn em-btn--primary em-btn--block">
            {pending ? "Vent litt …" : mode === "signin" ? "Logg inn" : "Opprett konto"}
          </button>
        </form>

        <p className="em-faint" style={{ fontSize: 12, lineHeight: 1.5, marginTop: 12 }}>
          Vi lagrer kun e-postadressen din (som brukernavn) – ingen navn, adresse eller andre
          personopplysninger.
        </p>
      </div>
    </div>
  );
}
