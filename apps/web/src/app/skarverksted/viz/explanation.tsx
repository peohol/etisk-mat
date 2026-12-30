"use client";

import type { Score, ScoreDimension } from "@etisk-mat/domain";
import {
  CaveatBox,
  describeScoreFactor,
  dimLabel,
  DIMENSION_EXPLAINERS,
  EmptyInline,
  ExplanationPanel as ExplanationPanelToday,
  Icon,
  Sheet,
  type ExplanationSubject,
} from "@etisk-mat/ui";
import { useDesign, type Design } from "./design";
import { Graphic } from "./graphics";
import { BANDS, readScore, type Reading } from "./reading";
import { BasisMeter, ScoreFigure, ScoreNumber } from "./scores";
import styles from "./explanation.module.css";

/* «Hvorfor?» med samme grafikk som resten av appen. Delene står etter hvor mye de trekker ned, med den tyngste først. */

type Factor = Score["explanation"]["factors"][number];

/** Hvor mye en del trekker ned, etter formelen til skåren. Brukes bare til rekkefølgen og vises aldri som tall. */
export function pull(dimension: ScoreDimension, { value = 100, weight = 1 }: Factor): number {
  if (dimension === "ethics") return weight * -Math.log(Math.max(value, 0.1) / 100);
  if (dimension === "welfare") return weight * (1 - Math.sqrt(value / 100));
  return weight * (100 - value);
}

/** Delene med verdi, sortert, og om den første trekker merkbart mer ned enn de andre. */
export function rankFactors(dimension: ScoreDimension, factors: readonly Factor[]) {
  const ranked = factors
    .filter((factor) => factor.value != null)
    .map((factor) => ({ factor, pull: pull(dimension, factor) }))
    .sort((a, b) => b.pull - a.pull);
  const [first, second] = ranked;
  return {
    ranked: ranked.map(({ factor }) => factor),
    heaviest:
      first && second && first.factor.value! < 80 && first.pull > second.pull * 1.15
        ? first.factor
        : null,
  };
}

/**
 * Hvor stor andel av skåren en del faktisk står for. Mangler en del av helsen eller miljøet, fordeles
 * vekten på delene som er igjen. For dyrevelferd er vekten andelen av kaloriene, og den endres ikke.
 */
export function shareOf(
  dimension: ScoreDimension,
  factor: Factor,
  factors: readonly Factor[],
): number | null {
  if (factor.weight == null) return null;
  if (dimension !== "health" && dimension !== "environment") return factor.weight;
  const available = factors.reduce(
    (sum, { value, weight }) => (value == null ? sum : sum + (weight ?? 0)),
    0,
  );
  return available > 0 ? factor.weight / available : null;
}

const WEIGHT_TEXT: Partial<Record<ScoreDimension, (percent: number) => string>> = {
  health: (percent) => `Teller ${percent} % av helseskåren`,
  environment: (percent) => `Teller ${percent} % av miljøskåren`,
  welfare: (percent) => `${percent} % av kaloriene i retten`,
  ethics: (percent) => `Vekt ${percent} %`,
};

/** Samme grafikk som over, i en mindre utgave til hver del av skåren. */
const smaller = (design: Design): Design => ({
  ...design,
  look: {
    ...design.look,
    thickness: Math.max(1.5, design.look.thickness * 0.55),
    height: design.look.height * 0.65,
    markerSize: design.look.markerSize * 0.62,
    segments: Math.min(20, design.look.segments),
    gap: design.look.gap * 0.6,
    numberSize: 17,
    icon: "none",
    iconPlace: "left",
    ticks: "none",
    tickText: "none",
    rule: "length",
    orient: "horizontal",
    word: "no",
    length: 100,
  },
});

/** Delene skåren er bygget av. */
export function ScoreFactors({
  dimension,
  factors,
  subjectKind = "recipe",
}: {
  dimension: ScoreDimension;
  factors: readonly Factor[];
  subjectKind?: "recipe" | "ingredient";
}) {
  const design = useDesign("detail");
  if (design.look.form === "today") {
    return (
      <div className={styles.today} data-skar="detail">
        {factors
          .filter((factor) => factor.value != null)
          .map((factor) => (
            <div key={factor.label} className="em-factor em-factor--pos">
              <span className="em-factor__sign">
                <Icon name="check" size={11} />
              </span>
              <div style={{ fontSize: 13.5, fontWeight: 500 }}>
                {describeScoreFactor(dimension, factor, subjectKind)}
              </div>
            </div>
          ))}
      </div>
    );
  }
  const { ranked, heaviest } = rankFactors(dimension, factors);
  const small = smaller(design);
  return (
    <ol className={styles.factors} data-skar="detail">
      {ranked.map((factor) => {
        const text = describeScoreFactor(dimension, factor, subjectKind);
        const split = text.indexOf(": ");
        const [name, description] =
          split > 0 ? [text.slice(0, split), text.slice(split + 2)] : [factor.label, text];
        const reading = readScore(dimension, { value: factor.value!, confidence: 1 }, small, name);
        const share = Math.round((shareOf(dimension, factor, factors) ?? 0) * 100);
        return (
          <li key={factor.label} className={styles.factor} data-form={small.look.form}>
            <span className={styles.factorName}>
              {name}
              {factor === heaviest ? <em>Trekker mest ned</em> : null}
            </span>
            <span className={styles.factorValue}>
              <span className="sr-only">omtrent {reading.value} av 100</span>
              <span aria-hidden="true">
                <ScoreNumber reading={reading} design={small} />
              </span>
            </span>
            <span aria-hidden="true" className={styles.factorGraphic}>
              <Graphic reading={reading} design={small} />
            </span>
            <span className={styles.factorText}>
              {description.charAt(0).toUpperCase() + description.slice(1)}
              {share > 0 && subjectKind === "recipe" && WEIGHT_TEXT[dimension] ? (
                <span> {WEIGHT_TEXT[dimension]!(share)}.</span>
              ) : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

const range = ({ from, to }: (typeof BANDS)[number]) =>
  to === 100 ? `${from}–100` : `${from}–${to - 1}`;

/** Hva nivåene betyr, med det skåren ligger på uthevet. */
function Levels({ reading }: { reading: Reading }) {
  return (
    <p className={styles.levels}>
      {BANDS.map((band) => (
        <span
          key={band.from}
          data-current={
            (reading.state.kind === "scored" && band.label === reading.state.bandLabel) || undefined
          }
        >
          {band.label} {range(band)}
        </span>
      ))}
    </p>
  );
}

const BASIS_TEXT = [
  "Vi vet for lite til å gi en ordentlig vurdering. Tallet er bare en pekepinn.",
  "Vi mangler en del data, eller må bruke tall fra liknende mat. Skåren kan endre seg når vi vet mer.",
  "Vi har gode data om det meste, men ikke om alt.",
  "Vi har gode data om det som teller mest.",
] as const;

export function ExplanationPanel({
  subject,
  centered,
  onClose,
}: {
  subject: ExplanationSubject;
  centered?: boolean;
  onClose: () => void;
}) {
  const design = useDesign("detail");
  if (design.look.form === "today") {
    return <ExplanationPanelToday subject={subject} centered={centered} onClose={onClose} />;
  }
  return (
    <Sheet
      title="Hvorfor denne vurderingen?"
      subtitle={`${dimLabel(subject.dimension)} · ${subject.subjectTitle}`}
      onClose={onClose}
      centered={centered}
    >
      <ExplanationBody {...subject} design={design} />
    </Sheet>
  );
}

/** Innholdet i vinduet, også brukt der alt vises ved siden av hverandre i galleriet. */
export function ExplanationBody({
  dimension,
  score,
  subjectKind = "recipe",
  design,
}: Pick<ExplanationSubject, "dimension" | "score" | "subjectKind"> & { design: Design }) {
  const explainer = DIMENSION_EXPLAINERS[dimension];
  const reading = readScore(dimension, score, design);
  const factors = score?.explanation.factors ?? [];
  const missing = factors.filter((factor) => factor.value == null).length;
  const notices = score?.explanation.notices ?? [];
  return (
    <div className={styles.body}>
      <div className={styles.head} data-skar="detail">
        <ScoreFigure
          reading={reading}
          design={{
            ...design,
            look: { ...design.look, layout: design.look.form === "type" ? "figure" : "above" },
          }}
        />
        {reading.value !== null && design.look.tickText === "none" ? (
          <Levels reading={reading} />
        ) : null}
      </div>
      {reading.value === null ? (
        <EmptyInline
          icon="missing"
          title="Ikke vurdert ennå"
          text={`Vi vurderer ${explainer.what} Det mangler gode nok data til dette ennå, så vi viser ingen vurdering i stedet for å gjette.`}
        />
      ) : (
        <>
          <p>Skåren viser {explainer.what} Høyere tall er bedre.</p>
          {factors.some((factor) => factor.value != null) ? (
            <section>
              <h3>Dette bygger skåren på</h3>
              <ScoreFactors dimension={dimension} factors={factors} subjectKind={subjectKind} />
            </section>
          ) : null}
          <section>
            <h3>Hvor mye vi vet</h3>
            <p className={styles.basis}>
              <BasisMeter reading={reading} />
              <strong>{reading.basisLabel}.</strong>
            </p>
            <p>{BASIS_TEXT[reading.basis]}</p>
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
      <a className="em-linkbtn" href="/metode" style={{ alignSelf: "flex-start" }}>
        Slik vurderer vi maten <Icon name="chevron" size={12} />
      </a>
    </div>
  );
}
