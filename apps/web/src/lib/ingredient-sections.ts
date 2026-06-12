/* Gruppering av ingredienslinjer i seksjoner (ADR 0054) for visning. Ren funksjon uten
   React, slik at grupperingslogikken kan enhetstestes. */

/** Én visningsgruppe: seksjonsnavn (utelatt for linjer uten seksjon) + linjene med original posisjon. */
export interface IngredientSectionGroup<T> {
  name?: string;
  /** Linjene i gruppen. `index` er linjens posisjon i den flate lista (stabil nøkkel for UI-state). */
  items: { line: T; index: number }[];
}

/**
 * Grupperer linjer etter `section` i første-forekomst-rekkefølge. Linjer uten seksjon samles i
 * én navnløs gruppe (plassert der den første av dem står). Originalposisjonen følger med hver
 * linje, siden UI-state (avkryssing, enhetsbytte) er nøklet på den flate listas indeks.
 */
export function groupIngredientsBySection<T extends { section?: string }>(
  lines: readonly T[],
): IngredientSectionGroup<T>[] {
  const groups: IngredientSectionGroup<T>[] = [];
  const groupByName = new Map<string | undefined, IngredientSectionGroup<T>>();
  lines.forEach((line, index) => {
    let group = groupByName.get(line.section);
    if (!group) {
      group = { ...(line.section !== undefined ? { name: line.section } : {}), items: [] };
      groupByName.set(line.section, group);
      groups.push(group);
    }
    group.items.push({ line, index });
  });
  return groups;
}
