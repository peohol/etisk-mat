/**
 * Kildebelagt andel avrent vekt for varer i lake (ADR 0191). Brukes BARE når varen ligger i væske, ingen
 * avrent vekt er oppgitt, og en avgjort regel fra repo-eier gir lov (`grants: ["drained_fraction"]`).
 * Andelen er standardens MINSTE avrente vekt, så prisen per kilo blir et øvre anslag, aldri for lav.
 * Tallene står her (versjonert i git), aldri i regelen eller hos en agent (prinsipp 9).
 */

export interface DrainedFractionStyle {
  /** Varenavn som treffer dette mønsteret får andelen; uten mønster er det standardvalget. */
  pattern?: RegExp;
  /** Andel avrent vekt av pakningens vekt, i (0, 1]. */
  fraction: number;
  label: string;
}

export interface DrainedFractionTable {
  id: string;
  /** Hvilke varer tabellen gjelder (leses fra varenavnet). */
  product: RegExp;
  /** Første treff vinner; den siste uten mønster er standard. */
  styles: readonly DrainedFractionStyle[];
  source: string;
}

/** Hele ord, også med æøå (samme regel som lake-gjenkjenningen i price.ts). */
function words(...list: string[]): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${list.join("|")})(?![\\p{L}])`, "iu");
}

export const DRAINED_FRACTION_TABLES: readonly DrainedFractionTable[] = [
  {
    id: "codex-cxs-66-table-olives",
    product: words("oliven", "olives?"),
    styles: [
      {
        pattern: words(
          "u/?\\s*sten",
          "u/?\\s*stein",
          "uten\\s+sten",
          "uten\\s+stein",
          "steinfri",
          "stenfri",
          "fylt",
          "fylte",
          "skivet",
          "skiver",
          "pitted",
          "stuffed",
          "sliced",
        ),
        fraction: 0.4,
        label: "oliven uten stein, fylte eller i skiver",
      },
      { fraction: 0.5, label: "hele oliven" },
    ],
    source:
      "Codex Alimentarius, standard for bordoliven (CXS 66-1981, rev. 2013), tabell 5: minste avrente vekt",
  },
];

export interface DrainedFraction {
  fraction: number;
  tableId: string;
  label: string;
  source: string;
}

/** Kildebelagt andel avrent vekt for varen, eller undefined når ingen tabell gjelder den. */
export function drainedFractionFor(
  productName: string | null | undefined,
): DrainedFraction | undefined {
  if (!productName) return undefined;
  for (const table of DRAINED_FRACTION_TABLES) {
    if (!table.product.test(productName)) continue;
    const style = table.styles.find(
      (candidate) => !candidate.pattern || candidate.pattern.test(productName),
    );
    if (!style) continue;
    return {
      fraction: style.fraction,
      tableId: table.id,
      label: style.label,
      source: table.source,
    };
  }
  return undefined;
}
