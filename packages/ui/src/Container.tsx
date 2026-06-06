import type { ReactNode } from "react";

/** Enkel innholdsbredde-wrapper. */
export function Container({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-5xl px-4">{children}</div>;
}
