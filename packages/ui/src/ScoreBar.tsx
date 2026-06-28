import { SCORE_DIMENSION_LABELS_NB, SCORE_MAX } from "@etisk-mat/domain";
import type { Score } from "@etisk-mat/domain";
import { ExampleDataBadge } from "./ExampleDataBadge";

/** Viser én skår med verdi, confidence og tydelig merking av eksempeldata. */
export function ScoreBar({ score }: { score: Score }) {
  const label = SCORE_DIMENSION_LABELS_NB[score.dimension];
  const widthPct = Math.round((score.value / SCORE_MAX) * 100);
  const confidencePct = Math.round(score.confidence * 100);

  return (
    <div className="em-scorerow">
      <span className="em-scorerow__label">{label}</span>
      <span
        className="em-scorerow__band"
        style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
      >
        {score.isExampleData ? <ExampleDataBadge /> : null}
        <span>{score.value}/100</span>
      </span>
      <div
        className="em-bar"
        role="meter"
        aria-valuenow={score.value}
        aria-valuemin={0}
        aria-valuemax={SCORE_MAX}
        aria-label={label}
      >
        <div className="em-bar__fill" style={{ width: `${widthPct}%` }} />
      </div>
      <span className="em-faint" style={{ gridColumn: "1 / -1", fontSize: 11 }}>
        Sikkerhet (confidence): {confidencePct}%
      </span>
    </div>
  );
}
