"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { GapFillReviewItem } from "@/data/agent-gap-fill-suggestions";
import { approveGapFill, dismissGapFill } from "./gap-fill-actions";

/**
 * Admin-review av «fyll hull»-forslag i KLARTEKST (CLAUDE.md: ikke-teknisk admin). Hvert kort sier hva
 * som mangler for hvilken ingrediens og hvilken verdi som er funnet, med to tydelige valg: «Godkjenn og
 * legg inn» (legger verdien inn – den vises umiddelbart for ingrediensen) eller «Ikke nå» (skjuler den).
 * Alt teknisk (henting, lagring, skåring) skjer i bakgrunnen; admin trenger aldri terminal eller kode.
 */
export function GapFillReview({ items }: { items: GapFillReviewItem[] }) {
  const router = useRouter();
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [done, setDone] = useState<Record<string, "approved" | "dismissed">>({});
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function keyOf(item: GapFillReviewItem): string {
    return `${item.ingredientId}::${item.dimension}`;
  }

  function run(
    item: GapFillReviewItem,
    action: typeof approveGapFill,
    outcome: "approved" | "dismissed",
  ): void {
    const key = keyOf(item);
    setError(null);
    setPendingKey(key);
    startTransition(async () => {
      const result = await action({ ingredientId: item.ingredientId, dimension: item.dimension });
      setPendingKey(null);
      if (result.ok) {
        setDone((prev) => ({ ...prev, [key]: outcome }));
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  if (items.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-gray-200 bg-gray-50 p-4 text-sm text-gray-600">
        Ingenting å gå gjennom akkurat nå. Nye forslag dukker opp her når systemet har funnet manglende
        pris, klima- og miljøtall eller dyrevelferd for en ingrediens.
      </p>
    );
  }

  return (
    <div>
      {error ? (
        <p className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      ) : null}
      <ul className="space-y-3">
        {items.map((item) => {
          const key = keyOf(item);
          const outcome = done[key];
          const busy = pendingKey === key;
          return (
            <li key={key} className="em-card p-5">
              <p className="text-base font-semibold text-gray-900">{item.problem}</p>
              <p className="mt-1 text-sm text-gray-700">{item.found}</p>
              {item.adminNote ? (
                <p className="mt-1 text-sm text-gray-500">Din merknad: «{item.adminNote}»</p>
              ) : null}

              {outcome === "approved" ? (
                <p className="mt-3 text-sm font-medium text-green-700">
                  ✓ Lagt inn. {item.what} vises nå for ingrediensen.
                </p>
              ) : outcome === "dismissed" ? (
                <p className="mt-3 text-sm font-medium text-gray-600">Skjult.</p>
              ) : (
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => run(item, approveGapFill, "approved")}
                    disabled={busy}
                    className="rounded-lg bg-green-700 px-4 py-2 text-sm font-medium text-white transition hover:bg-green-800 disabled:opacity-60"
                  >
                    {busy ? "Legger inn …" : "Godkjenn og legg inn"}
                  </button>
                  <button
                    type="button"
                    onClick={() => run(item, dismissGapFill, "dismissed")}
                    disabled={busy}
                    className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-60"
                  >
                    Ikke nå
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
