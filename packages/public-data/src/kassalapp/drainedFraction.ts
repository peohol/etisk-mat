/**
 * Kildebelagt andel avrent vekt for varer i lake (ADR 0191). Brukes BARE når varen ligger i væske, ingen
 * avrent vekt er oppgitt, og en avgjort regel fra repo-eier gir lov (`grants: ["drained_fraction"]`).
 * Andelen er standardens MINSTE avrente vekt, så prisen per kilo blir et øvre anslag, aldri for lav.
 * Repo-eier valgte USDA-standarden som kilde (beslutningskort 2026-12-10).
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
  /** Kilderegisterets id for kilden (packages/sources). */
  sourceId: string;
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

/**
 * USDA, «United States Standards for Grades of Canned Ripe Olives» (3. utg., gjeldende fra 13.09.1983),
 * § 52.3755: minste avrente vekt i boks 300 × 407 (størrelse small–large), tabell II, delt på boksens
 * vannkapasitet, tabell III. Tallene er transkribert ordrett; andelen regnes ut her.
 */
const USDA_OLIVES_CAN_300X407_WATER_CAPACITY_G = 430.9;
const USDA_OLIVES_MIN_DRAINED_PITTED_G = 170.1;
const USDA_OLIVES_MIN_DRAINED_WHOLE_G = 219.7;

export const DRAINED_FRACTION_TABLES: readonly DrainedFractionTable[] = [
  {
    id: "usda-canned-ripe-olives",
    sourceId: "src-usda-canned-ripe-olives",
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
        fraction: USDA_OLIVES_MIN_DRAINED_PITTED_G / USDA_OLIVES_CAN_300X407_WATER_CAPACITY_G,
        label: "oliven uten stein, fylte eller i skiver",
      },
      {
        fraction: USDA_OLIVES_MIN_DRAINED_WHOLE_G / USDA_OLIVES_CAN_300X407_WATER_CAPACITY_G,
        label: "hele oliven",
      },
    ],
    source:
      "USDA-standarden for hermetiske oliven (§ 52.3755, minste avrente vekt mot boksens kapasitet)",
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
