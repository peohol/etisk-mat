import type { ReactNode } from "react";

/**
 * Slår av valgfeltene til lagrede valg er lest inn (`ready` fra `usePreferences`). Et kryss som settes
 * før siden er klar, ville ellers blitt stående uten å bli lagret. Påvirker ikke utformingen.
 */
export function ChoiceFields({ ready, children }: { ready: boolean; children: ReactNode }) {
  return (
    <fieldset disabled={!ready} style={{ display: "contents" }}>
      {children}
    </fieldset>
  );
}
