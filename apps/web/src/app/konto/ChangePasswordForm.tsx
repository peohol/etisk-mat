"use client";

import { useActionState } from "react";
import { PasswordMatchFields } from "@/components/PasswordMatchFields";
import { changePassword, type AuthFormState } from "./actions";

const INITIAL: AuthFormState = {};

/** «Endre passord» for innlogget bruker: nåværende passord + nytt (to felt med live-tilbakemelding). */
export function ChangePasswordForm() {
  const [state, action, pending] = useActionState(changePassword, INITIAL);

  return (
    <div
      className="em-card em-card--pad"
      style={{ display: "flex", flexDirection: "column", gap: 12 }}
    >
      <h2 className="em-display" style={{ fontSize: 19 }}>
        Endre passord
      </h2>
      <form
        action={action}
        style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 420 }}
      >
        <label className="em-field">
          Nåværende passord
          <input
            type="password"
            name="currentPassword"
            required
            autoComplete="current-password"
            className="em-input"
          />
        </label>
        <PasswordMatchFields label="Nytt passord" confirmLabel="Gjenta nytt passord" />
        {state.error ? (
          <p className="em-formerror" style={{ margin: 0 }}>
            {state.error}
          </p>
        ) : null}
        {state.message ? (
          <p style={{ fontSize: 13, color: "var(--em-good)", margin: 0 }}>{state.message}</p>
        ) : null}
        <button type="submit" disabled={pending} className="em-btn em-btn--primary">
          {pending ? "Vent litt …" : "Endre passord"}
        </button>
      </form>
    </div>
  );
}
