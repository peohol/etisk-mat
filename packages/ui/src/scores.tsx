import type { Score, ScoreDimension } from "@etisk-mat/domain";
import { Icon } from "./Icon";
import {
  describeScoreFactor,
  DETAIL_DIMENSIONS,
  dimLabel,
  rankFactors,
  readScore,
  SCORE_BANDS,
  shareOf,
} from "./score-logic";
import type { ScoreFactor, ScoreReading } from "./score-logic";

/* Skårene som ringer (design/skarer.md). Tallet står alltid ved siden av ringen, med «~» foran når grunnlaget er
   svakt. Stilene ligger under «Skår» i globals.css. */

type Scores = readonly Score[];
const find = (scores: Scores, dimension: ScoreDimension) =>
  scores.find((score) => score.dimension === dimension);

/** Målene i piksler: på kort, for delene av en skår, på siden og øverst i «Hvorfor?». */
const RINGS = {
  card: { size: 32, stroke: 3, icon: 18 },
  part: { size: 42, stroke: 3.3, icon: 0 },
  page: { size: 48, stroke: 5, icon: 30 },
  detail: { size: 60, stroke: 6, icon: 40 },
} as const;
/** Ringen er åpen nederst, så 0 og 100 aldri møtes. */
const SWEEP = 270;

function ScoreRing({
  reading: { value, color },
  kind,
  dimension,
}: {
  reading: ScoreReading;
  kind: keyof typeof RINGS;
  /** Ikonet i midten. Utelates for delene av en skår. */
  dimension?: ScoreDimension;
}) {
  const { size, stroke, icon } = RINGS[kind];
  const center = size / 2;
  const arc = {
    cx: center,
    cy: center,
    r: (size - stroke) / 2,
    fill: "none",
    pathLength: 360,
    strokeLinecap: "round" as const,
    transform: `rotate(${90 + (360 - SWEEP) / 2} ${center} ${center})`,
  };
  const filled = ((value ?? 0) / 100) * SWEEP;
  return (
    <span className="em-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden="true">
        {value === null ? (
          // Stiplet og tom, så en manglende skår aldri kan leses som 0.
          <circle {...arc} stroke="var(--em-line-strong)" strokeWidth={1.5} strokeDasharray="9 9" />
        ) : (
          <circle
            {...arc}
            stroke="var(--em-surface-sunken)"
            strokeWidth={stroke}
            strokeDasharray={`${SWEEP} 360`}
          />
        )}
        {filled > 0 && color ? (
          <circle {...arc} stroke={color} strokeWidth={stroke} strokeDasharray={`${filled} 720`} />
        ) : null}
      </svg>
      {dimension ? <Icon name={dimension} size={icon} mono={value === null} /> : null}
    </span>
  );
}

/** Uten kjent verdi brukes en strek, aldri 0. */
function ScoreNumber({ reading: { value, weak } }: { reading: ScoreReading }) {
  return (
    <span className="em-scorenumber" data-missing={value === null || undefined}>
      {weak ? <span className="em-scorenumber__weak">~</span> : null}
      {value ?? "–"}
    </span>
  );
}

/** Alle skårene til en rett, tett samlet: på kort og øverst i oppskriften. */
export function CompactScores({ scores }: { scores: Scores }) {
  return (
    <span className="em-scoreset">
      {DETAIL_DIMENSIONS.map((dimension) => {
        const reading = readScore(find(scores, dimension), dimLabel(dimension));
        return (
          <span key={dimension} className="em-scoreset__item">
            <span className="sr-only">{reading.spoken}</span>
            <span aria-hidden="true">
              <ScoreRing reading={reading} kind="card" dimension={dimension} />
              <ScoreNumber reading={reading} />
            </span>
          </span>
        );
      })}
    </span>
  );
}

/** Ring, navn, tall og nivå for én skår. */
export function ScoreFigure({
  dimension,
  reading,
  large = false,
}: {
  dimension: ScoreDimension;
  reading: ScoreReading;
  large?: boolean;
}) {
  return (
    <div className={`em-scorefigure${large ? " em-scorefigure--large" : ""}`}>
      <span className="sr-only">{reading.spoken}</span>
      <span aria-hidden="true">
        <ScoreRing reading={reading} kind={large ? "detail" : "page"} dimension={dimension} />
      </span>
      <span aria-hidden="true">
        <span className="em-scorefigure__name">{reading.label}</span>
        <span className="em-scorefigure__value">
          <ScoreNumber reading={reading} />
          {reading.state.bandLabel}
        </span>
      </span>
    </div>
  );
}

/** Én skår på siden til en rett eller ingrediens. `onWhy` gjør «Hvorfor?»-knappen synlig. */
export function ScoreRow({
  dimension,
  score,
  onWhy,
}: {
  dimension: ScoreDimension;
  score: Score | undefined;
  onWhy?: (dimension: ScoreDimension) => void;
}) {
  const reading = readScore(score, dimLabel(dimension));
  return (
    <div className="em-scorerow">
      <ScoreFigure dimension={dimension} reading={reading} />
      <div className="em-scorerow__side">
        {reading.weak || reading.value === null ? <span>{reading.basis.label}</span> : null}
        {onWhy && score?.explanation.summary ? (
          <button
            type="button"
            className="em-linkbtn"
            onClick={() => onWhy(dimension)}
            aria-label={`Hvorfor? ${reading.label}`}
          >
            Hvorfor? <Icon name="chevron" size={12} />
          </button>
        ) : null}
      </div>
      {score?.explanation.notices?.map((notice) => (
        <p key={notice} className="em-scorerow__notice">
          {notice}
        </p>
      ))}
    </div>
  );
}

/** Alle skårene på siden til en rett. */
export function ScoreList({
  scores,
  onWhy,
}: {
  scores: Scores;
  onWhy?: (dimension: ScoreDimension) => void;
}) {
  return (
    <div className="em-scorelist">
      {DETAIL_DIMENSIONS.map((dimension) => (
        <ScoreRow
          key={dimension}
          dimension={dimension}
          score={find(scores, dimension)}
          onWhy={onWhy}
        />
      ))}
    </div>
  );
}

/** Hva tallene, nivåene og tegnet betyr. */
export function ScoreKey() {
  const [low, middle, high] = SCORE_BANDS;
  return (
    <p className="em-scorekey">
      Skalaen går fra 0 til 100. {low.label} er under {middle.from}, {middle.label.toLowerCase()} er{" "}
      {middle.from} til {high.from - 1}, og {high.label.toLowerCase()} er {high.from} eller mer. ~
      foran tallet betyr at vi har et svakt grunnlag.
    </p>
  );
}

const WEIGHT_TEXT: Partial<Record<ScoreDimension, (percent: number) => string>> = {
  health: (percent) => `Teller ${percent} % av helseskåren.`,
  environment: (percent) => `Teller ${percent} % av miljøskåren.`,
  welfare: (percent) => `${percent} % av kaloriene i retten.`,
  ethics: (percent) => `Vekt ${percent} %.`,
};

/** Navnet på en del av en skår, og det vi sier om den. */
export function factorText(
  dimension: ScoreDimension,
  factor: ScoreFactor,
  factors: readonly ScoreFactor[],
  subjectKind: "recipe" | "ingredient",
): { name: string; description: string } {
  const text = factor.borrowed
    ? `${factor.label}: skåren er lånt, så vi viser ikke noe eget tall.`
    : describeScoreFactor(dimension, factor, subjectKind);
  // Beskrivelsen begynner ofte med navnet på delen: «Klimagassutslipp: liten belastning.»
  const split = text.indexOf(": ");
  const [name, said] =
    split > 0 ? [text.slice(0, split), text.slice(split + 2)] : [factor.label, text];
  const percent = Math.round((shareOf(dimension, factor, factors) ?? 0) * 100);
  const share =
    subjectKind === "recipe" && percent > 0 ? WEIGHT_TEXT[dimension]?.(percent) : undefined;
  return {
    name,
    description: [
      said.charAt(0).toUpperCase() + said.slice(1),
      share && factor.animalPartOnly ? `Hele varen er ${share}` : share,
    ]
      .filter(Boolean)
      .join(" "),
  };
}

/** Delene en skår er bygget av, med det som trekker mest ned først. Deler uten data er ikke med. */
export function ScoreFactors({
  dimension,
  factors,
  subjectKind = "recipe",
}: {
  dimension: ScoreDimension;
  factors: readonly ScoreFactor[];
  subjectKind?: "recipe" | "ingredient";
}) {
  const { ranked, heaviest } = rankFactors(dimension, factors);
  if (ranked.length === 0) return null;
  return (
    <ol className="em-scorefactors">
      {ranked.map((factor) => {
        const { name, description } = factorText(dimension, factor, factors, subjectKind);
        // Grunnlaget gjelder hele skåren, så delene får ikke noe eget tegn. En lånt del har ingen verdi å vise.
        const reading = readScore(
          factor.value == null ? undefined : { value: factor.value, confidence: 1 },
          name,
        );
        return (
          <li key={factor.label}>
            <ScoreRing reading={reading} kind="part" />
            <span className="em-scorefactors__name">
              {name}
              {factor === heaviest ? <em>Trekker mest ned</em> : null}
            </span>
            <span className="em-scorefactors__value">
              <span className="sr-only">
                {reading.value === null ? "uten eget tall" : `omtrent ${reading.value} av 100`}
              </span>
              <span aria-hidden="true">
                <ScoreNumber reading={reading} />
              </span>
            </span>
            <span className="em-scorefactors__text">{description}</span>
          </li>
        );
      })}
    </ol>
  );
}
