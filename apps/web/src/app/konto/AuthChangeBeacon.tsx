"use client";

import { useEffect } from "react";
import { AUTH_CHANGED_EVENT } from "@/lib/auth-events";

/**
 * Usynlig «beacon» som fyrer av {@link AUTH_CHANGED_EVENT} ved montering og hver gang
 * innloggingsstatusen endres. AppShell lytter på eventet og henter admin-status på nytt, så
 * «Admin»-menyvalget oppdateres UMIDDELBART etter inn-/utlogging – uten at man må laste siden på nytt.
 *
 * Hvorfor her: auth-handlingene redirecter til /konto (ofte samme sti man allerede står på, så
 * AppShell sin pathname-baserte henting fanger det ikke), men /konto re-rendres server-side ved hver
 * auth-endring (handlingene kaller revalidatePath), så `signedIn` her speiler den nye økten og
 * effekten under fyrer av eventet.
 */
export function AuthChangeBeacon({ signedIn }: { signedIn: boolean }) {
  useEffect(() => {
    window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
  }, [signedIn]);
  return null;
}
