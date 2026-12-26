/** Hvilke bildeforslag som er valgt. Et motiv kan bare få ett bilde, så høyst ett forslag per motiv er valgt. */

interface Selectable {
  id: string;
  subjectKey: string;
  current: unknown;
}

/** Nyeste forslag til hvert motiv. Et forslag som erstatter et bilde i bruk, må velges bevisst. */
export function defaultSelection(cards: readonly Selectable[]): ReadonlySet<string> {
  const newest = new Map<string, string>();
  for (const card of cards) {
    if (card.current === null && !newest.has(card.subjectKey)) newest.set(card.subjectKey, card.id);
  }
  return new Set(newest.values());
}

export function toggleSelection(
  selected: ReadonlySet<string>,
  card: Selectable,
  cards: readonly Selectable[],
): ReadonlySet<string> {
  const next = new Set(selected);
  if (next.delete(card.id)) return next;
  for (const other of cards) if (other.subjectKey === card.subjectKey) next.delete(other.id);
  return next.add(card.id);
}
