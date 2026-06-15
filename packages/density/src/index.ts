// @etisk-mat/density – kildebelagt tetthetslag fra FAO/INFOODS Density Database (ADR 0082/0083).
// Eksporterer FAO-snapshotet (oppslag) og en builder som lager kildebelagt tetthet (verdi + bevis +
// attributt-provenance) for en ingrediens. Ingen nettverk/runtime-avhengighet.
export {
  FaoDensityRow,
  faoDensityRows,
  FAO_DENSITY_VERSION,
  findFaoDensityRows,
  findFaoDensityRow,
  resolveRowDensity,
  faoDensitySource,
  resolveSourcedDensity,
} from "./density";
export type {
  DensityBasis,
  ResolvedDensityValue,
  DensitySelection,
  SourcedDensity,
} from "./density";
