// Utkast for skjemaer (beskytter pågående arbeid, AGENTS.md / .claude/rules/brukerflate.md).
// Ren logikk uten nettleser-API, så den kan testes: hvilke felt som huskes, og når utkastet skal
// fylles inn igjen eller slettes.

/** Lagret utkast: feltnavn → tekst. Bare felt med innhold tas med. */
export type FormDraft = Record<string, string>;

/** Bygger et utkast av skjemaets tekstfelt. Tomme felt utelates; `null` når alt er tomt. */
export function collectDraft(fields: Iterable<readonly [string, string]>): FormDraft | null {
  const draft: FormDraft = {};
  for (const [name, value] of fields) {
    if (name && value.trim().length > 0) draft[name] = value;
  }
  return Object.keys(draft).length > 0 ? draft : null;
}

/** Leser et lagret utkast. Ugyldig eller tomt innhold gir `null` (et ødelagt utkast skal aldri velte siden). */
export function parseDraft(raw: string | null): FormDraft | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
    const entries = Object.entries(value).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    );
    return collectDraft(entries);
  } catch {
    return null;
  }
}

/**
 * Hvilke felt som skal fylles inn igjen: bare felt som finnes i utkastet og er tomme nå, så vi aldri
 * overskriver noe brukeren allerede har skrevet.
 */
export function fieldsToRestore(
  draft: FormDraft,
  current: ReadonlyMap<string, string>,
): [string, string][] {
  return Object.entries(draft).filter(([name]) => current.get(name)?.trim() === "");
}

/**
 * Utkastet slettes først når serveren har bekreftet at innsendingen er lagret OG skjemaet faktisk ble
 * sendt fra denne fanen. Da sletter ikke en gammel bekreftelse i adressen et nytt utkast.
 */
export function shouldDiscardDraft(saved: boolean, submittedFromThisTab: boolean): boolean {
  return saved && submittedFromThisTab;
}
