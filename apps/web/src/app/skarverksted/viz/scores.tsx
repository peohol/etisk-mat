"use client";

import type { CSSProperties, ReactNode } from "react";
import type { Score, ScoreDimension } from "@etisk-mat/domain";
import {
  CompactScores as CompactScoresToday,
  DETAIL_DIMENSIONS,
  Icon,
  ScoreRow as ScoreRowToday,
} from "@etisk-mat/ui";
import type { QualityDesign, SurfaceDesign } from "../settings";
import { useDesign, type Design } from "./design";
import { CommonLine, DimensionIcon, Graphic, isDimensionIconInside } from "./graphics";
import { BANDS, readScore, type Reading } from "./reading";
import styles from "./viz.module.css";

/* Skårene slik de vises på kort, i lister og på siden til en rett eller ingrediens. */

const FONTS: Record<SurfaceDesign["numberFont"], string> = {
  sans: "var(--em-font-ui)",
  serif: "var(--em-font-display)",
  mono: "var(--em-font-mono)",
};

/** Uten kjent verdi brukes en strek, aldri 0. */
export function ScoreNumber({
  reading,
  design,
  size = design.look.numberSize,
}: {
  reading: Reading;
  design: Design;
  size?: number;
}) {
  const { look, quality } = design;
  const { value, flagged, colors } = reading;
  const tinted = look.tint === "number" || look.tint === "both" || look.tint === "field";
  const sign = flagged && quality.style === "signal" ? quality.sign : null;
  return (
    <span
      className={styles.number}
      data-missing={value === null || undefined}
      style={{
        fontSize: size,
        fontFamily: FONTS[look.numberFont],
        fontWeight: look.numberWeight,
        color: value === null ? "var(--em-ink-3)" : tinted ? colors.ink : undefined,
      }}
    >
      {sign === "circa" ? <small className={styles.circa}>ca.</small> : null}
      {sign === "tilde" ? <span className={styles.tilde}>~</span> : null}
      {value ?? "–"}
      {sign === "question" ? <QuestionMark /> : null}
    </span>
  );
}

const QuestionMark = () => <span className={styles.sign}>?</span>;

export function BasisMeter({ reading }: { reading: Reading }) {
  return (
    <span className={styles.meter}>
      {[1, 2, 3].map((step) => (
        <i key={step} data-on={reading.basis >= step || undefined} />
      ))}
    </span>
  );
}

function ScoreWord({ reading, design }: { reading: Reading; design: Design }) {
  const { tint } = design.look;
  const tinted = tint === "number" || tint === "both" || tint === "field";
  return (
    <span
      className={styles.word}
      style={{ color: reading.value !== null && tinted ? reading.colors.ink : undefined }}
    >
      {reading.state.bandLabel}
    </span>
  );
}

const fieldStyle = (reading: Reading, look: SurfaceDesign): CSSProperties | undefined =>
  look.tint === "field"
    ? reading.value === null
      ? { boxShadow: "inset 0 0 0 1px var(--em-line-strong)" }
      : { background: reading.colors.soft }
    : undefined;

/** Noen former har sin egen bredde. De andre fyller plassen de får. */
const needsWidth = ({ look, surface }: Design) =>
  !(
    look.form === "ring" ||
    look.form === "monogram" ||
    (look.form === "thermo" && look.orient === "vertical" && surface !== "detail") ||
    (look.form === "type" && look.rule !== "length")
  );
/** Skalaen er en lengde, og må være like lang fra rett til rett. */
const isComparable = (design: Design) => needsWidth(design) || design.look.form === "monogram";
/** Hvor stor plass grafikken tar i bredden. */
const graphicWidth = (design: Design): CSSProperties => ({
  width: needsWidth(design) ? `${design.look.length}%` : undefined,
});

/** Like mye plass til alle tall, med og uten tegn, så grafikken får samme lengde og kan sammenlignes. */
function numberRoom({ look, quality }: Design): number {
  const sign =
    quality.overview === "none"
      ? 0
      : quality.style === "meter"
        ? 22
        : quality.style !== "signal"
          ? 0
          : quality.sign === "circa"
            ? 20
            : Math.round(look.numberSize * 0.62);
  return look.number === "no" ? sign : Math.round(look.numberSize * 1.75) + sign;
}

/** Tallet, ikonet og grafikken for én skår. Brukes på kort og i lister. */
export function CompactScore({ reading, design }: { reading: Reading; design: Design }) {
  const { look, quality } = design;
  const inside = isDimensionIconInside(design);
  const atMarker = look.number === "marker" && look.form === "scale";
  // På én linje står tallet etter grafikken.
  const after = look.layout === "inline" && (look.form !== "type" || look.rule === "length");
  const number =
    look.number === "no" ? (
      reading.flagged && quality.style === "signal" ? (
        <QuestionMark />
      ) : null
    ) : (
      <ScoreNumber reading={reading} design={design} />
    );
  return (
    <span
      className={styles.compact}
      data-layout={look.layout}
      data-form={look.form}
      data-wide={needsWidth(design) || undefined}
      data-after={after || undefined}
      data-field={look.tint === "field" || undefined}
      style={fieldStyle(reading, look)}
    >
      <span className="sr-only">{reading.spoken}</span>
      <span aria-hidden="true" className={styles.compactHead}>
        {inside ? null : (
          <DimensionIcon
            dimension={reading.dimension}
            design={design}
            muted={reading.value === null}
          />
        )}
        {look.name === "yes" ? <span className={styles.name}>{reading.label}</span> : null}
        <span
          className={styles.numbers}
          style={{ minWidth: after && isComparable(design) ? numberRoom(design) : undefined }}
        >
          {atMarker && reading.value !== null ? null : number}
          {reading.flagged && quality.style === "meter" ? <BasisMeter reading={reading} /> : null}
        </span>
      </span>
      <span aria-hidden="true" className={styles.graphic} style={graphicWidth(design)}>
        <Graphic
          reading={reading}
          design={design}
          number={atMarker && reading.value !== null ? number : undefined}
        />
      </span>
      {look.word === "yes" || (reading.flagged && quality.style === "text") ? (
        <span aria-hidden="true" className={styles.compactWords}>
          {look.word === "yes" ? <ScoreWord reading={reading} design={design} /> : null}
          {reading.flagged && quality.style === "text" ? (
            <span className={styles.basisWord}>{reading.basisLabel}</span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}

type Scores = readonly Score[];
const find = (scores: Scores, dimension: ScoreDimension) =>
  scores.find((score) => score.dimension === dimension);

/** Alle skårene til en rett, tett samlet. */
export function CompactScores({
  scores,
  surface = "card",
  dimensions = DETAIL_DIMENSIONS,
}: {
  scores: Scores;
  surface?: "card" | "list";
  dimensions?: readonly ScoreDimension[];
}) {
  const design = useDesign(surface);
  const { look } = design;
  if (look.form === "today") {
    return (
      <div data-skar={surface}>
        <CompactScoresToday scores={scores} />
      </div>
    );
  }
  const readings = dimensions.map((dimension) =>
    readScore(dimension, find(scores, dimension), design),
  );
  if (look.form === "line") {
    return (
      <span className={styles.lineset} data-skar={surface}>
        <span className="sr-only">{readings.map(({ spoken }) => spoken).join(" ")}</span>
        <span aria-hidden="true">
          <CommonLine readings={readings} design={design} />
        </span>
      </span>
    );
  }
  const columns =
    surface === "list" ? dimensions.length : look.layout === "column" ? 1 : look.columns;
  return (
    <span
      className={styles.set}
      data-folds={columns > 2 ? "" : undefined}
      data-skar={surface}
      style={
        {
          "--columns": Math.min(columns, dimensions.length),
          "--space": `${look.spacing}px`,
          "--cell": `${cellWidth(design)}px`,
        } as CSSProperties
      }
    >
      {readings.map((reading) => (
        <CompactScore key={reading.dimension} reading={reading} design={design} />
      ))}
    </span>
  );
}

/**
 * Den minste bredden som gir plass til én skår. Er kortet for smalt til alle ved siden av hverandre,
 * deles de på to rader i stedet for at tallene går inn i hverandre.
 */
function cellWidth(design: Design): number {
  const { look } = design;
  const icon = look.icon === "none" ? 0 : look.iconSize + 5;
  const name = look.name === "yes" ? 72 : 0;
  // Enten tre sifre eller to sifre og et tegn. Er det begge deler, brukes litt av luften mellom skårene.
  const digit = look.numberSize * 0.58;
  const number = look.number === "yes" ? Math.max(digit * 3, numberRoom(design) - digit) : 0;
  const graphic = look.layout === "above" ? 0 : isComparable(design) ? 32 : 16;
  return icon + name + number + graphic;
}

/** Én enkelt skår, til tabeller og galleriet. */
export function SingleScore({
  dimension,
  score,
  surface = "list",
}: {
  dimension: ScoreDimension;
  score: Score | undefined;
  surface?: "card" | "list";
}) {
  const design = useDesign(surface);
  if (design.look.form === "today") {
    // Dagens komponent tegner alltid alle fire rutene. Her vises bare den ene.
    const at = DETAIL_DIMENSIONS.indexOf(dimension);
    return (
      <span data-skar={surface} className={styles.oneTile}>
        <span className="sr-only">{readScore(dimension, score, design).spoken}</span>
        <span style={{ marginLeft: -37 * at }} aria-hidden="true">
          <CompactScoresToday scores={score ? [score] : []} />
        </span>
      </span>
    );
  }
  const reading = readScore(dimension, score, design);
  return (
    <span data-skar={surface} className={styles.single}>
      {design.look.form === "line" ? (
        <>
          <span className="sr-only">{reading.spoken}</span>
          <span aria-hidden="true">
            <CommonLine readings={[reading]} design={design} />
          </span>
        </>
      ) : (
        <CompactScore reading={reading} design={design} />
      )}
    </span>
  );
}

/** Alle skårene på siden til en rett. */
export function ScoreList({
  scores,
  onWhy,
  dimensions = DETAIL_DIMENSIONS,
}: {
  scores: Scores;
  onWhy?: (dimension: ScoreDimension) => void;
  dimensions?: readonly ScoreDimension[];
}) {
  const design = useDesign("page");
  const { look } = design;
  const line = look.form === "line";
  const today = look.form === "today";
  return (
    <div
      className={today ? undefined : styles.list}
      data-columns={line ? 2 : look.columns}
      style={
        (today
          ? {
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: "20px 40px",
            }
          : { "--space": `${look.spacing}px` }) as CSSProperties
      }
    >
      {line ? (
        <div className={styles.wide}>
          <CommonLine
            readings={dimensions.map((dimension) =>
              readScore(dimension, find(scores, dimension), design),
            )}
            design={design}
          />
        </div>
      ) : null}
      {dimensions.map((dimension) => (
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

export function ScoreRow({
  dimension,
  score,
  onWhy,
}: {
  dimension: ScoreDimension;
  score: Score | undefined;
  onWhy?: (dimension: ScoreDimension) => void;
}) {
  const design = useDesign("page");
  if (design.look.form === "today") {
    return (
      <div data-skar="page">
        <ScoreRowToday dimension={dimension} score={score} onWhy={onWhy} />
      </div>
    );
  }
  const reading = readScore(dimension, score, design);
  const canExplain = onWhy && Boolean(score?.explanation?.summary);
  return (
    <div className={styles.row} data-skar="page" data-form={design.look.form}>
      <ScoreFigure reading={reading} design={design} />
      <div className={styles.under}>
        <Basis reading={reading} design={design} />
        {canExplain ? (
          <button
            type="button"
            className={`em-linkbtn ${styles.why}`}
            onClick={() => onWhy(dimension)}
            aria-label={`Hvorfor? ${reading.label}`}
          >
            Hvorfor? <Icon name="chevron" size={12} />
          </button>
        ) : null}
      </div>
      {score?.explanation.notices?.map((notice) => (
        <p key={notice} className={styles.notice}>
          {notice}
        </p>
      ))}
    </div>
  );
}

/** Grunnlaget med ord. Tegnet på tallet forklares alltid her, så ingen må gjette hva det betyr. */
function Basis({ reading, design: { quality } }: { reading: Reading; design: Design }) {
  if (reading.value === null) return <span className={styles.basis}>Mangler datagrunnlag</span>;
  if (!reading.flagged) return <span />;
  return (
    <span className={styles.basis}>
      {quality.style === "meter" ? <BasisMeter reading={reading} /> : null}
      {reading.basisLabel}
    </span>
  );
}

/** Navn, tall, ord og grafikk for én skår, i oppstillingen som er valgt. */
export function ScoreFigure({ reading, design }: { reading: Reading; design: Design }) {
  const { look } = design;
  const inside = isDimensionIconInside(design);
  const line = look.form === "line";
  const atMarker = look.number === "marker" && look.form === "scale" && reading.value !== null;
  const number = look.number === "no" ? null : <ScoreNumber reading={reading} design={design} />;
  const word: ReactNode =
    look.word === "yes" ? <ScoreWord reading={reading} design={design} /> : null;
  return (
    <div
      className={styles.figure}
      data-layout={line ? "above" : look.layout}
      data-form={look.form}
      data-wide={needsWidth(design) || undefined}
      data-field={look.tint === "field" || undefined}
      style={
        {
          ...fieldStyle(reading, look),
          "--value": `${Math.max(84, look.numberSize * 2.45)}px`,
        } as CSSProperties
      }
    >
      <span className="sr-only">{reading.spoken}</span>
      <span aria-hidden="true" className={styles.title}>
        {inside && !line ? null : (
          <DimensionIcon
            dimension={reading.dimension}
            design={design}
            muted={reading.value === null}
          />
        )}
        <span className={styles.name}>{reading.label}</span>
      </span>
      <span aria-hidden="true" className={styles.value}>
        {word}
        {atMarker ? null : number}
      </span>
      {line ? null : (
        <span aria-hidden="true" className={styles.graphic} style={graphicWidth(design)}>
          <Graphic reading={reading} design={design} number={atMarker ? number : undefined} />
        </span>
      )}
    </div>
  );
}

const SIGNS: Record<QualityDesign["sign"], string> = {
  tilde: "~ foran",
  circa: "«ca.» foran",
  question: "Spørsmålstegn etter",
};

/** Fargenøkkelen fra i dag. De andre designene viser nivået med ord på hver skår, og trenger den ikke. */
export function ScoreKey({ children }: { children: ReactNode }) {
  const { look, quality } = useDesign("page");
  if (look.form === "today") {
    return <div style={{ borderTop: "1px solid var(--em-line)", paddingTop: 12 }}>{children}</div>;
  }
  const [low, middle, high] = BANDS;
  return look.word === "yes" ? (
    <p className={styles.key}>
      Skalaen går fra 0 til 100. {low!.label} er under {middle!.from}, middels er {middle!.from} til{" "}
      {high!.from - 1}, og god er {high!.from} eller mer.
      {look.ticks === "bands" && look.tickText === "none" && look.form !== "type"
        ? " De små merkene viser hvor nivåene skifter."
        : ""}
      {quality.style === "signal"
        ? ` ${SIGNS[quality.sign]} tallet betyr at vi har et svakt grunnlag.`
        : ""}
    </p>
  ) : null;
}
