// Delte presentasjonskomponenter for Etisk mat-designsystemet.
export { ExampleDataBadge } from "./ExampleDataBadge";
export { Container } from "./Container";
export { Card } from "./Card";
export { ScoreBar } from "./ScoreBar";

// Designsystem (tro port av Claude Design).
export { Icon, BrandMark } from "./Icon";
export type { IconName } from "./Icon";
// Parametrisk logo-geometri (delt av BrandMark og lasteindikatoren).
export { buildUModule, uModuleMirror, BRAND_MARK_DEFAULTS } from "./brand-geometry";
export type { BrandMarkParams, UModuleGeometry, Rect, Circle } from "./brand-geometry";
export {
  CARD_DIMENSIONS,
  DETAIL_DIMENSIONS,
  DIMENSION_EXPLAINERS,
  BAND_COLORS,
  bandColor,
  readableInk,
  scaleColor,
  scoreColor,
  barFillStyle,
  SCALE_GRADIENT_CSS,
  confInfo,
  describeScoreFactor,
  dimLabel,
  scoreState,
  scoreFor,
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
  DataBanner,
  StatGrid,
  NutritionPanel,
  SourceRow,
  SourceTag,
  SourceStatusBadge,
  SOURCE_DIMENSION_LABELS_NB,
  EmptyInline,
  EmptyState,
  BandLegend,
} from "./design";
export type { NutritionRow, SourceLike } from "./design";
export { Sheet } from "./Sheet";
export { ExplanationPanel } from "./ExplanationPanel";
export type { ExplanationSubject } from "./ExplanationPanel";
export { RatingStars, RatingHistogram, RatingStarIcon } from "./Rating";
