"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useActionLoading } from "@/components/NavigationLoader";
import type { GapFillReviewItem } from "@/data/agent-gap-fill-suggestions";
import type { GapFillPreview } from "@/data/gap-fill-preview";
import { approveGapFill, dismissGapFill } from "./gap-fill-actions";

/**
 * Admin-review av «fyll hull»-forslag i KLARTEKST (CLAUDE.md: ikke-teknisk admin). Hvert kort sier hva
 * som mangler for hvilken ingrediens og hvilken verdi som er funnet, med en FORHÅNDSVISNING av nøyaktig
 * hvilke data som legges inn og hva som fortsatt mangler etterpå, og to tydelige valg: «Godkjenn og legg
 * inn» eller «Ikke nå». Etter godkjenning får admin beskjed om resultatet – om ingrediensen faktisk fikk
 * en skår, eller om dataen ennå ikke er nok (samme sannhet som forhåndsvisningen). Alt teknisk (henting,
 * lagring, skåring) skjer i bakgrunnen; admin trenger aldri terminal eller kode.
 */
export function GapFillReview({
  items,
  previews,
}: {
  items: GapFillReviewItem[];
  /** Forhåndsvisning per forslag, keyet på «ingredientId::dimension» (samme som `keyOf`). */
  previews?: Record<string, GapFillPreview>;
}) {
  const router = useRouter();
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [done, setDone] = useState<Record<string, "approved" | "dismissed">>({});
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  // Vis den delte lasteindikatoren mens et forslag legges inn / skjules (server-rundtur + refresh).
  useActionLoading(pendingKey !== null);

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
          const preview = previews?.[key];
          return (
            <li key={key} className="em-card p-5">
              <p className="text-base font-semibold text-gray-900">{item.problem}</p>
              <p className="mt-1 text-sm text-gray-700">{item.found}</p>
              {item.adminNote ? (
                <p className="mt-1 text-sm text-gray-500">Din merknad: «{item.adminNote}»</p>
              ) : null}

              {/* Forhåndsvisning: nøyaktig hva som legges inn og hva som fortsatt mangler. */}
              {preview && outcome === undefined ? (
                <GapFillPreviewBlock preview={preview} />
              ) : null}

              {outcome === "approved" ? (
                <ApprovedNotice preview={preview} fallback={`${item.what} vises nå for ingrediensen.`} />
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

/** Forhåndsvisnings-boks: verdiene som legges inn + hva som fortsatt mangler, i klartekst. */
function GapFillPreviewBlock({ preview }: { preview: GapFillPreview }) {
  return (
    <div className="mt-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
      {preview.willAdd.length > 0 ? (
        <>
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Dette legges inn</p>
          <ul className="mt-1 space-y-0.5 text-sm text-gray-800">
            {preview.willAdd.map((line) => (
              <li key={line}>• {line}</li>
            ))}
          </ul>
        </>
      ) : null}

      {preview.resultText ? (
        <p
          className={`mt-2 text-sm ${
            preview.willProduceResult ? "text-gray-700" : "font-medium text-amber-800"
          }`}
        >
          {preview.willProduceResult ? "→ " : "⚠ "}
          {preview.resultText}
        </p>
      ) : null}

      {preview.stillMissing.length > 0 ? (
        <p className="mt-2 text-sm text-gray-600">
          Mangler fortsatt: {preview.stillMissing.join(", ")}. Disse tallene finnes ikke i kildene våre
          ennå, så skåren dekker bare deler av bildet.
        </p>
      ) : null}
    </div>
  );
}

/** Bekreftelse etter godkjenning – gjenbruker forhåndsvisningens sannhet om resultatet. */
function ApprovedNotice({ preview, fallback }: { preview?: GapFillPreview; fallback: string }) {
  // Uten forhåndsvisning: behold den enkle «lagt inn»-bekreftelsen.
  if (!preview) {
    return <p className="mt-3 text-sm font-medium text-green-700">✓ Lagt inn. {fallback}</p>;
  }
  // Lagt inn, men ikke nok til en skår ennå: si det ærlig (repo-eiers ønske pkt. 2).
  if (!preview.willProduceResult) {
    return (
      <p className="mt-3 text-sm font-medium text-amber-800">
        ✓ Lagt inn, men dette er foreløpig ikke nok til en skår.
        {preview.stillMissing.length > 0
          ? ` Mangler fortsatt: ${preview.stillMissing.join(", ")}.`
          : ""}
      </p>
    );
  }
  return (
    <p className="mt-3 text-sm font-medium text-green-700">
      ✓ Lagt inn. {preview.resultText}
      {preview.stillMissing.length > 0
        ? ` Mangler fortsatt: ${preview.stillMissing.join(", ")}.`
        : ""}
    </p>
  );
}
