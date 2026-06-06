import type { ReactNode } from "react";

/** Liten merkelapp som tydelig markerer at noe er eksempel-/placeholderdata. */
export function ExampleDataBadge({ children }: { children?: ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
      {children ?? "Eksempeldata"}
    </span>
  );
}
