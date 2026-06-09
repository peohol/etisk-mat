"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import type { Score, ScoreDimension } from "@etisk-mat/domain";
import { Icon } from "./Icon";
import { bandColor, dimLabel, scoreState } from "./score-logic";
import {
  CaveatBox,
  ConfidenceMeter,
  EmptyInline,
  Sheet,
  SourceRow,
} from "./design";
import type { SourceLike } from "./design";

/* «Hvorfor denne vurderingen?» — enkel + teknisk forklaring. Tro port av design/app/components2.jsx,
   tilpasset domenets `Score` (factors med fortegnsbærende contribution). */

function FactorItem({ kind, children }: { kind: "pos" | "neg" | "miss"; children: ReactNode }) {
  const sign = kind === "pos" ? "+" : kind === "neg" ? "−" : "?";
  return (
    <div className={`em-factor em-factor--${kind}`}>
      <span className="em-factor__sign">{sign}</span>
      <span style={{ paddingTop: 1 }}>{children}</span>
    </div>
  );
}

export interface ExplanationSubject {
  dimension: ScoreDimension;
  score: Score | undefined;
  /** Tittel på subjektet (oppskrift/ingrediens) som vises i undertittelen. */
  subjectTitle: string;
  /** Kilder bak vurderingen, oppløst av siden (recipe.source m.m.). */
  sources?: SourceLike[];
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
  const pct = state.value != null ? Math.max(6, Math.min(100, state.value)) : 0;
  const barClass = `em-bar${state.kind === "preliminary" ? " em-bar--preliminary" : ""}${
    state.kind === "unscored" ? " em-bar--missing" : ""
  }`;

  const factors = explanation?.factors ?? [];
  const positives = factors.filter((factor) => factor.contribution > 0);
  const negatives = factors.filter((factor) => factor.contribution < 0);
  const caveats = explanation?.caveats ?? [];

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
      {/* topp: nivå + stolpe + confidence */}
      <div className="em-card em-card--pad" style={{ background: "var(--em-surface-2)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 9 }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 15 }}>
            <span style={{ color: state.kind === "unscored" ? "var(--em-ink-3)" : color.ink, display: "flex" }}>
              <Icon name={dimension} size={18} />
            </span>
            {state.bandLabel}
            {state.value != null ? (
              <span className="em-mono em-faint" style={{ fontWeight: 500, fontSize: 12 }}>
                ~{Math.round(state.value)}/100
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
        {score?.formulaVersion ? (
          <div style={{ marginTop: 10 }}>
            <span className="em-chip em-chip--neutral em-mono" style={{ fontSize: 10.5 }}>
              {score.formulaVersion}
            </span>
          </div>
        ) : null}
      </div>

      {!explanation?.summary ? (
        <EmptyInline
          icon="missing"
          title="Ingen forklaring tilgjengelig"
          text="Denne dimensjonen er ikke vurdert ennå, så det finnes ikke noe forklaringsgrunnlag."
        />
      ) : tab === "enkel" ? (
        <>
          <p style={{ fontSize: 14, lineHeight: 1.55 }}>{explanation.summary}</p>

          {positives.length > 0 ? (
            <div>
              <div className="em-eyebrow" style={{ marginBottom: 8 }}>
                Trekker opp
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {positives.map((factor, index) => (
                  <FactorItem key={index} kind="pos">
                    {factor.label}
                  </FactorItem>
                ))}
              </div>
            </div>
          ) : null}
          {negatives.length > 0 ? (
            <div>
              <div className="em-eyebrow" style={{ marginBottom: 8 }}>
                Trekker ned
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {negatives.map((factor, index) => (
                  <FactorItem key={index} kind="neg">
                    {factor.label}
                  </FactorItem>
                ))}
              </div>
            </div>
          ) : null}
          {caveats.length > 0 ? <CaveatBox title="Forbehold. " items={caveats} /> : null}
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
              Formelversjon
            </div>
            <span className="em-chip em-chip--neutral em-mono" style={{ fontSize: 11 }}>
              {score?.formulaVersion ?? "–"}
            </span>
          </div>
          <div>
            <div className="em-eyebrow" style={{ marginBottom: 6 }}>
              Datagrunnlag
            </div>
            <p style={{ fontSize: 13.5, lineHeight: 1.5 }}>{explanation.summary}</p>
          </div>
          {factors.length > 0 ? (
            <div>
              <div className="em-eyebrow" style={{ marginBottom: 8 }}>
                Faktorer
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {factors.map((factor, index) => (
                  <div key={index} className="em-card" style={{ padding: 11, borderRadius: 12 }}>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{factor.label}</div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 7, flexWrap: "wrap" }}>
                      <span className="em-chip em-chip--data em-mono" style={{ fontSize: 10.5 }}>
                        bidrag {factor.contribution > 0 ? "+" : ""}
                        {factor.contribution}
                        {factor.weight != null ? ` · vekt ${factor.weight}` : ""}
                      </span>
                    </div>
                    {factor.note ? (
                      <div className="em-srcrow__meta" style={{ marginTop: 6 }}>
                        {factor.note}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}
          <div className="em-stats">
            <div className="em-stat">
              <div className="em-stat__k">Confidence</div>
              <div className="em-stat__v em-mono">{score?.confidence != null ? score.confidence.toFixed(2) : "–"}</div>
            </div>
            <div className="em-stat">
              <div className="em-stat__k">Eksempeldata</div>
              <div className="em-stat__v" style={{ fontSize: 14 }}>
                {score?.isExampleData ? "Ja" : "Nei"}
              </div>
            </div>
          </div>
          {caveats.length > 0 ? <CaveatBox title="Forbehold. " items={caveats} /> : null}
          <CaveatBox warn icon="alert" title="Ikke publiserbar. ">
            Eksempeldata med lav sikkerhet. Skal ikke vises som en reell vurdering.
          </CaveatBox>
        </>
      )}

      <p className="em-faint" style={{ fontSize: 11, textAlign: "center", marginTop: 4 }}>
        Alle tall her er eksempeldata.
      </p>
    </Sheet>
  );
}
