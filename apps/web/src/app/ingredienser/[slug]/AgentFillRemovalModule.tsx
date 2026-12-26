"use client";

import { useState } from "react";
import { CaveatBox } from "@etisk-mat/ui";
import { useActionLoading } from "@/components/NavigationLoader";
import { removeAgentFill } from "./agent-fill-actions";
import {
  AGENT_FILL_REMOVAL_TEXT,
  agentFillRemovalAnchor,
  type RemovableAgentFillDimension,
  type RemovedAgentFill,
} from "./agent-fill-removal";

/* Admin-modul i et dimensjonskort (klima, pris) når verdien er lagt inn automatisk av systemet
   (ADR 0177). Redaktøren kan fjerne den med ett klikk og skrive hva som er galt. */

export function AgentFillRemovalModule({
  ingredientId,
  slug,
  dimension,
  expected,
}: {
  ingredientId: string;
  slug: string;
  dimension: RemovableAgentFillDimension;
  /** Versjonen som vises (pris: prisradens id), så bare den kan fjernes. */
  expected?: string;
}) {
  const text = AGENT_FILL_REMOVAL_TEXT[dimension];
  const [open, setOpen] = useState(false);
  const [comment, setComment] = useState("");
  const [pending, setPending] = useState(false);
  useActionLoading(pending);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  // Verdien er fjernet, men beskjeden kom ikke fram: neste trykk sender bare beskjeden.
  const [removed, setRemoved] = useState<RemovedAgentFill>();

  const remove = async () => {
    setPending(true);
    setError(null);
    const result = await removeAgentFill({
      ingredientId,
      slug,
      dimension,
      ...(expected ? { expected } : {}),
      ...(comment.trim() ? { comment: comment.trim() } : {}),
      ...(removed ? { removed } : {}),
    });
    setPending(false);
    if (result.ok) setDone(true);
    else {
      setError(result.error);
      if (result.removed) setRemoved(result.removed);
    }
  };

  return (
    <div
      id={agentFillRemovalAnchor(dimension)}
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
          Fjernet. Systemet tar det opp igjen ved neste runde, med kommentaren din.
        </p>
      ) : (
        <>
          <p className="em-faint" style={{ fontSize: 12.5, margin: 0 }}>
            {text.explanation}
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
                  {removed ? "Send på nytt" : text.confirm}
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
              {text.button}
            </button>
          )}
        </>
      )}
      {error ? <CaveatBox warn>{error}</CaveatBox> : null}
    </div>
  );
}
