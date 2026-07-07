"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useActionLoading } from "@/components/NavigationLoader";
import type { ResolvedAgentSuggestion } from "@/data/agent-substitution-suggestions";
import { approveSuggestion } from "./substitution-suggestion-actions";

/**
 * Admin-review av KI-foreslåtte substitusjoner (ADR 0124/0140, spor A). Hvert forslag vises med
 * oppskrift, linje og foreslåtte alternativer; «Godkjenn» fester en kilde (manual_entry) og lagrer
 * det som en vanlig `IngredientSubstitution` (sporbar til agent-kjøringen via provenanceRunId).
 * Forslag som ikke matcher en vist oppskrift/linje vises som ikke-godkjennbare med en kort grunn.
 */
export function AgentSuggestionsReview({
  suggestions,
}: {
  suggestions: ResolvedAgentSuggestion[];
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [approved, setApproved] = useState<Set<string>>(new Set());
  const [isPending, startTransition] = useTransition();
  // Vis den delte lasteindikatoren mens et forslag godkjennes (server-rundtur + refresh).
  useActionLoading(isPending);

  function keyOf(s: ResolvedAgentSuggestion): string {
    return `${s.recipeId}:${s.position}:${s.provenanceRunId}`;
  }

  function onApprove(s: ResolvedAgentSuggestion) {
    setError(null);
    startTransition(async () => {
      const result = await approveSuggestion({
        recipeId: s.recipeId,
        provenanceRunId: s.provenanceRunId,
        suggestion: s.suggestion,
      });
      if (result.ok) {
        setApproved((prev) => new Set(prev).add(keyOf(s)));
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <div>
      {error ? <p className="mb-3 text-sm text-red-700">{error}</p> : null}
      <ul className="space-y-3">
        {suggestions.map((s) => {
          const done = approved.has(keyOf(s));
          return (
            <li key={keyOf(s)} className="em-card p-4">
              <div className="text-sm">
                <span className="font-medium">{s.recipeTitle}</span>
                {" – "}
                {s.lineName ?? `linje ${s.position}`}
              </div>
              <div className="mt-1 text-sm opacity-90">
                ↔ kan byttes med:{" "}
                {s.alternatives
                  .map((a) => a.name + (a.ratio !== undefined ? ` (${a.ratio}×)` : ""))
                  .join(", ")}
              </div>
              {s.rationale ? <div className="mt-1 text-sm opacity-70">{s.rationale}</div> : null}
              <div className="mt-3">
                {done || s.alreadyApplied ? (
                  <span className="text-sm text-green-700">✓ Godkjent</span>
                ) : s.valid ? (
                  <button
                    type="button"
                    onClick={() => onApprove(s)}
                    disabled={isPending}
                    className="rounded-md border border-black/20 px-3 py-1 text-sm disabled:opacity-50"
                  >
                    Godkjenn
                  </button>
                ) : (
                  <span className="text-sm text-amber-700">
                    Kan ikke godkjennes: forslaget matcher ikke en vist oppskrift/linje.
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
