import { parentSsbGroup } from "./ingredientGroups";
import type { SsbPriceIndexRow, SsbPriceIndexSnapshot } from "./rawSchema";
import { ssbPriceIndexSnapshot } from "./snapshot";

/** Hvor mye prisene i en varegruppe har endret seg fra én måned til en annen. */
export interface PriceIndexChange {
  /** Det gamle prisen ganges med: indeksen i `toMonth` ÷ indeksen i `fromMonth`. */
  factor: number;
  /** Gruppen tallene faktisk er fra (kan være en gruppe over den koblede). */
  groupCode: string;
  /** SSBs etikett uten merket for varetype, f.eks. «Tomater». */
  groupLabel: string;
  fromMonth: string;
  toMonth: string;
}

/** Måneden (UTC) slik SSB skriver den, f.eks. «2026M08». */
export function ssbMonthOf(date: Date): string {
  return `${date.getUTCFullYear()}M${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

const rowsByCode = new WeakMap<SsbPriceIndexSnapshot, ReadonlyMap<string, SsbPriceIndexRow>>();

function rowFor(snapshot: SsbPriceIndexSnapshot, code: string): SsbPriceIndexRow | undefined {
  let rows = rowsByCode.get(snapshot);
  if (!rows) {
    rows = new Map(snapshot.rows.map((row) => [row.groupCode, row]));
    rowsByCode.set(snapshot, rows);
  }
  return rows.get(code);
}

/**
 * Prisendringen i varegruppen fra måneden prisen gjaldt til den siste hele måneden før `now` som indeksen
 * dekker. Mangler SSB tall for gruppen i en av månedene, brukes den nærmeste gruppen over som har begge.
 * Null når indeksen ikke dekker månedene, eller ikke har noen nyere måned enn prisen.
 */
export function priceIndexChange(
  groupCode: string,
  priceDate: string,
  now: Date,
  snapshot: SsbPriceIndexSnapshot = ssbPriceIndexSnapshot,
): PriceIndexChange | null {
  const { months } = snapshot;
  const from = months.indexOf(ssbMonthOf(new Date(priceDate)));
  const currentMonth = ssbMonthOf(now);
  // Månedene er sortert, så antallet før inneværende måned gir den siste av dem.
  const to = months.filter((month) => month < currentMonth).length - 1;
  if (from === -1 || to <= from) return null;
  for (let code: string | null = groupCode; code !== null; code = parentSsbGroup(code)) {
    const row = rowFor(snapshot, code);
    const before = row?.index[from];
    const after = row?.index[to];
    if (!row || before == null || after == null) continue;
    return {
      factor: after / before,
      groupCode: code,
      groupLabel: row.groupLabel.replace(/\s*\([^)]*\)$/, ""),
      fromMonth: months[from]!,
      toMonth: months[to]!,
    };
  }
  return null;
}
