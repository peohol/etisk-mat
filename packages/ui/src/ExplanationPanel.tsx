"use client";

import type { Score, ScoreDimension } from "@etisk-mat/domain";
import { Icon } from "./Icon";
import {
  barFillStyle,
  confInfo,
  describeScoreFactor,
  dimLabel,
  displayedScoreValue,
  DIMENSION_EXPLAINERS,
  scoreColor,
  scoreState,
} from "./score-logic";
import { CaveatBox, EmptyInline } from "./design";
import { Sheet } from "./Sheet";

/* «Hvorfor denne vurderingen?» — én enkel forklaring (ingen Enkel/Teknisk-fane). Vi beskriver i
   klartekst hvordan retten gjorde det på hver delskår (f.eks. «høyt innhold av sunne næringsstoffer»),
   ikke HVORDAN tallet regnes ut – metoden ligger samlet under «Metode». */

export interface ExplanationSubject {
  dimension: ScoreDimension;
  score: Score | undefined;
  /** Tittel på subjektet (oppskrift/ingrediens) som vises i undertittelen. */
  subjectTitle: string;
  /** Hva slags subjekt vurderingen gjelder (styrer formuleringen om helheten). */
  subjectKind?: "recipe" | "ingredient";
}

const DIMENSION_INTRO: Record<ScoreDimension, string> = {
  health: "Slik ser næringsinnholdet i retten ut:",
  environment: "Slik belaster retten miljøet:",
  welfare: "Slik ser det ut for dyra i retten:",
  ethics:
    "Etikk veier sammen helse, miljø og dyrevelferd. Er én av delene dårlig, trekker det helheten ned:",
  price: "",
};

/** Hva det «mangler andre faktorer»-forbeholdet handler om, per dimensjon. */
const MISSING_NOTE_SUBJECT: Record<ScoreDimension, string> = {
  health: "hvor sunn maten er",
  environment: "hvor mye maten belaster miljøet",
  welfare: "hvordan dyra har hatt det",
  ethics: "den etiske helheten",
  price: "prisen",
};

export function ExplanationPanel({
  subject,
  centered,
  onClose,
}: {
  subject: ExplanationSubject;
  centered?: boolean;
  onClose: () => void;
}) {
  const { dimension, score, subjectTitle, subjectKind = "recipe" } = subject;
  const state = scoreState(score);
  const color = scoreColor(state);
  const explanation = score?.explanation;
  const explainer = DIMENSION_EXPLAINERS[dimension];
  const conf = confInfo(score?.confidence);
  const pct = state.value != null ? Math.max(6, Math.min(100, state.value)) : 0;
  const barClass = `em-bar${state.kind === "preliminary" ? " em-bar--preliminary" : ""}${
    state.kind === "unscored" ? " em-bar--missing" : ""
  }`;

  const factors = explanation?.factors ?? [];
  // Delskårer vi faktisk har data for (har en verdi) vs. de som er holdt utenfor (mangler data).
  const described = factors.filter((factor) => factor.value != null);
  const notices = explanation?.notices ?? [];
  const missingCount = factors.length - described.length;

  return (
    <Sheet
      title="Hvorfor denne vurderingen?"
      subtitle={`${dimLabel(dimension)} · ${subjectTitle}`}
      onClose={onClose}
      centered={centered}
    >
      {/* topp: nivå + stolpe + sikkerhet i ord */}
      <div className="em-card em-card--pad" style={{ background: "var(--em-surface-2)" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 9,
          }}
        >
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              fontWeight: 700,
              fontSize: 15,
            }}
          >
            <span
              style={{
                color: state.kind === "unscored" ? "var(--em-ink-3)" : color.ink,
                display: "flex",
              }}
            >
              <Icon name={dimension} size={18} mono={state.kind === "unscored"} />
            </span>
            {state.bandLabel}
            {state.value != null ? (
              <span className="em-faint" style={{ fontWeight: 500, fontSize: 12 }}>
                rundt {displayedScoreValue(state)} av 100
              </span>
            ) : null}
          </span>
        </div>
        <div className={barClass}>
          {state.kind !== "unscored" ? (
            <span
              className="em-bar__fill"
              style={{ right: `${100 - pct}%`, ...barFillStyle(state) }}
            />
          ) : null}
        </div>
        <p className="em-faint" style={{ fontSize: 12, marginTop: 9 }}>
          Sikkerhet: {conf.label.toLowerCase()} –{" "}
          {state.kind === "unscored" ? "ingen data ennå" : "hvor mye vi vet om dette"}.
        </p>
      </div>

      {state.kind === "unscored" ? (
        <EmptyInline
          icon="missing"
          title="Ikke vurdert ennå"
          text={`Vi vurderer ${explainer.what} Det mangler gode nok data til dette ennå, så vi viser ingen vurdering i stedet for å gjette.`}
        />
      ) : (
        <>
          <p style={{ fontSize: 14, fontWeight: 500, lineHeight: 1.55 }}>
            Dette forteller deg {explainer.what}
          </p>

          {described.length > 0 ? (
            <div>
              <div className="em-eyebrow" style={{ marginBottom: 8 }}>
                {DIMENSION_INTRO[dimension]}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {described.map((factor, index) => (
                  <div key={index} className="em-factor em-factor--pos">
                    <span className="em-factor__sign">
                      <Icon name="check" size={11} />
                    </span>
                    <div style={{ fontSize: 13.5, fontWeight: 500, lineHeight: 1.5 }}>
                      {describeScoreFactor(dimension, factor, subjectKind)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {notices.length > 0 ? (
            <CaveatBox icon="info">{notices.join(" ")}</CaveatBox>
          ) : dimension !== "ethics" && missingCount > 0 ? (
            <CaveatBox icon="info">
              Det er også andre ting som påvirker {MISSING_NOTE_SUBJECT[dimension]}, men det har vi
              ikke gode nok data på ennå til å ta med i vurderingen. Vi jobber med saken.
            </CaveatBox>
          ) : null}
        </>
      )}

      <a className="em-linkbtn" href="/metode" style={{ alignSelf: "flex-start" }}>
        Slik vurderer vi maten <Icon name="chevron" size={12} />
      </a>
    </Sheet>
  );
}
