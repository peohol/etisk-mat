/**
 * Pakker som åpnes og brukes i rekkefølge: hva som må kjøpes, og hva som blir igjen. Felles for menymotoren, handlelista og
 * det som vises som rest. Mengden kan være i gram, ml eller deler av en pakke, bare den er lik for hele varen.
 */
export interface PackagedStock {
  perPackage: number;
  /** Det som er åpnet hjemme fra før, og dagen det ble åpnet. Uten dag regnes det fra første bruk. */
  atHome?: number;
  atHomeSince?: number;
  /** Dager fra pakken åpnes til resten ikke kan brukes lenger. Utelatt når det ikke setter noen grense i perioden. */
  keepsDays?: number;
  /**
   * Så stor del av mengden kan mangle før det åpnes en pakke til. Gjelder samlet for rettene som deler pakkene, slik
   * handlelista runder av summen.
   */
  shortfall?: number;
}

export interface PackagedAmount {
  /** Dager fra periodens start. */
  day: number;
  amount: number;
}

export interface PackagesUsed {
  need: number;
  buy: number;
  /** Det som er igjen når perioden er over, også det som ikke holdt seg. */
  left: number;
  /** Resten i den siste åpne pakken. Null når det ikke er noe igjen i den. */
  open: OpenPackage | null;
  /** Rester som gikk ut før neste bruk. */
  expired: OpenPackage[];
}

/** Det som er igjen i en pakke som ble åpnet dagen `since`, og som kan brukes til og med `until`. */
export interface OpenPackage {
  amount: number;
  since: number;
  until: number;
}

/** Støy i flyttall skal verken gi en pakke til eller en rest. */
const NOISE = 1e-9;

export function usePackages(
  uses: readonly PackagedAmount[],
  { perPackage, atHome = 0, atHomeSince, keepsDays = Infinity, shortfall = 0 }: PackagedStock,
): PackagesUsed {
  const inOrder = [...uses].sort((a, b) => a.day - b.day);
  const used: PackagesUsed = { need: 0, buy: 0, left: 0, open: null, expired: [] };
  let open = atHome;
  /** Det som er brukt av pakkene som fortsatt holder, og det som manglet av dem. */
  let shared = 0;
  let missing = 0;
  let since = atHomeSince ?? inOrder[0]?.day ?? 0;
  const rest = (): OpenPackage | null =>
    open > NOISE * perPackage ? { amount: open, since, until: since + keepsDays } : null;
  for (const { day, amount } of inOrder) {
    if (day - since > keepsDays) {
      const gone = rest();
      if (gone) used.expired.push(gone);
      used.left += open;
      open = shared = missing = 0;
    }
    shared += amount;
    missing += amount;
    const bought =
      Math.ceil((missing - open - shared * shortfall) / perPackage - NOISE) * perPackage;
    if (bought > 0) {
      used.buy += bought;
      open += bought;
      since = day;
    }
    [open, missing] = [Math.max(0, open - missing), Math.max(0, missing - open)];
    used.need += amount;
  }
  used.left += open;
  used.open = rest();
  return used;
}
