"use client";

import { useActionState } from "react";
import { updatePassword } from "./actions";
import type { AuthFormState } from "@/app/konto/actions";

const INITIAL: AuthFormState = {};

/** Skjema for å sette nytt passord (recovery-økt). Norsk klartekst; server-side validering. */
export function ResetPasswordForm() {
  const [state, action, pending] = useActionState(updatePassword, INITIAL);

  return (
    <form action={action} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <label className="em-field">
        Nytt passord
        <input
          type="password"
          name="password"
          required
          minLength={6}
          autoComplete="new-password"
          className="em-input"
        />
      </label>
      <label className="em-field">
        Gjenta nytt passord
        <input
          type="password"
          name="passwordConfirm"
          required
          minLength={6}
          autoComplete="new-password"
          className="em-input"
        />
      </label>
      {state.error ? (
        <p style={{ fontSize: 13, color: "#9a3b2e", margin: 0 }}>{state.error}</p>
      ) : null}
      <button type="submit" disabled={pending} className="em-btn em-btn--primary em-btn--block">
        {pending ? "Vent litt …" : "Sett nytt passord"}
      </button>
    </form>
  );
}
