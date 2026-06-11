"use client";

import { useActionState, useState } from "react";
import { signIn, signUp, type AuthFormState } from "./actions";

const INITIAL: AuthFormState = {};

/** Innloggings-/registreringsskjema. Kun e-post + passord – ingen andre personopplysninger. */
export function AuthForms() {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [signInState, signInAction, signInPending] = useActionState(signIn, INITIAL);
  const [signUpState, signUpAction, signUpPending] = useActionState(signUp, INITIAL);

  const state = mode === "signin" ? signInState : signUpState;
  const pending = mode === "signin" ? signInPending : signUpPending;

  return (
    <div className="max-w-sm space-y-4">
      <div className="flex gap-2" role="tablist" aria-label="Innlogging eller registrering">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "signin"}
          className={`em-filterchip ${mode === "signin" ? "font-semibold" : ""}`}
          onClick={() => setMode("signin")}
        >
          Logg inn
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "signup"}
          className={`em-filterchip ${mode === "signup" ? "font-semibold" : ""}`}
          onClick={() => setMode("signup")}
        >
          Ny konto
        </button>
      </div>

      <form action={mode === "signin" ? signInAction : signUpAction} className="space-y-3">
        <label className="block text-sm">
          E-post
          <input
            type="email"
            name="email"
            required
            autoComplete="email"
            className="mt-1 w-full rounded border border-gray-300 px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          Passord
          <input
            type="password"
            name="password"
            required
            minLength={6}
            autoComplete={mode === "signin" ? "current-password" : "new-password"}
            className="mt-1 w-full rounded border border-gray-300 px-3 py-2"
          />
        </label>
        {state.error ? <p className="text-sm text-red-700">{state.error}</p> : null}
        {state.message ? <p className="text-sm text-green-800">{state.message}</p> : null}
        <button type="submit" disabled={pending} className="em-btn em-btn--primary">
          {pending ? "Vent litt…" : mode === "signin" ? "Logg inn" : "Opprett konto"}
        </button>
      </form>

      <p className="text-xs text-gray-500">
        Vi lagrer kun e-postadressen din (som brukernavn) – ingen navn, adresse eller andre
        personopplysninger.
      </p>
    </div>
  );
}
