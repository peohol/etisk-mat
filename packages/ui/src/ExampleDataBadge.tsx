import type { ReactNode } from "react";

/** Liten merkelapp som tydelig markerer at noe er eksempel-/placeholderdata. */
export function ExampleDataBadge({ children }: { children?: ReactNode }) {
  return (
    <span className="em-chip em-chip--warn">{children ?? "Eksempeldata"}</span>
  );
}
