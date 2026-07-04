/*
 * Ren, gjenbrukbar geometri for dra-og-slipp-omrokering (generalisert fra steg-draget).
 *
 * Modellen er «baner» (lanes) med ordnede elementer: én bane for en enkel liste (ingredienser),
 * flere baner for grupperte lister (oppskriftsstegene, én bane per fase). Logikken er ren og
 * testbar; selve interaksjonen (peker, klon, animasjon) bor i `useDragReorder`.
 *
 * Terskelen for å bytte plass er KANT-basert (ikke pekeren), 1/3 av nabofeltets høyde:
 *  - Dras et felt NEDOVER, bytter det plass med feltet under når feltets NEDRE kant passerer
 *    ØVRE 1/3 av feltet under (dragBottom ≥ under.top + under.height/3).
 *  - Dras et felt OPPOVER, bytter det plass med feltet over når feltets ØVRE kant passerer
 *    NEDRE 1/3 av feltet over (dragTop ≤ over.bottom − over.height/3).
 *
 * Layouten (`frame`) fanges i side-rom (inkl. scroll) én gang ved drag-start, så beslutningene ikke
 * får tilbakekobling fra at DOM flyter når feltene faktisk bytter plass – det holder omrokeringen
 * rolig (ingen flimring frem og tilbake).
 */

/** Ett felt i den frosne layouten. Koordinater er i side-rom (inkl. scroll). */
export interface ReorderItemRect {
  id: string;
  lane: string;
  top: number;
  bottom: number;
  height: number;
}

/** Hvor feltet som dras skal settes inn: hvilken bane og hvilken indeks (banen uten feltet selv). */
export interface ReorderTarget {
  lane: string;
  index: number;
}

/**
 * Finn hvor feltet som dras skal lande ut fra dets egne kanter (side-rom).
 *
 * Retningen avgjøres av om feltets senter har passert sin egen opprinnelige plass; innen den
 * retningen brukes den kant-baserte 1/3-terskelen. Fordi tersklene for opp og ned ikke overlapper,
 * veksler ikke resultatet frem og tilbake når feltet står i grenselandet.
 */
export function computeReorderTarget(
  frame: ReorderItemRect[],
  dragId: string,
  dragTop: number,
  dragBottom: number,
  threshold = 1 / 3,
): ReorderTarget {
  const from = frame.findIndex((entry) => entry.id === dragId);
  if (from === -1) {
    return { lane: frame[0]?.lane ?? "", index: 0 };
  }

  const dragCenter = (dragTop + dragBottom) / 2;
  const slot = frame[from]!;
  const slotCenter = (slot.top + slot.bottom) / 2;

  let to = from;
  if (dragCenter >= slotCenter) {
    // Nedover: nedre kant passerer øvre 1/3 av feltet under.
    let down = from;
    while (
      down + 1 < frame.length &&
      dragBottom >= frame[down + 1]!.top + frame[down + 1]!.height * threshold
    ) {
      down++;
    }
    to = down;
  } else {
    // Oppover: øvre kant passerer nedre 1/3 av feltet over.
    let up = from;
    while (up - 1 >= 0 && dragTop <= frame[up - 1]!.bottom - frame[up - 1]!.height * threshold) {
      up--;
    }
    to = up;
  }

  const landed = frame[to]!;
  const lane = landed.lane;
  // Antall felter i samme bane strengt før `to`, uten feltet som dras (det fjernes før innsetting).
  let before = 0;
  for (let i = 0; i < to; i++) {
    if (frame[i]!.lane === lane && frame[i]!.id !== dragId) before++;
  }
  const index = to > from ? before + 1 : before;
  return { lane, index };
}

/**
 * Bygg den nye bane→element-fordelingen fra et øyeblikksbilde (tatt ved drag-start) pluss ønsket mål.
 * Rent: muterer ikke `snapshot`. Feltet som dras fjernes fra sin gamle plass og settes inn i
 * `target.lane` ved `target.index`.
 */
export function buildReorderArrangement<T>(
  snapshot: Record<string, T[]>,
  lanes: readonly string[],
  getId: (item: T) => string,
  dragId: string,
  target: ReorderTarget,
): Record<string, T[]> {
  let dragged: T | undefined;
  const result: Record<string, T[]> = {};
  for (const lane of lanes) {
    const list: T[] = [];
    for (const item of snapshot[lane] ?? []) {
      if (getId(item) === dragId) dragged = item;
      else list.push(item);
    }
    result[lane] = list;
  }
  if (dragged === undefined) return snapshot;
  const list = result[target.lane] ?? (result[target.lane] = []);
  const index = Math.max(0, Math.min(target.index, list.length));
  list.splice(index, 0, dragged);
  return result;
}

/** Er to fordelinger like (samme bane-rekkefølge av id-er)? Brukes til å avgjøre «endret». */
export function arrangementsEqual<T>(
  a: Record<string, T[]>,
  b: Record<string, T[]>,
  lanes: readonly string[],
  getId: (item: T) => string,
): boolean {
  for (const lane of lanes) {
    const listA = a[lane] ?? [];
    const listB = b[lane] ?? [];
    if (listA.length !== listB.length) return false;
    for (let i = 0; i < listA.length; i++) {
      if (getId(listA[i]!) !== getId(listB[i]!)) return false;
    }
  }
  return true;
}
