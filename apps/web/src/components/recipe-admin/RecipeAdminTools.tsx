"use client";

import { useState, useTransition } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Icon } from "@etisk-mat/ui";
import {
  setRecipeVisibilityAction,
  undoLastRecipeEdit,
} from "@/app/oppskrifter/[slug]/admin-actions";
import { useActionLoading } from "@/components/NavigationLoader";
import type { RecipeAdminData } from "./types";

/*
 * Admin-verktøyene på oppskriftssiden (ADR 0152): en tydelig verktøylinje øverst (rediger + status
 * for skjult/synlig) og et valg-panel nederst (skjul/vis/slett/angre). Redigeringsflaten lastes
 * dovent – vanlige besøkende betaler aldri for den (de får aldri admin-dataene).
 */

const RecipeAdminEditor = dynamic(() => import("./RecipeAdminEditor"), {
  loading: () => (
    <p className="em-faint" style={{ fontSize: 14 }}>
      Åpner redigering …
    </p>
  ),
});

/** Verktøylinjen øverst: rediger-knapp + skjult-status. Eies av RecipeDetail (editing-tilstanden). */
export function RecipeAdminBar({
  data,
  editing,
  onToggleEditing,
}: {
  data: RecipeAdminData;
  editing: boolean;
  onToggleEditing: (editing: boolean) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Vis den delte lasteindikatoren mens oppskriften vises igjen (server-rundtur + refresh).
  useActionLoading(pending);

  return (
    <div
      style={{
        margin: "14px 0 20px",
        border: "1px solid var(--em-line-strong)",
        borderRadius: "var(--em-r)",
        background: "var(--em-surface)",
        padding: "10px 14px",
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span
          className="em-eyebrow"
          style={{ display: "inline-flex", alignItems: "center", gap: 6, margin: 0 }}
        >
          <Icon name="gear" size={13} />
          Adminverktøy
        </span>
        {data.visibility === "hidden" ? (
          <span
            className="em-chip"
            style={{
              background: "var(--em-warn-soft)",
              color: "var(--em-warn-ink)",
              fontWeight: 600,
            }}
          >
            Skjult for besøkende
          </span>
        ) : null}
        {!editing ? (
          <span style={{ marginLeft: "auto", display: "inline-flex", gap: 8, flexWrap: "wrap" }}>
            {data.visibility === "hidden" ? (
              <button
                type="button"
                className="em-btn em-btn--ghost em-btn--sm"
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    const result = await setRecipeVisibilityAction({
                      slug: data.slug,
                      action: "restore",
                      hiddenAt: data.hiddenAt ?? "",
                    });
                    setError(result.ok ? null : result.error);
                    router.refresh();
                  })
                }
              >
                Vis oppskriften igjen
              </button>
            ) : null}
            <button
              type="button"
              className="em-btn em-btn--primary em-btn--sm"
              onClick={() => onToggleEditing(true)}
            >
              Rediger oppskriften
            </button>
          </span>
        ) : null}
      </div>
      {data.visibility === "hidden" && data.hiddenNote ? (
        <p className="em-faint" style={{ fontSize: 12.5, margin: 0 }}>
          {data.hiddenNote}
        </p>
      ) : null}
      {error ? (
        <p role="alert" style={{ color: "var(--em-danger)", fontSize: 12.5, margin: 0 }}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Selve redigeringsflaten (dovent lastet). Rendres av RecipeDetail når admin har trykket Rediger. */
export function RecipeAdminEditorHost({
  data,
  onClose,
}: {
  data: RecipeAdminData;
  onClose: () => void;
}) {
  return <RecipeAdminEditor data={data} onClose={onClose} />;
}

/** Admin-valgene nederst på siden: skjul/vis, slett permanent, angre siste endring. */
export function RecipeAdminFooter({ data }: { data: RecipeAdminData }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Vis den delte lasteindikatoren mens et adminvalg utføres (skjul/vis/slett/angre – server + refresh).
  useActionLoading(pending);

  // Kandidat-modus (ADR 0160): skjul/vis/slett gjelder publiserte oppskrifter – for en kandidat er
  // det bare «angre siste endring» som gir mening her (avgjørelsen om oppskriften tas på
  // vurderingssiden). Uten noe å angre er hele seksjonen overflødig.
  const isCandidate = data.target.kind === "candidate";
  if (isCandidate && !data.canUndo) return null;

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, doneMessage: string) => {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await fn();
      if (!result.ok) {
        setError(result.error ?? "Noe gikk galt.");
        router.refresh();
        return;
      }
      setMessage(doneMessage);
      router.refresh();
    });
  };

  return (
    <section
      className="em-card em-card--pad emd-section"
      style={{ borderColor: "var(--em-line-strong)" }}
    >
      <div className="em-sechead">
        <h2 className="em-display" style={{ fontSize: 17 }}>
          Adminvalg for denne oppskriften
        </h2>
      </div>
      <p className="em-faint" style={{ fontSize: 12.5, marginTop: 0 }}>
        Disse valgene gjelder bare for administratorer og vises ikke for besøkende.
      </p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {isCandidate ? null : data.visibility === "hidden" ? (
          <button
            type="button"
            className="em-btn em-btn--ghost em-btn--sm"
            disabled={pending}
            onClick={() =>
              run(
                () =>
                  setRecipeVisibilityAction({
                    slug: data.slug,
                    action: "restore",
                    hiddenAt: data.hiddenAt ?? "",
                  }),
                "Oppskriften vises nå for besøkende igjen.",
              )
            }
          >
            Vis oppskriften igjen
          </button>
        ) : (
          <button
            type="button"
            className="em-btn em-btn--ghost em-btn--sm"
            disabled={pending}
            onClick={() =>
              run(
                () => setRecipeVisibilityAction({ slug: data.slug, action: "hide" }),
                "Oppskriften er nå skjult for besøkende. Du kan vise den igjen når som helst.",
              )
            }
          >
            Skjul oppskriften
          </button>
        )}
        {data.canUndo ? (
          <button
            type="button"
            className="em-btn em-btn--ghost em-btn--sm"
            disabled={pending}
            onClick={() =>
              run(
                () => undoLastRecipeEdit({ recipeId: data.recipeId, slug: data.slug }),
                "Den siste endringen er angret.",
              )
            }
          >
            Angre siste endring
          </button>
        ) : null}
        {isCandidate ? null : confirmDelete ? (
          <span style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span style={{ fontSize: 12.5, color: "var(--em-danger)", fontWeight: 600 }}>
              Slette permanent? Dette kan ikke angres.
            </span>
            <button
              type="button"
              className="em-btn em-btn--sm"
              style={{ background: "var(--em-danger)", color: "var(--em-surface)", border: "none" }}
              disabled={pending}
              onClick={() =>
                run(
                  () => setRecipeVisibilityAction({ slug: data.slug, action: "delete" }),
                  "Oppskriften er slettet permanent.",
                )
              }
            >
              Ja, slett permanent
            </button>
            <button
              type="button"
              className="em-btn em-btn--ghost em-btn--sm"
              onClick={() => setConfirmDelete(false)}
            >
              Avbryt
            </button>
          </span>
        ) : (
          <button
            type="button"
            className="em-btn em-btn--ghost em-btn--sm"
            style={{ color: "var(--em-danger)" }}
            disabled={pending}
            onClick={() => setConfirmDelete(true)}
          >
            Slett oppskriften permanent
          </button>
        )}
      </div>
      {message ? (
        <p style={{ color: "var(--em-good)", fontSize: 12.5, marginBottom: 0 }}>{message}</p>
      ) : null}
      {error ? (
        <p role="alert" style={{ color: "var(--em-danger)", fontSize: 12.5, marginBottom: 0 }}>
          {error}
        </p>
      ) : null}
    </section>
  );
}
