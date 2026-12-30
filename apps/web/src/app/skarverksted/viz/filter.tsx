"use client";

import type { CSSProperties, ReactNode } from "react";
import type { ScoreDimension } from "@etisk-mat/domain";
import { dimLabel, scoreState } from "@etisk-mat/ui";
import type { Score } from "@etisk-mat/domain";
import { colorsAt } from "./colors";
import { useDesign } from "./design";
import { DimensionIcon, ScaleText, ScaleTicks } from "./graphics";
import styles from "./filter.module.css";

/* Et krav er ikke en skår. Derfor brukes appens valgfarge og aldri en skårfarge, håndtaket er en klamme som peker mot det
 * som slipper gjennom, og kravet står med ord. */

const HANDLE = 16;

export function MinScoreSlider({
  today,
  dimension,
  label,
  value,
  onChange,
  values,
}: {
  /** Glidebryteren i dagens design, med fargen i den valgte skalaen. */
  today: (color: string) => ReactNode;
  dimension: ScoreDimension;
  label: string;
  value: number;
  onChange: (value: number) => void;
  /** Skåren til hver oppskrift. `null` der den mangler. */
  values: readonly (number | null)[];
}) {
  const design = useDesign("filter");
  const { look } = design;
  if (look.form === "today") {
    const { band } = scoreState({ value, confidence: 1 } as Score);
    return <div data-skar="filter">{today(colorsAt(value, band, design.color).solid)}</div>;
  }
  const known = values.filter((score) => score !== null);
  const passing = known.filter((score) => score >= value).length;
  const missing = values.length - known.length;
  const word = scoreState({ value, confidence: 1 } as Score).bandLabel.toLowerCase();
  return (
    <div className={`emd-rail__group ${styles.filter}`} data-skar="filter">
      <div className={styles.head}>
        <span className={styles.name}>
          <DimensionIcon dimension={dimension} design={design} muted={false} />
          {dimLabel(dimension)}
        </span>
        <output className={styles.requirement} data-none={value === 0 || undefined}>
          {value === 0 ? (
            "Ingen grense"
          ) : (
            <>
              Minst{" "}
              {look.number === "no" ? (
                word
              ) : (
                <b
                  style={{
                    fontSize: look.numberSize,
                    fontWeight: look.numberWeight,
                    fontFamily: `var(--em-font-${{ sans: "ui", serif: "display", mono: "mono" }[look.numberFont]})`,
                  }}
                >
                  {value}
                </b>
              )}
            </>
          )}
        </output>
      </div>
      <div className={styles.control} style={{ "--handle": `${HANDLE}px` } as CSSProperties}>
        <Requirement value={value} design={design} />
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
          aria-label={label}
          aria-valuetext={value === 0 ? "Ingen grense" : `Minst ${value}, ${word}`}
          className={styles.input}
        />
        <div className={styles.under} aria-hidden="true">
          {look.dots === "yes" ? (
            <span className={styles.dots}>
              {known.map((score, index) => (
                <i
                  key={index}
                  data-in={score >= value || undefined}
                  style={{ left: `${score}%` }}
                />
              ))}
            </span>
          ) : null}
          <ScaleText look={look} />
        </div>
      </div>
      {look.dots === "yes" ? (
        <p className={styles.count}>
          {value === 0
            ? "Hver strek er en oppskrift."
            : `${passing} av ${values.length} oppskrifter${missing > 0 ? `, ${missing} uten vurdering vises ikke` : ""}`}
        </p>
      ) : null}
    </div>
  );
}

/** Området som slipper gjennom, i formen til retningen. */
function Requirement({ value, design }: { value: number; design: ReturnType<typeof useDesign> }) {
  const { look } = design;
  const strokes = look.form === "monogram";
  return (
    <span
      aria-hidden="true"
      className={styles.track}
      data-track={look.track}
      data-none={value === 0 || undefined}
    >
      <span
        className={styles.area}
        style={
          {
            "--from": `${value}%`,
            height: strokes ? look.height : look.thickness,
            borderRadius: look.form === "type" ? 0 : look.thickness,
            ...(strokes
              ? {
                  "--stroke": `${look.thickness}px`,
                  "--pitch": `${look.thickness + look.gap}px`,
                  "--slant": `${90 + look.slant}deg`,
                }
              : {}),
          } as CSSProperties
        }
        data-strokes={strokes || undefined}
      />
      <ScaleTicks look={look} />
    </span>
  );
}
