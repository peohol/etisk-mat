import type { RecipeMassLines } from "./mass";

/**
 * Felles dekningsgate for summer som vektes etter masse (energi, pris; ADR 20261214-0rc7).
 *
 * Et oppskriftstall som bare dekker en del av retten, ser ut som et tall for hele retten. Vi viser det
 * derfor bare når dekningen er tilstrekkelig: både massen og andelen av massen som har data, må nå
 * `minCoverage` (repo-eier-beslutning i Fase 8: 0,9). Under terskelen er tallet «mangler», ikke en delsum.
 *
 * - **Masse etter vekt:** uløste linjer telles ved sin øvre masse-grense (volum × maks tetthet), så en
 *   bittesmå krydderlinje uten tetthet ikke straffes som en hel manglende rett. Kan én uløst linje ikke
 *   begrenses (telt vare uten kjent vekt), brukes linjebasert dekning i stedet. «Etter smak»-linjer
 *   (bevisst mengdeløse, ADR 0054) og telte hele krydder som tas ut før servering (laurbærblad, regel
 *   4ea97974) er neglisjerbare og holdes helt utenfor.
 * - **Data etter masse:** `coveredMassGrams / totalResolvedMassGrams`.
 */

/** Standardterskel for tilstrekkelig dekning (Fase 8, repo-eier-beslutning). */
export const MIN_MASS_DATA_COVERAGE = 0.9;

export type MassCoverageBasis = Pick<
  RecipeMassLines,
  "unresolvedMassLines" | "totalLines" | "resolvedLines" | "totalResolvedMassGrams"
>;

/** Gyldig terskel i (0, 1], ellers standarden. */
export function normalizeMinCoverage(minCoverage: number | undefined): number {
  const raw = minCoverage ?? MIN_MASS_DATA_COVERAGE;
  return Number.isFinite(raw) && raw > 0 && raw <= 1 ? raw : MIN_MASS_DATA_COVERAGE;
}

/** Andelen av den løste massen som har data, i [0, 1]. 0 når ingen masse er løst. */
export function dataMassCoverage(basis: MassCoverageBasis, coveredMassGrams: number): number {
  const resolved = basis.totalResolvedMassGrams;
  if (!Number.isFinite(resolved) || resolved <= 0) return 0;
  if (!Number.isFinite(coveredMassGrams) || coveredMassGrams <= 0) return 0;
  return Math.min(1, coveredMassGrams / resolved);
}

/** Holdes linjen utenfor dekningen? «Etter smak», hele krydder som tas ut før servering og urter i blader. */
export function isNegligibleMassLine(
  line: MassCoverageBasis["unresolvedMassLines"][number],
): boolean {
  return line.reason === "unspecified_quantity" || line.uncounted !== undefined;
}

/**
 * Grunnlaget uten linjene som mangler masse, men der området er avgjort «ikke aktuelt» (ADR 0178): de
 * bidrar 0 uansett vekt, og trekker derfor ikke ned dekningen.
 */
export function withoutNotApplicableLines<T extends MassCoverageBasis>(
  basis: T,
  notApplicableIngredientIds: ReadonlySet<string>,
): Pick<T, keyof MassCoverageBasis> {
  const unresolvedMassLines = basis.unresolvedMassLines.filter(
    (line) => !notApplicableIngredientIds.has(line.ingredientId),
  );
  return {
    unresolvedMassLines,
    totalLines: basis.totalLines - (basis.unresolvedMassLines.length - unresolvedMassLines.length),
    resolvedLines: basis.resolvedLines,
    totalResolvedMassGrams: basis.totalResolvedMassGrams,
  };
}

/** Er rettens masse tilstrekkelig løst (etter vekt der det går, ellers linjebasert)? */
export function meetsMassResolutionCoverage(
  basis: MassCoverageBasis,
  minCoverage: number = MIN_MASS_DATA_COVERAGE,
): boolean {
  const min = normalizeMinCoverage(minCoverage);
  const unspecifiedCount = basis.unresolvedMassLines.filter(isNegligibleMassLine).length;
  const unresolved = basis.unresolvedMassLines.filter((l) => !isNegligibleMassLine(l));
  if (unresolved.length === 0) return true;
  if (unresolved.every((l) => l.upperBoundGrams !== undefined)) {
    const upperBound = unresolved.reduce((sum, l) => sum + (l.upperBoundGrams ?? 0), 0);
    const denom = basis.totalResolvedMassGrams + upperBound;
    return (denom > 0 ? basis.totalResolvedMassGrams / denom : 0) >= min;
  }
  const effectiveTotalLines = basis.totalLines - unspecifiedCount;
  const lineCoverage = effectiveTotalLines > 0 ? basis.resolvedLines / effectiveTotalLines : 0;
  return lineCoverage >= min;
}

/** Begge krav: tilstrekkelig løst masse OG tilstrekkelig andel av massen med data. */
export function meetsMassDataCoverage(
  basis: MassCoverageBasis,
  coveredMassGrams: number,
  minCoverage: number = MIN_MASS_DATA_COVERAGE,
): boolean {
  const min = normalizeMinCoverage(minCoverage);
  return (
    meetsMassResolutionCoverage(basis, min) && dataMassCoverage(basis, coveredMassGrams) >= min
  );
}
