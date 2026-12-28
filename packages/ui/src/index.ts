// Delte presentasjonskomponenter for Etisk mat-designsystemet.
export { Card } from "./Card";

// Designsystem (tro port av Claude Design).
export { Icon, BrandMark } from "./Icon";
export { Wordmark } from "./Wordmark";
export type { IconName } from "./Icon";
// Parametrisk logo-geometri (delt av BrandMark og lasteindikatoren).
export { buildUModule, uModuleMirror, BRAND_MARK_DEFAULTS } from "./brand-geometry";
export type { BrandMarkParams, UModuleGeometry, Rect, Circle } from "./brand-geometry";
export {
  DETAIL_DIMENSIONS,
  DIMENSION_EXPLAINERS,
  BAND_COLORS,
  bandColor,
  scaleColor,
  scoreColor,
  barFillStyle,
  SCALE_GRADIENT_CSS,
  confInfo,
  describeScoreFactor,
  dimLabel,
  displayedScoreValue,
  scoreState,
} from "./score-logic";
export type {
  ScoreState,
  ScoreBand,
  ScoreKind,
  BandColor,
  BarFillStyle,
  ConfInfo,
  DimensionExplainer,
} from "./score-logic";
export {
  Chip,
  ConfidenceMeter,
  ScoreRow,
  CompactScores,
  CaveatBox,
  NutritionPanel,
  SourceTag,
  EmptyInline,
  EmptyState,
  BandLegend,
} from "./design";
export type { NutritionRow, SourceLike } from "./design";
export { Sheet } from "./Sheet";
export { Tooltip } from "./Tooltip";
export { ExplanationPanel } from "./ExplanationPanel";
export type { ExplanationSubject } from "./ExplanationPanel";
export { RatingStars, RatingHistogram, RatingStarIcon, displayedRatingAverage } from "./Rating";
