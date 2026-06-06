import { SCORE_DIMENSION_LABELS_NB, SCORE_MAX } from "@etisk-mat/domain";
import type { Score } from "@etisk-mat/domain";
import { ExampleDataBadge } from "./ExampleDataBadge";

/** Viser én skår med verdi, confidence og tydelig merking av eksempeldata. */
export function ScoreBar({ score }: { score: Score }) {
  const label = SCORE_DIMENSION_LABELS_NB[score.dimension];
  const widthPct = Math.round((score.value / SCORE_MAX) * 100);
  const confidencePct = Math.round(score.confidence * 100);

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="font-medium text-gray-800">{label}</span>
        <span className="flex items-center gap-2 text-gray-500">
          {score.isExampleData ? <ExampleDataBadge /> : null}
          <span>{score.value}/100</span>
        </span>
      </div>
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-gray-100"
        role="meter"
        aria-valuenow={score.value}
        aria-valuemin={0}
        aria-valuemax={SCORE_MAX}
        aria-label={label}
      >
        <div className="h-full rounded-full bg-emerald-500" style={{ width: `${widthPct}%` }} />
      </div>
      <p className="text-xs text-gray-400">Sikkerhet (confidence): {confidencePct}%</p>
    </div>
  );
}
