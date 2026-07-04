/*
 * Ren geometri for dra-og-slipp-omrokering av oppskriftssteg (RecipeAdminEditor).
 *
 * Selve interaksjonen (peker som løfter feltet ut, placeholder, boks-skygge) bor i komponenten;
 * her ligger den rene, testbare logikken: gitt en «frossen» layout av stegene (fanget da draget
 * startet) og pekerens y-posisjon, hvor skal steget som dras lande?
 *
 * Terskelen for å bytte plass er 1/3 av høyden til nabofeltet – slik at man ikke må dra så langt
 * før to felter smetter forbi hverandre. Layouten fanges én gang ved drag-start (stabile
 * koordinater i side-rom), så beslutningen ikke får tilbakekobling fra at DOM flyter når stegene
 * faktisk bytter plass. Det holder omrokeringen rolig (ingen flimring frem og tilbake).
 */

/** Ett steg-felt i den frosne layouten. Koordinater er i side-rom (inkl. scroll). */
export interface StepFrameEntry {
  id: string;
  phase: string;
  top: number;
  bottom: number;
  height: number;
}

/** Hvor steget som dras skal settes inn: hvilken fase og hvilken indeks (fasen uten steget selv). */
export interface StepTarget {
  phase: string;
  index: number;
}

/**
 * Finn hvor det dratte steget skal lande ut fra pekerens y-posisjon.
 *
 * Retningsbestemt terskel: på vei ned bytter vi forbi nabofeltet når pekeren har passert `threshold`
 * (default 1/3) ned i det; på vei opp når pekeren har passert `threshold` opp fra bunnen av feltet
 * over. Fordi de to tersklene ikke overlapper (det er en dødsone imellom), veksler ikke resultatet
 * frem og tilbake selv om pekeren står stille i grenselandet.
 */
export function computeStepTarget(
  frame: StepFrameEntry[],
  dragId: string,
  pointerY: number,
  threshold = 1 / 3,
): StepTarget {
  const from = frame.findIndex((entry) => entry.id === dragId);
  if (from === -1) {
    return { phase: frame[0]?.phase ?? "", index: 0 };
  }

  // Én av retningene beveger seg (pekeren er enten over eller under stegets opprinnelige plass).
  let down = from;
  while (
    down + 1 < frame.length &&
    pointerY >= frame[down + 1]!.top + frame[down + 1]!.height * threshold
  ) {
    down++;
  }
  let up = from;
  while (up - 1 >= 0 && pointerY <= frame[up - 1]!.bottom - frame[up - 1]!.height * threshold) {
    up--;
  }
  const to = down !== from ? down : up;

  const landed = frame[to]!;
  const phase = landed.phase;
  // Antall steg i samme fase strengt før `to`, uten steget som dras (det fjernes før innsetting).
  let before = 0;
  for (let i = 0; i < to; i++) {
    if (frame[i]!.phase === phase && frame[i]!.id !== dragId) before++;
  }
  const index = to > from ? before + 1 : before;
  return { phase, index };
}

/**
 * Bygg den nye fase→steg-fordelingen fra et øyeblikksbilde tatt ved drag-start pluss ønsket mål.
 * Rent: muterer ikke `snapshot`. Steget som dras fjernes fra sin gamle plass og settes inn i
 * `target.phase` ved `target.index`.
 */
export function buildStepArrangement<T extends { id: string }>(
  snapshot: Record<string, T[]>,
  phases: readonly string[],
  dragId: string,
  target: StepTarget,
): Record<string, T[]> {
  let dragged: T | undefined;
  const result: Record<string, T[]> = {};
  for (const phase of phases) {
    const list: T[] = [];
    for (const item of snapshot[phase] ?? []) {
      if (item.id === dragId) dragged = item;
      else list.push(item);
    }
    result[phase] = list;
  }
  if (!dragged) return snapshot;
  const list = result[target.phase] ?? (result[target.phase] = []);
  const index = Math.max(0, Math.min(target.index, list.length));
  list.splice(index, 0, dragged);
  return result;
}

/** Er to fordelinger like (samme fase-rekkefølge av steg-id-er)? Brukes til å avgjøre «endret». */
export function arrangementsEqual<T extends { id: string }>(
  a: Record<string, T[]>,
  b: Record<string, T[]>,
  phases: readonly string[],
): boolean {
  for (const phase of phases) {
    const listA = a[phase] ?? [];
    const listB = b[phase] ?? [];
    if (listA.length !== listB.length) return false;
    for (let i = 0; i < listA.length; i++) {
      if (listA[i]!.id !== listB[i]!.id) return false;
    }
  }
  return true;
}
