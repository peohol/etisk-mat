"use client";

import { useEffect } from "react";

/**
 * Advarer før brukeren laster siden på nytt, lukker fanen eller går til en annen adresse mens det
 * finnes ulagrede endringer. Nettleseren viser sin egen standardtekst.
 */
export function useUnsavedChangesWarning(dirty: boolean): void {
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Eldre nettlesere krever returnValue for å vise dialogen.
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
}
