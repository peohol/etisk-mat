"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CaveatBox } from "@etisk-mat/ui";
import {
  MANUAL_ENVIRONMENT_INDICATORS,
  type EnvironmentIndicatorKey,
  type ManualEnvironmentSource,
} from "@/data/manual-environment-evidence";
import {
  deleteIngredientEnvironmentSource,
  saveIngredientEnvironmentSource,
} from "./admin-data-actions";

/*
 * Admin-modul i miljø-kortet (ADR 0170): legg inn EGNE miljøtall fra en oppgitt vitenskapelig kilde, for
 * ingredienser der standard-datasettet (P&N) ikke passer. Skjemaet er for deg som har tall fra en kilde –
 * fyll inn de indikatorene kilden har (resten kan stå tomme). Tallene overstyrer standard miljødata for
 * ingrediensen og gir en skår i stedet for «ikke vurdert». Kun for admin (kalleren gater).
 */

type ValuesState = Partial<Record<EnvironmentIndicatorKey, string>>;

function toValuesState(source: ManualEnvironmentSource | null): ValuesState {
  const state: ValuesState = {};
  if (source) {
    for (const [key, value] of Object.entries(source.values)) {
      if (value !== undefined) state[key as EnvironmentIndicatorKey] = String(value).replace(".", ",");
    }
  }
  return state;
}

export function EnvironmentSourceForm({
  ingredientId,
  slug,
  current,
  hasStandardData,
}: {
  ingredientId: string;
  slug: string;
  /** En ev. allerede lagret egendefinert kilde (for redigering), ellers `null`. */
  current: ManualEnvironmentSource | null;
  /** Har ingrediensen allerede en miljøskår fra standard data? (Da erstatter dine tall den.) */
  hasStandardData: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [sourceTitle, setSourceTitle] = useState(current?.sourceTitle ?? "");
  const [sourceUrl, setSourceUrl] = useState(current?.sourceUrl ?? "");
  const [values, setValues] = useState<ValuesState>(toValuesState(current));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setPending(true);
    setError(null);
    const result = await fn();
    setPending(false);
    if (!result.ok) {
      setError(result.error ?? "Noe gikk galt.");
      return;
    }
    setOpen(false);
    router.refresh();
  };

  function parseNorwegianNumber(raw: string): number | undefined | "error" {
    const trimmed = raw.trim();
    if (trimmed === "") return undefined;
    const parsed = Number(trimmed.replace(",", "."));
    if (!Number.isFinite(parsed) || parsed < 0) return "error";
    return parsed;
  }

  function onSave() {
    const parsedValues: Partial<Record<EnvironmentIndicatorKey, number>> = {};
    for (const spec of MANUAL_ENVIRONMENT_INDICATORS) {
      const parsed = parseNorwegianNumber(values[spec.key] ?? "");
      if (parsed === "error") {
        setError(`«${spec.label}» må være et tall som ikke er negativt.`);
        return;
      }
      if (parsed !== undefined) parsedValues[spec.key] = parsed;
    }
    if (Object.keys(parsedValues).length === 0) {
      setError("Fyll inn minst ett miljøtall fra kilden.");
      return;
    }
    if (sourceTitle.trim() === "") {
      setError("Skriv hva kilden heter (tittel eller referanse).");
      return;
    }
    void run(() =>
      saveIngredientEnvironmentSource({
        ingredientId,
        slug,
        sourceTitle: sourceTitle.trim(),
        ...(sourceUrl.trim() ? { sourceUrl: sourceUrl.trim() } : {}),
        values: parsedValues,
      }),
    );
  }

  const wrapperStyle: React.CSSProperties = {
    marginTop: 12,
    paddingTop: 12,
    borderTop: "1px solid var(--em-line)",
    display: "flex",
    flexDirection: "column",
    gap: 8,
    scrollMarginTop: 90,
  };

  // Sammenslått visning: kort oppsummering + «Rediger»/«Fjern» når en kilde finnes, ellers en knapp som
  // åpner skjemaet. Skjemaet vises når `open`.
  if (!open) {
    return (
      <div id="egen-miljokilde" style={wrapperStyle}>
        <div className="em-eyebrow">Admin: legg inn egne miljøtall fra en kilde</div>
        {current ? (
          <>
            <span
              className="em-chip"
              style={{
                alignSelf: "flex-start",
                background: "var(--em-data-bg, #eef2ff)",
                color: "var(--em-data-ink, #3730a3)",
              }}
            >
              Egendefinert kilde i bruk
            </span>
            <p style={{ fontSize: 13.5, margin: 0 }}>«{current.sourceTitle}»</p>
            {current.sourceUrl ? (
              <a
                href={current.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  fontSize: 12.5,
                  color: "var(--em-clay)",
                  textDecoration: "underline",
                  wordBreak: "break-all",
                }}
              >
                {current.sourceUrl}
              </a>
            ) : null}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="em-btn em-btn--ghost em-btn--sm"
                disabled={pending}
                onClick={() => setOpen(true)}
              >
                Rediger
              </button>
              <button
                type="button"
                className="em-btn em-btn--ghost em-btn--sm"
                disabled={pending}
                style={{ color: "#9a3b2e" }}
                onClick={() => run(() => deleteIngredientEnvironmentSource({ ingredientId, slug }))}
              >
                Fjern
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="em-faint" style={{ fontSize: 12.5, margin: 0 }}>
              Har du miljøtall fra en vitenskapelig kilde? Legg dem inn selv når standard-tallene ikke
              passer for denne råvaren. Da får ingrediensen en miljøskår basert på din kilde.
            </p>
            <button
              type="button"
              className="em-btn em-btn--ghost em-btn--sm"
              style={{ alignSelf: "flex-start" }}
              disabled={pending}
              onClick={() => setOpen(true)}
            >
              Legg inn egne miljøtall
            </button>
          </>
        )}
        {error ? <CaveatBox warn>{error}</CaveatBox> : null}
      </div>
    );
  }

  return (
    <div id="egen-miljokilde" style={wrapperStyle}>
      <div className="em-eyebrow">Admin: legg inn egne miljøtall fra en kilde</div>
      <p className="em-faint" style={{ fontSize: 12.5, margin: 0 }}>
        Fyll inn de tallene kilden din har – resten kan stå tomme. Alle tall er per kilo av råvaren. Bruk
        punktum eller komma for desimaler.
      </p>
      {hasStandardData && !current ? (
        <p className="em-faint" style={{ fontSize: 12.5, margin: 0 }}>
          Denne ingrediensen har allerede en miljøskår fra standard-data. Tallene du legger inn her
          erstatter dem for denne ingrediensen.
        </p>
      ) : null}

      <input
        type="text"
        value={sourceTitle}
        onChange={(event) => setSourceTitle(event.target.value)}
        placeholder="Hva heter kilden? (tittel eller referanse)"
        className="em-input"
      />
      <input
        type="url"
        value={sourceUrl}
        onChange={(event) => setSourceUrl(event.target.value)}
        placeholder="Lenke til kilden (valgfritt, https://…)"
        className="em-input"
      />

      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 4 }}>
        {MANUAL_ENVIRONMENT_INDICATORS.map((spec) => (
          <label key={spec.key} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
            <span style={{ fontSize: 13, fontWeight: 500 }}>
              {spec.label}{" "}
              <span className="em-faint" style={{ fontWeight: 400 }}>
                ({spec.unitLabel})
              </span>
            </span>
            <input
              type="text"
              inputMode="decimal"
              value={values[spec.key] ?? ""}
              onChange={(event) =>
                setValues((prev) => ({ ...prev, [spec.key]: event.target.value }))
              }
              placeholder="—"
              className="em-input"
            />
          </label>
        ))}
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
        <button
          type="button"
          className="em-btn em-btn--primary em-btn--sm"
          disabled={pending}
          onClick={onSave}
        >
          {pending ? "Lagrer …" : "Lagre kilde og tall"}
        </button>
        <button
          type="button"
          className="em-btn em-btn--ghost em-btn--sm"
          disabled={pending}
          onClick={() => {
            setOpen(false);
            setError(null);
          }}
        >
          Avbryt
        </button>
      </div>

      {error ? <CaveatBox warn>{error}</CaveatBox> : null}
    </div>
  );
}
