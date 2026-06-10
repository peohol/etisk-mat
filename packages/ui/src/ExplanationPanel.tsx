"use client";

import { useState } from "react";
import type { Score, ScoreDimension } from "@etisk-mat/domain";
import { Icon } from "./Icon";
import { bandColor, confInfo, dimLabel, DIMENSION_EXPLAINERS, scoreState } from "./score-logic";
import { CaveatBox, ConfidenceMeter, EmptyInline, Sheet, SourceRow } from "./design";
import type { SourceLike } from "./design";

/* «Hvorfor denne vurderingen?» — enkel + teknisk forklaring, begge i naturlig språk uten formler.
   Målet er at vanlige brukere skal forstå alt: den enkle teksten er kort og overordnet, den
   tekniske går mer i detalj på HVORDAN vi tenker – men fortsatt med vanlige ord. */

export interface ExplanationSubject {
  dimension: ScoreDimension;
  score: Score | undefined;
  /** Tittel på subjektet (oppskrift/ingrediens) som vises i undertittelen. */
  subjectTitle: string;
  /** Kilder bak vurderingen, oppløst av siden (recipe.source m.m.). */
  sources?: SourceLike[];
}

/**
 * Er denne faktoren holdt UTENFOR fordi den mangler data? Scoringlaget markerer slike faktorer
 * eksplisitt med en note som starter på «Ikke tilgjengelig». Vi stoler på den markøren i stedet for
 * å gjette ut fra `contribution`/`evidenceIds` – ellers ville en faktor med en legitim lav/null-verdi
 * (f.eks. en etikk-delskår uten egne bevis) feilaktig blitt regnet som utelatt.
 */
function factorExcluded(factor: Score["explanation"]["factors"][number]): boolean {
  return (factor.note ?? "").toLowerCase().includes("ikke tilgjengelig");
}

/** «Teller ca. 25 %» – hvor mye faktoren betyr, i vanlig språk. */
function weightPhrase(weight: number | undefined): string | null {
  if (weight == null || weight <= 0) return null;
  return `Teller ca. ${Math.round(weight * 100)} %`;
}

export function ExplanationPanel({
  subject,
  centered,
  onClose,
}: {
  subject: ExplanationSubject;
  centered?: boolean;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"enkel" | "teknisk">("enkel");
  const { dimension, score, subjectTitle, sources = [] } = subject;
  const state = scoreState(score);
  const color = bandColor(state);
  const explanation = score?.explanation;
  const explainer = DIMENSION_EXPLAINERS[dimension];
  const conf = confInfo(score?.confidence);
  const pct = state.value != null ? Math.max(6, Math.min(100, state.value)) : 0;
  const barClass = `em-bar${state.kind === "preliminary" ? " em-bar--preliminary" : ""}${
    state.kind === "unscored" ? " em-bar--missing" : ""
  }`;

  const factors = explanation?.factors ?? [];
  const counted = factors.filter((factor) => !factorExcluded(factor));
  const missing = factors.filter(factorExcluded);
  const caveats = explanation?.caveats ?? [];

  // En kort, vanlig-språklig oppsummering generert av nivået – uavhengig av den tekniske
  // formel-teksten som scoringlaget lager.
  const plainHeadline =
    state.kind === "unscored"
      ? `Dette er ikke vurdert ennå, fordi vi mangler gode nok data.`
      : `Samlet gir dette en ${state.bandLabel.toLowerCase()} vurdering` +
        (state.value != null ? ` (rundt ${Math.round(state.value)} av 100).` : ".");

  return (
    <Sheet
      title="Hvorfor denne vurderingen?"
      subtitle={`${dimLabel(dimension)} · ${subjectTitle}`}
      onClose={onClose}
      centered={centered}
      headRight={
        <div className="em-seg">
          <button type="button" aria-pressed={tab === "enkel"} onClick={() => setTab("enkel")}>
            Enkel
          </button>
          <button type="button" aria-pressed={tab === "teknisk"} onClick={() => setTab("teknisk")}>
            Teknisk
          </button>
        </div>
      }
    >
      {/* topp: nivå + stolpe + sikkerhet i ord */}
      <div className="em-card em-card--pad" style={{ background: "var(--em-surface-2)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 9 }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 15 }}>
            <span style={{ color: state.kind === "unscored" ? "var(--em-ink-3)" : color.ink, display: "flex" }}>
              <Icon name={dimension} size={18} />
            </span>
            {state.bandLabel}
            {state.value != null ? (
              <span className="em-faint" style={{ fontWeight: 500, fontSize: 12 }}>
                rundt {Math.round(state.value)} av 100
              </span>
            ) : null}
          </span>
          <ConfidenceMeter confidence={score?.confidence ?? 0} />
        </div>
        <div className={barClass}>
          {state.kind !== "unscored" ? (
            <span className="em-bar__fill" style={{ right: `${100 - pct}%`, background: color.solid }} />
          ) : null}
        </div>
        <p className="em-faint" style={{ fontSize: 12, marginTop: 9 }}>
          Sikkerhet: {conf.label.toLowerCase()} – {state.kind === "unscored" ? "ingen data ennå" : "hvor mye vi vet om dette"}.
        </p>
      </div>

      {state.kind === "unscored" ? (
        <EmptyInline
          icon="missing"
          title="Ikke vurdert ennå"
          text={`Vi vurderer ${explainer.what} Det mangler gode nok kilder til dette ennå, så vi viser ingen verdi i stedet for å gjette.`}
        />
      ) : tab === "enkel" ? (
        <>
          <p style={{ fontSize: 14, lineHeight: 1.55 }}>
            Dette forteller deg {explainer.what} {plainHeadline}
          </p>
          {missing.length > 0 ? (
            <CaveatBox icon="info" title="Kjent hull. ">
              Noen forhold mangler det gode data for, så de er holdt utenfor regnestykket. Vi viser
              vurderingen likevel, men vær klar over at den ikke er komplett.
            </CaveatBox>
          ) : null}
          <div>
            <div className="em-eyebrow" style={{ marginBottom: 8 }}>
              Kilder brukt
            </div>
            {sources.length > 0 ? (
              sources.map((source, index) => <SourceRow key={index} source={source} />)
            ) : (
              <EmptyInline
                icon="missing"
                title="Ingen godkjente kilder"
                text="Vurderingen bygger ikke på en godkjent kilde og kan ikke publiseres som reell."
              />
            )}
          </div>
        </>
      ) : (
        <>
          <div>
            <div className="em-eyebrow" style={{ marginBottom: 6 }}>
              Hva vi vurderer
            </div>
            <p style={{ fontSize: 13.5, lineHeight: 1.5 }}>
              Dette forteller deg {explainer.what}
            </p>
          </div>
          <div>
            <div className="em-eyebrow" style={{ marginBottom: 6 }}>
              Slik er det regnet ut
            </div>
            <p style={{ fontSize: 13.5, lineHeight: 1.5 }}>{explainer.how}</p>
          </div>
          {counted.length > 0 ? (
            <div>
              <div className="em-eyebrow" style={{ marginBottom: 8 }}>
                Hva som teller med
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {counted.map((factor, index) => (
                  <div key={index} className="em-card" style={{ padding: 11, borderRadius: 12 }}>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{factor.label}</div>
                    {weightPhrase(factor.weight) ? (
                      <div className="em-faint" style={{ fontSize: 12, marginTop: 4 }}>
                        {weightPhrase(factor.weight)} av den samlede {dimLabel(dimension).toLowerCase()}vurderingen.
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}
          {missing.length > 0 ? (
            <div>
              <div className="em-eyebrow" style={{ marginBottom: 8 }}>
                Holdt utenfor (mangler data)
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {missing.map((factor, index) => (
                  <div key={index} className="em-faint" style={{ fontSize: 12.5 }}>
                    {factor.label} – vi mangler gode nok data, så dette er holdt utenfor.
                  </div>
                ))}
              </div>
            </div>
          ) : null}
          <div className="em-stats">
            <div className="em-stat">
              <div className="em-stat__k">Sikkerhet</div>
              <div className="em-stat__v" style={{ fontSize: 14 }}>{conf.label}</div>
            </div>
            <div className="em-stat">
              <div className="em-stat__k">Eksempeldata</div>
              <div className="em-stat__v" style={{ fontSize: 14 }}>
                {score?.isExampleData ? "Ja" : "Nei"}
              </div>
            </div>
          </div>
          {caveats.length > 0 ? <CaveatBox title="Forbehold. " items={caveats} /> : null}
          {score?.isExampleData ? (
            <CaveatBox warn icon="alert" title="Ikke publiserbar. ">
              Dette er eksempeldata med lav sikkerhet, ikke en reell vurdering.
            </CaveatBox>
          ) : null}
          {score?.formulaVersion ? (
            <p className="em-faint" style={{ fontSize: 11, marginTop: 2 }}>
              Metode: {score.formulaVersion}
            </p>
          ) : null}
        </>
      )}

      <p className="em-faint" style={{ fontSize: 11, textAlign: "center", marginTop: 4 }}>
        Alle tall her er eksempeldata.
      </p>
    </Sheet>
  );
}
