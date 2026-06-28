"use client";

import { useActionState } from "react";
import { PasswordMatchFields } from "@/components/PasswordMatchFields";
import { updatePassword } from "./actions";
import type { AuthFormState } from "@/app/konto/actions";

const INITIAL: AuthFormState = {};

/** Skjema for å sette nytt passord (recovery-økt). Norsk klartekst; server-side validering. */
export function ResetPasswordForm() {
  const [state, action, pending] = useActionState(updatePassword, INITIAL);

  return (
    <form action={action} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <PasswordMatchFields label="Nytt passord" confirmLabel="Gjenta nytt passord" />
      {state.error ? (
        <p className="em-formerror" style={{ margin: 0 }}>
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="em-btn em-btn--primary em-btn--block">
        {pending ? "Vent litt …" : "Sett nytt passord"}
      </button>
    </form>
  );
}
