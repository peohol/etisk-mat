"use client";

import { useState } from "react";
import { CaveatBox } from "@etisk-mat/ui";
import { useActionLoading } from "@/components/NavigationLoader";
import { dismissGap, submitGapHint, withdrawGapHint } from "./gap-actions";

/* Admin-modul som EMBEDDES nederst i et dimensjons-kort på ingredienssiden (Fase 5): når kortet
   mangler data, kan admin sende en kommentar og/eller kilde-lenke til agent-innboksen herfra – i selve
   kortet, ikke i en egen seksjon. Anker-id (`gap-<dimensjon>`) gjør at admin-oversikten «Mangler» kan
   hoppe rett til riktig kort. Vises kun for admin (kalleren gater). */

export interface GapHintView {
  comment?: string;
  sourceUrl?: string;
  status: "submitted" | "dismissed";
}

export function GapFillModule({
  ingredientId,
  slug,
  dimension,
  hint,
  covered = false,
}: {
  ingredientId: string;
  slug: string;
  dimension: "environment" | "welfare" | "price" | "nutrition";
  hint?: GapHintView;
  /**
   * Er dimensjonen allerede dekket (data finnes)? Da er dette ikke et hull, men en mulighet til å be
   * agentene HENTE PÅ NYTT (f.eks. oppdatert pris). Modulen starter da sammenslått, med en egen tekst.
   */
  covered?: boolean;
}) {
  const submitted = hint?.status === "submitted";
  // Mangler data: åpne skjemaet med en gang. Dekket: start sammenslått bak en «sjekk på nytt»-knapp.
  const [editing, setEditing] = useState(!submitted && !covered);
  const [comment, setComment] = useState(hint?.comment ?? "");
  const [sourceUrl, setSourceUrl] = useState(hint?.sourceUrl ?? "");
  const [pending, setPending] = useState(false);
  // Vis den delte lasteindikatoren mens forespørselen sendes til agentene / hullet skjules.
  useActionLoading(pending);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setPending(true);
    setError(null);
    const result = await fn();
    setPending(false);
    if (!result.ok) setError(result.error ?? "Noe gikk galt.");
    else setEditing(false);
  };

  return (
    <div
      id={`gap-${dimension}`}
      style={{
        marginTop: 12,
        paddingTop: 12,
        borderTop: "1px solid var(--em-line)",
        display: "flex",
        flexDirection: "column",
        gap: 8,
        scrollMarginTop: 90,
      }}
    >
      <div className="em-eyebrow">
        {covered ? "Admin: be agentene hente på nytt" : "Admin: fyll dette hullet"}
      </div>

      {submitted && !editing ? (
        <>
          <span
            className="em-chip"
            style={{
              alignSelf: "flex-start",
              background: "var(--em-data-bg, #eef2ff)",
              color: "var(--em-data-ink, #3730a3)",
            }}
          >
            Sendt til agentene
          </span>
          {hint?.comment ? <p style={{ fontSize: 13.5, margin: 0 }}>«{hint.comment}»</p> : null}
          {hint?.sourceUrl ? (
            <a
              href={hint.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                fontSize: 12.5,
                color: "var(--em-clay)",
                textDecoration: "underline",
                wordBreak: "break-all",
              }}
            >
              {hint.sourceUrl}
            </a>
          ) : null}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="em-btn em-btn--ghost em-btn--sm"
              disabled={pending}
              onClick={() => setEditing(true)}
            >
              Rediger
            </button>
            <button
              type="button"
              className="em-btn em-btn--ghost em-btn--sm"
              disabled={pending}
              style={{ color: "#9a3b2e" }}
              onClick={() => run(() => withdrawGapHint({ ingredientId, dimension, slug }))}
            >
              Trekk tilbake
            </button>
          </div>
        </>
      ) : !editing && covered ? (
        <>
          <p className="em-faint" style={{ fontSize: 12.5, margin: 0 }}>
            Denne dataen finnes allerede. Du kan be agentene hente den på nytt – f.eks. for en oppdatert
            verdi. Et nytt forslag går alltid til godkjenning før noe endres.
          </p>
          <button
            type="button"
            className="em-btn em-btn--ghost em-btn--sm"
            style={{ alignSelf: "flex-start" }}
            disabled={pending}
            onClick={() => setEditing(true)}
          >
            Be agentene hente på nytt
          </button>
        </>
      ) : (
        <>
          <textarea
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            rows={2}
            placeholder={
              covered
                ? "Kommentar til agentene (f.eks. hva som bør sjekkes på nytt)."
                : "Kommentar til agentene (f.eks. hva du vet, eller hvor de bør lete)."
            }
            className="em-input"
            style={{ resize: "vertical" }}
          />
          <input
            type="url"
            value={sourceUrl}
            onChange={(event) => setSourceUrl(event.target.value)}
            placeholder="Kilde-lenke (valgfritt, https://…)"
            className="em-input"
          />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="em-btn em-btn--primary em-btn--sm"
              disabled={pending || (!comment.trim() && !sourceUrl.trim())}
              onClick={() =>
                run(() =>
                  submitGapHint({
                    ingredientId,
                    dimension,
                    slug,
                    ...(comment.trim() ? { comment: comment.trim() } : {}),
                    ...(sourceUrl.trim() ? { sourceUrl: sourceUrl.trim() } : {}),
                  }),
                )
              }
            >
              Send til agentene
            </button>
            {submitted || covered ? (
              <button
                type="button"
                className="em-btn em-btn--ghost em-btn--sm"
                disabled={pending}
                onClick={() => setEditing(false)}
              >
                Avbryt
              </button>
            ) : (
              <button
                type="button"
                className="em-btn em-btn--ghost em-btn--sm"
                disabled={pending}
                onClick={() => run(() => dismissGap({ ingredientId, dimension, slug }))}
              >
                Skjul (ikke relevant)
              </button>
            )}
          </div>
        </>
      )}

      {error ? <CaveatBox warn>{error}</CaveatBox> : null}
    </div>
  );
}
