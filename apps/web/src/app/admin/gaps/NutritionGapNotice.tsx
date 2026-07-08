"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionLoading } from "@/components/NavigationLoader";
import type { NutritionGapPointer } from "@/data/agent-gap-fill-suggestions";
import { dismissGapFill } from "./gap-fill-actions";

/** Peker med ingredienssidens slug, så «Lån fra en lignende ingrediens» går RETT til riktig kort. */
export type NutritionGapPointerWithSlug = NutritionGapPointer & { slug?: string };

/**
 * Nærings-hull vist som PEKERE (CLAUDE.md: ikke-teknisk admin). Næringsinnhold legges ikke inn med ett
 * klikk her: en eksisterende ingrediens får næring ved å «låne» fra en svært lik ingrediens (ADR 0130),
 * og HVILKEN ingrediens som er lik nok er en menneskelig vurdering. Derfor forklarer hvert kort dette i
 * klartekst og sender admin RETT til ingredienssiden, der lånet settes opp (ADR 0152). «Ikke nå»
 * skjuler hullet.
 */
export function NutritionGapNotice({ pointers }: { pointers: NutritionGapPointerWithSlug[] }) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<Record<string, true>>({});
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  // Vis den delte lasteindikatoren mens et hull skjules (server-rundtur + refresh).
  useActionLoading(pendingId !== null);

  function dismiss(pointer: NutritionGapPointer): void {
    setError(null);
    setPendingId(pointer.ingredientId);
    startTransition(async () => {
      const result = await dismissGapFill({
        ingredientId: pointer.ingredientId,
        dimension: "nutrition",
      });
      setPendingId(null);
      if (result.ok) {
        setDismissed((prev) => ({ ...prev, [pointer.ingredientId]: true }));
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <div>
      {error ? (
        <p className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      ) : null}
      <ul className="space-y-3">
        {pointers.map((pointer) => {
          const busy = pendingId === pointer.ingredientId;
          if (dismissed[pointer.ingredientId]) {
            return (
              <li key={pointer.ingredientId} className="em-card p-5">
                <p className="text-sm font-medium text-gray-600">Skjult.</p>
              </li>
            );
          }
          return (
            <li key={pointer.ingredientId} className="em-card p-5">
              <p className="text-base font-semibold text-gray-900">{pointer.problem}</p>
              <p className="mt-1 text-sm text-gray-700">{pointer.explanation}</p>
              {pointer.suggestedSimilar ? (
                <p className="mt-1 text-sm text-gray-500">
                  Systemet fant «{pointer.suggestedSimilar}» som ligner – vurder å låne derfra.
                </p>
              ) : null}
              {pointer.adminNote ? (
                <p className="mt-1 text-sm text-gray-500">Din merknad: «{pointer.adminNote}»</p>
              ) : null}

              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  href={pointer.slug ? `/ingredienser/${pointer.slug}#laan` : "/ingredienser"}
                  className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-gray-700"
                >
                  Lån fra en lignende ingrediens
                </Link>
                <button
                  type="button"
                  onClick={() => dismiss(pointer)}
                  disabled={busy}
                  className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-60"
                >
                  {busy ? "Skjuler …" : "Ikke nå"}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
