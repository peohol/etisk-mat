"use client";

import type { Score, ScoreDimension } from "@etisk-mat/domain";
import { Icon } from "./Icon";
import { dimLabel, DIMENSION_EXPLAINERS, isFactorMissing, readScore } from "./score-logic";
import type { ConfInfo } from "./score-logic";
import { CaveatBox, ConfidenceMeter, EmptyInline } from "./design";
import { ScoreFactors, ScoreFigure } from "./scores";
import { Sheet } from "./Sheet";

/* «Hvorfor denne vurderingen?»: skåren, delene den er bygget av, og hvor mye vi vet. Metoden ligger samlet under
   «Metode». */

export interface ExplanationSubject {
  dimension: ScoreDimension;
  score: Score | undefined;
  /** Tittel på subjektet (oppskrift/ingrediens) som vises i undertittelen. */
  subjectTitle: string;
  /** Hva slags subjekt vurderingen gjelder (styrer formuleringen om helheten). */
  subjectKind?: "recipe" | "ingredient";
}

const BASIS_TEXT: Record<ConfInfo["level"], string> = {
  0: "Vi vet for lite til å gi en ordentlig vurdering. Tallet er bare en pekepinn.",
  1: "Vi mangler en del data, eller må bruke tall fra liknende mat. Skåren kan endre seg når vi vet mer.",
  2: "Vi har gode data om det meste, men ikke om alt.",
  3: "Vi har gode data om det som teller mest.",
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
  const { dimension, score, subjectTitle, subjectKind } = subject;
  const { what } = DIMENSION_EXPLAINERS[dimension];
  const reading = readScore(score, dimLabel(dimension));
  const factors = score?.explanation.factors ?? [];
  const missing = factors.filter(isFactorMissing).length;
  const notices = score?.explanation.notices ?? [];

  return (
    <Sheet
      title="Hvorfor denne vurderingen?"
      subtitle={`${reading.label} · ${subjectTitle}`}
      onClose={onClose}
      centered={centered}
    >
      <div className="em-why">
        <ScoreFigure dimension={dimension} reading={reading} large />
        {reading.value === null ? (
          <EmptyInline
            icon="missing"
            title="Ikke vurdert ennå"
            text={`Vi vurderer ${what} Det mangler gode nok data til dette ennå, så vi viser ingen vurdering i stedet for å gjette.`}
          />
        ) : (
          <>
            <p>Skåren viser {what} Høyere tall er bedre.</p>
            {factors.length > missing ? (
              <section>
                <h3>Dette bygger skåren på</h3>
                <ScoreFactors dimension={dimension} factors={factors} subjectKind={subjectKind} />
              </section>
            ) : null}
            <section>
              <h3>Hvor mye vi vet</h3>
              <ConfidenceMeter confidence={score?.confidence} />
              <p>{BASIS_TEXT[reading.basis.level]}</p>
              {missing > 0 && dimension !== "ethics" ? (
                <p>
                  {missing === 1 ? "Én del" : `${missing} deler`} av vurderingen mangler data og er
                  ikke med.
                </p>
              ) : null}
            </section>
            {notices.length > 0 ? <CaveatBox icon="info">{notices.join(" ")}</CaveatBox> : null}
          </>
        )}
        <a className="em-linkbtn" href="/metode">
          Slik vurderer vi maten <Icon name="chevron" size={12} />
        </a>
      </div>
    </Sheet>
  );
}
