"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@etisk-mat/ui";
import {
  deleteLineSubstitution,
  saveLineSubstitution,
} from "@/app/oppskrifter/[slug]/admin-actions";
import { lowerFirst } from "@/lib/text";
import { AnchoredDropdown } from "@/components/AnchoredDropdown";
import { useActionLoading } from "@/components/NavigationLoader";
import type { AdminCorpusItem, AdminSubstitutionView } from "./types";

/*
 * Byttealternativer («kan byttes med …») for ÉN ingredienslinje, redigert direkte i
 * redigeringsflaten på oppskriftssiden (ADR 0124/0152). Lagres umiddelbart (egen datarad, uavhengig
 * av «Lagre endringene»-knappen) – med tydelig tilbakemelding.
 */

export function SubstitutionEditor({
  recipeId,
  slug,
  position,
  lineName,
  corpus,
  substitutions,
}: {
  recipeId: string;
  slug: string;
  position: number;
  lineName: string;
  corpus: AdminCorpusItem[];
  substitutions: AdminSubstitutionView[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<AdminCorpusItem[]>([]);
  const [rationale, setRationale] = useState("");
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  // Vis den delte lasteindikatoren mens byttealternativer lagres/fjernes (server-rundtur + refresh).
  useActionLoading(pending);

  const count = substitutions.reduce((sum, sub) => sum + sub.alternatives.length, 0);

  const hits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const pickedIds = new Set(picked.map((item) => item.id));
    return corpus
      .filter((item) => item.name.toLowerCase().includes(q) && !pickedIds.has(item.id))
      .slice(0, 6);
  }, [corpus, query, picked]);

  if (!open) {
    return (
      <button
        type="button"
        className="em-btn em-btn--ghost em-btn--sm"
        style={{ alignSelf: "flex-start", fontSize: 12 }}
        onClick={() => setOpen(true)}
      >
        <Icon name="swap" size={11} />
        {count > 0 ? `Byttealternativer (${count})` : "Legg til byttealternativ"}
      </button>
    );
  }

  const save = () => {
    setError(null);
    startTransition(async () => {
      const result = await saveLineSubstitution({
        recipeId,
        slug,
        position,
        alternativeIds: picked.map((item) => item.id),
        ...(rationale.trim() ? { rationale: rationale.trim() } : {}),
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setPicked([]);
      setRationale("");
      setSaved(true);
      router.refresh();
    });
  };

  return (
    <div
      style={{
        borderTop: "1px dashed var(--em-line)",
        paddingTop: 8,
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ fontSize: 12.5, fontWeight: 600, display: "inline-flex", gap: 5 }}>
          <Icon name="swap" size={12} />
          Byttealternativer for {lowerFirst(lineName)}
        </span>
        <button
          type="button"
          className="em-btn em-btn--ghost em-btn--sm"
          style={{ marginLeft: "auto", fontSize: 11.5 }}
          onClick={() => setOpen(false)}
        >
          Lukk
        </button>
      </div>

      {substitutions.length > 0 ? (
        <ul
          style={{
            margin: 0,
            padding: 0,
            listStyle: "none",
            display: "flex",
            flexDirection: "column",
            gap: 4,
          }}
        >
          {substitutions.map((sub) => (
            <li
              key={sub.id}
              style={{
                display: "flex",
                alignItems: "baseline",
                gap: 8,
                fontSize: 12.5,
                flexWrap: "wrap",
              }}
            >
              <span>
                {sub.alternatives.map((alternative, i) => (
                  <span key={`${alternative.ingredientId}-${i}`}>
                    {i > 0 ? ", " : ""}
                    {lowerFirst(alternative.name)}
                  </span>
                ))}
                {sub.rationale ? (
                  <span className="em-faint"> – {lowerFirst(sub.rationale)}</span>
                ) : null}
              </span>
              <button
                type="button"
                className="em-btn em-btn--ghost em-btn--sm"
                style={{ fontSize: 11, color: "#9a3b2e" }}
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    const result = await deleteLineSubstitution({
                      recipeId,
                      slug,
                      substitutionId: sub.id,
                    });
                    if (!result.ok) setError(result.error);
                    else router.refresh();
                  })
                }
              >
                Fjern
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <span className="em-faint" style={{ fontSize: 12 }}>
          Ingen byttealternativer er lagt inn for denne linjen.
        </span>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {picked.length > 0 ? (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {picked.map((item) => (
              <span key={item.id} className="em-chip" style={{ display: "inline-flex", gap: 5 }}>
                {lowerFirst(item.name)}
                <button
                  type="button"
                  onClick={() => setPicked((prev) => prev.filter((p) => p.id !== item.id))}
                  aria-label={`Fjern ${item.name}`}
                  style={{
                    background: "none",
                    border: "none",
                    cursor: "pointer",
                    padding: 0,
                    color: "inherit",
                  }}
                >
                  <Icon name="close" size={10} />
                </button>
              </span>
            ))}
          </div>
        ) : null}
        <div style={{ position: "relative", maxWidth: 320 }}>
          <input
            ref={searchRef}
            type="text"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setSaved(false);
            }}
            placeholder="Søk etter ingrediens å bytte til …"
            style={{
              padding: "5px 8px",
              fontSize: 12.5,
              borderRadius: "var(--em-r)",
              border: "1px solid var(--em-line-strong)",
              background: "var(--em-bg, #fff)",
              color: "inherit",
              width: "100%",
            }}
          />
          {/* Portal-forankret liste: unngår at treffene klippes av `.em-card` (overflow: hidden). */}
          <AnchoredDropdown anchorRef={searchRef} open={hits.length > 0}>
            {hits.map((item) => (
              <button
                key={item.id}
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  setPicked((prev) => [...prev, item]);
                  setQuery("");
                }}
                style={{
                  display: "block",
                  width: "100%",
                  textAlign: "left",
                  padding: "6px 9px",
                  fontSize: 12.5,
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                }}
              >
                {lowerFirst(item.name)}
              </button>
            ))}
          </AnchoredDropdown>
        </div>
        {picked.length > 0 ? (
          <>
            <input
              type="text"
              value={rationale}
              onChange={(event) => setRationale(event.target.value)}
              placeholder="Kort begrunnelse (valgfritt, f.eks. «samme funksjon i deigen»)"
              style={{
                padding: "5px 8px",
                fontSize: 12.5,
                borderRadius: "var(--em-r)",
                border: "1px solid var(--em-line-strong)",
                background: "var(--em-bg, #fff)",
                color: "inherit",
                maxWidth: 420,
              }}
            />
            <button
              type="button"
              className="em-btn em-btn--primary em-btn--sm"
              style={{ alignSelf: "flex-start" }}
              disabled={pending}
              onClick={save}
            >
              {pending ? "Lagrer …" : "Lagre byttealternativene"}
            </button>
          </>
        ) : null}
        {error ? (
          <span role="alert" style={{ color: "#9a3b2e", fontSize: 12 }}>
            {error}
          </span>
        ) : saved ? (
          <span style={{ color: "var(--em-good-ink, #166534)", fontSize: 12 }}>
            Byttealternativene er lagret.
          </span>
        ) : null}
      </div>
    </div>
  );
}
