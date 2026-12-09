"use client";

import { useState } from "react";
import { CaveatBox } from "@etisk-mat/ui";
import { useActionLoading } from "@/components/NavigationLoader";
import { removeAgentEnvironmentFill } from "./agent-fill-actions";

/* Admin-modul i klimakortet når tallene er lagt inn automatisk av systemet (ADR 0177). Redaktøren kan
   fjerne dem med ett klikk og skrive hva som er galt; da står kortet som et åpent hull igjen. */

export function AgentEnvironmentFillModule({
  ingredientId,
  slug,
}: {
  ingredientId: string;
  slug: string;
}) {
  const [open, setOpen] = useState(false);
  const [comment, setComment] = useState("");
  const [pending, setPending] = useState(false);
  useActionLoading(pending);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const remove = async () => {
    setPending(true);
    setError(null);
    const result = await removeAgentEnvironmentFill({
      ingredientId,
      slug,
      ...(comment.trim() ? { comment: comment.trim() } : {}),
    });
    setPending(false);
    if (result.ok) setDone(true);
    else setError(result.error);
  };

  return (
    <div
      style={{
        marginTop: 12,
        paddingTop: 12,
        borderTop: "1px solid var(--em-line)",
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <div className="em-eyebrow">Admin: lagt inn automatisk</div>
      {done ? (
        <p style={{ fontSize: 13.5, margin: 0 }}>
          Tallene er fjernet. Systemet tar det opp igjen ved neste runde, med kommentaren din.
        </p>
      ) : (
        <>
          <p className="em-faint" style={{ fontSize: 12.5, margin: 0 }}>
            Disse klima- og miljøtallene la systemet inn selv fra en godkjent kilde, og en uavhengig
            kontroll sjekker valget. Er du uenig, kan du fjerne dem.
          </p>
          {open ? (
            <>
              <textarea
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                rows={2}
                placeholder="Hva er galt? (valgfritt, men hjelper systemet å velge riktig neste gang)"
                className="em-input"
                style={{ resize: "vertical" }}
              />
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="em-btn em-btn--primary em-btn--sm"
                  disabled={pending}
                  onClick={remove}
                >
                  Fjern tallene
                </button>
                <button
                  type="button"
                  className="em-btn em-btn--ghost em-btn--sm"
                  disabled={pending}
                  onClick={() => setOpen(false)}
                >
                  Avbryt
                </button>
              </div>
            </>
          ) : (
            <button
              type="button"
              className="em-btn em-btn--ghost em-btn--sm"
              style={{ alignSelf: "flex-start" }}
              onClick={() => setOpen(true)}
            >
              Fjern de automatiske tallene
            </button>
          )}
        </>
      )}
      {error ? <CaveatBox warn>{error}</CaveatBox> : null}
    </div>
  );
}
