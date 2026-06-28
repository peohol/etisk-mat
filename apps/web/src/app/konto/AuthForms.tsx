"use client";

import { useActionState, useState } from "react";
import { PasswordMatchFields } from "@/components/PasswordMatchFields";
import { requestPasswordReset, signIn, signUp, type AuthFormState } from "./actions";

const INITIAL: AuthFormState = {};

/** Innloggings-/registreringsskjema. Kun e-post + passord – ingen andre personopplysninger.
    Skjemaet ligger i et kort med «Logg inn»/«Ny konto» som flapper festet øverst, så det er
    tydelig hvilken modus man står i. Registrering ber om passordet to ganger (skrivefeil skal
    ikke gi en konto man ikke kommer inn på), og innloggingen har en «Glemt passord?»-flyt som
    sender en e-postlenke til /auth/reset. */
export function AuthForms({ next }: { next?: string }) {
  const [mode, setMode] = useState<"signin" | "signup" | "reset">("signin");
  const [signInState, signInAction, signInPending] = useActionState(signIn, INITIAL);
  const [signUpState, signUpAction, signUpPending] = useActionState(signUp, INITIAL);
  const [resetState, resetAction, resetPending] = useActionState(requestPasswordReset, INITIAL);

  const state = mode === "signin" ? signInState : mode === "signup" ? signUpState : resetState;
  const pending =
    mode === "signin" ? signInPending : mode === "signup" ? signUpPending : resetPending;

  return (
    <div className="em-authmodule" style={{ maxWidth: 420, marginInline: "auto", width: "100%" }}>
      <div className="em-flaps" role="tablist" aria-label="Innlogging eller registrering">
        <button
          type="button"
          role="tab"
          aria-selected={mode !== "signup"}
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
        {mode === "reset" ? (
          <form action={resetAction} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <p style={{ fontSize: 13.5, margin: 0, lineHeight: 1.5 }}>
              Skriv inn e-postadressen din, så sender vi en lenke for å sette nytt passord.
            </p>
            <label className="em-field">
              E-post
              <input type="email" name="email" required autoComplete="email" className="em-input" />
            </label>
            {state.error ? (
              <p className="em-formerror" style={{ margin: 0 }}>
                {state.error}
              </p>
            ) : null}
            {state.message ? (
              <p style={{ fontSize: 13, color: "var(--em-good)", margin: 0 }}>{state.message}</p>
            ) : null}
            <button
              type="submit"
              disabled={pending}
              className="em-btn em-btn--primary em-btn--block"
            >
              {pending ? "Vent litt …" : "Send lenke"}
            </button>
            <button
              type="button"
              className="em-btn em-btn--ghost em-btn--sm"
              onClick={() => setMode("signin")}
            >
              Tilbake til innlogging
            </button>
          </form>
        ) : (
          <form
            action={mode === "signin" ? signInAction : signUpAction}
            style={{ display: "flex", flexDirection: "column", gap: 14 }}
          >
            {/* «Kom tilbake hit etter innlogging» – satt når man ble sendt hit fra en låst side. */}
            {next ? <input type="hidden" name="neste" value={next} /> : null}
            <label className="em-field">
              E-post
              <input type="email" name="email" required autoComplete="email" className="em-input" />
            </label>
            {mode === "signin" ? (
              <label className="em-field">
                Passord
                <input
                  type="password"
                  name="password"
                  required
                  minLength={6}
                  autoComplete="current-password"
                  className="em-input"
                />
              </label>
            ) : (
              <PasswordMatchFields label="Passord" confirmLabel="Gjenta passord" />
            )}
            {state.error ? (
              <p className="em-formerror" style={{ margin: 0 }}>
                {state.error}
              </p>
            ) : null}
            {state.message ? (
              <p style={{ fontSize: 13, color: "var(--em-good)", margin: 0 }}>{state.message}</p>
            ) : null}
            <button
              type="submit"
              disabled={pending}
              className="em-btn em-btn--primary em-btn--block"
            >
              {pending ? "Vent litt …" : mode === "signin" ? "Logg inn" : "Opprett konto"}
            </button>
            {mode === "signin" ? (
              <button
                type="button"
                onClick={() => setMode("reset")}
                className="em-faint"
                style={{
                  background: "none",
                  border: "none",
                  padding: 0,
                  fontSize: 12.5,
                  cursor: "pointer",
                  textDecoration: "underline",
                  alignSelf: "flex-start",
                }}
              >
                Glemt passord?
              </button>
            ) : null}
          </form>
        )}

        <p className="em-faint" style={{ fontSize: 12, lineHeight: 1.5, marginTop: 12 }}>
          Vi lagrer kun e-postadressen din (som brukernavn) – ingen navn, adresse eller andre
          personopplysninger.
        </p>
      </div>
    </div>
  );
}
