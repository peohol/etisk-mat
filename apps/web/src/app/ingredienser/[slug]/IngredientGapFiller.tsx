"use client";

import { useState } from "react";
import { CaveatBox, Icon } from "@etisk-mat/ui";
import { dismissGap, submitGapHint, withdrawGapHint } from "./gap-actions";

/* Admin-flate på ingredienssiden (Fase 5): fyll et KJENT hull. Systemet vet allerede hva som mangler
   (kalleren sender kun de dimensjonene som faktisk mangler, og velferd kun når relevant). Per dimensjon
   kan admin sende en kommentar og/eller kilde-lenke til agent-innboksen, eller skjule hullet som ikke
   relevant. Hvert kort har en anker-id (`gap-<dimensjon>`) så admin-oversikten kan hoppe rett hit. */

export interface GapHintView {
  comment?: string;
  sourceUrl?: string;
  status: "submitted" | "dismissed";
}

export interface FillableDimension {
  dimension: "environment" | "welfare" | "price" | "nutrition";
  label: string;
  hint?: GapHintView;
}

function GapCard({
  ingredientId,
  slug,
  item,
}: {
  ingredientId: string;
  slug: string;
  item: FillableDimension;
}) {
  const submitted = item.hint?.status === "submitted";
  const [editing, setEditing] = useState(!submitted);
  const [comment, setComment] = useState(item.hint?.comment ?? "");
  const [sourceUrl, setSourceUrl] = useState(item.hint?.sourceUrl ?? "");
  const [pending, setPending] = useState(false);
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
      id={`gap-${item.dimension}`}
      className="em-card em-card--pad"
      style={{ display: "flex", flexDirection: "column", gap: 10, scrollMarginTop: 90 }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <strong style={{ fontSize: 14.5 }}>{item.label}</strong>
        {submitted && !editing ? (
          <span
            className="em-chip"
            style={{ background: "var(--em-data-bg, #eef2ff)", color: "var(--em-data-ink, #3730a3)" }}
          >
            Sendt til agentene
          </span>
        ) : (
          <span className="em-chip em-chip--neutral">Mangler</span>
        )}
      </div>

      {submitted && !editing ? (
        <>
          {item.hint?.comment ? <p style={{ fontSize: 13.5, margin: 0 }}>«{item.hint.comment}»</p> : null}
          {item.hint?.sourceUrl ? (
            <a
              href={item.hint.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{ fontSize: 12.5, color: "var(--em-clay)", textDecoration: "underline", wordBreak: "break-all" }}
            >
              {item.hint.sourceUrl}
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
              onClick={() => run(() => withdrawGapHint({ ingredientId, dimension: item.dimension, slug }))}
            >
              Trekk tilbake
            </button>
          </div>
        </>
      ) : (
        <>
          <textarea
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            rows={2}
            placeholder="Kommentar til agentene (f.eks. hva du vet, eller hvor de bør lete)."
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
                    dimension: item.dimension,
                    slug,
                    ...(comment.trim() ? { comment: comment.trim() } : {}),
                    ...(sourceUrl.trim() ? { sourceUrl: sourceUrl.trim() } : {}),
                  }),
                )
              }
            >
              Send til agentene
            </button>
            {submitted ? (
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
                onClick={() => run(() => dismissGap({ ingredientId, dimension: item.dimension, slug }))}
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

export function IngredientGapFiller({
  ingredientId,
  slug,
  dimensions,
}: {
  ingredientId: string;
  slug: string;
  dimensions: FillableDimension[];
}) {
  if (dimensions.length === 0) return null;
  return (
    <section
      className="em-card em-card--pad emd-section"
      style={{ display: "flex", flexDirection: "column", gap: 12 }}
    >
      <div>
        <h2 className="em-display" style={{ fontSize: 17, display: "flex", alignItems: "center", gap: 8 }}>
          <Icon name="missing" size={16} />
          Admin: fyll manglende data
        </h2>
        <p className="em-faint" style={{ fontSize: 13, marginTop: 4 }}>
          Systemet vet allerede hva som mangler. Legg inn en kommentar og/eller kilde per dimensjon, så
          sendes det til agentene for å hente og verifisere dataen. Selve tallet fylles med kilde – dette
          er bare en pekepinn.
        </p>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {dimensions.map((item) => (
          <GapCard key={item.dimension} ingredientId={ingredientId} slug={slug} item={item} />
        ))}
      </div>
    </section>
  );
}
