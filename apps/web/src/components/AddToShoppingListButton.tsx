"use client";

import { useEffect, useState, useTransition } from "react";
import { Icon } from "@etisk-mat/ui";
import { addPlannedRecipe, removePlannedRecipe } from "@/app/konto/shopping-list-actions";
import { useExample } from "@/lib/example";

/* «Legg til i handleliste» på oppskriftskortene i «Hva kan jeg lage?» (ADR 0086). Vises kun for
   innloggede brukere. Sender de manglende ingrediensene (det kortet viser under «x % dekket») som
   skal handles. Optimistisk tilstand; feil vises i klartekst og rulles tilbake. */

export function AddToShoppingListButton({
  recipeId,
  missingIngredientIds,
  initialPlanned,
}: {
  recipeId: string;
  missingIngredientIds: string[];
  initialPlanned: boolean;
}) {
  const example = useExample();
  const [planned, setPlanned] = useState(initialPlanned);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Forsone med serverens sannhet når den endrer seg (revalidering oppdaterer `initialPlanned`),
  // f.eks. når retten fjernes fra konto-siden mens denne fanen står åpen. Lokal optimistisk verdi
  // er allerede lik etter en vellykket egen handling, så dette gir ingen flimring.
  useEffect(() => {
    setPlanned(initialPlanned);
  }, [initialPlanned]);

  function toggle() {
    setError(null);
    const next = !planned;
    setPlanned(next);
    if (example) return;
    startTransition(async () => {
      const result = next
        ? await addPlannedRecipe(recipeId, missingIngredientIds)
        : await removePlannedRecipe(recipeId);
      if (result.error) {
        setPlanned(!next);
        setError(result.error);
      }
    });
  }

  return (
    <span
      style={{ display: "inline-flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}
    >
      <button
        type="button"
        className="em-btn em-btn--ghost em-btn--sm"
        onClick={toggle}
        disabled={pending}
        aria-pressed={planned}
        style={planned ? { color: "var(--em-accent)" } : undefined}
      >
        {planned ? (
          <Icon name="check" size={14} />
        ) : (
          <>
            <span className="lx-classic lx-addicon">
              <Icon name="plus" size={14} />
            </span>
            <span className="lx-only lx-carticon">
              <Icon name="cart" size={18} />
            </span>
          </>
        )}
        {planned ? "I handlelista" : "Legg til i handleliste"}
      </button>
      {error ? (
        <span className="em-formerror" style={{ maxWidth: 200, textAlign: "right" }} role="alert">
          {error}
        </span>
      ) : null}
    </span>
  );
}
