// Utkast for skjemaer (beskytter pågående arbeid, AGENTS.md / .claude/rules/brukerflate.md).
// Ren logikk uten nettleser-API, så den kan testes: hvilke felt som huskes, når utkastet fylles inn
// igjen, og når det kan slettes.

/** Feltnavn → tekst. Bare felt med innhold tas med. */
export type FormDraft = Record<string, string>;

/** Lagret utkast. `sentAs` er id-en til innsendingen som sendte akkurat denne teksten. */
export interface StoredDraft {
  fields: FormDraft;
  sentAs?: string;
}

/** Id-en som følger en innsending til serveren og tilbake i bekreftelsen. */
const SUBMISSION_ID = /^[A-Za-z0-9-]{8,64}$/;

/** Gyldig innsendings-id, ellers `undefined` (verdier fra adressen eller skjemaet er ikke til å stole på). */
export function parseSubmissionId(value: unknown): string | undefined {
  return typeof value === "string" && SUBMISSION_ID.test(value) ? value : undefined;
}

/** Bygger et utkast av skjemaets tekstfelt. Tomme felt utelates; `null` når alt er tomt. */
export function collectDraft(fields: Iterable<readonly [string, string]>): FormDraft | null {
  const draft: FormDraft = {};
  for (const [name, value] of fields) {
    if (name && value.trim().length > 0) draft[name] = value;
  }
  return Object.keys(draft).length > 0 ? draft : null;
}

/** Leser et lagret utkast. Ugyldig eller tomt innhold gir `null` (et ødelagt utkast skal aldri velte siden). */
export function parseStoredDraft(raw: string | null): StoredDraft | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return null;
    const { fields, sentAs } = value as { fields?: unknown; sentAs?: unknown };
    if (typeof fields !== "object" || fields === null || Array.isArray(fields)) return null;
    const draft = collectDraft(
      Object.entries(fields).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    );
    if (!draft) return null;
    const id = parseSubmissionId(sentAs);
    return id ? { fields: draft, sentAs: id } : { fields: draft };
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
 * Utkastet slettes bare når serveren har bekreftet nettopp den innsendingen som sendte denne teksten.
 * En gammel bekreftelse i adressen, eller tekst skrevet etter innsendingen, sletter aldri noe.
 */
export function shouldDiscardDraft(
  draft: StoredDraft | null,
  confirmedSubmission: string | undefined,
): boolean {
  return (
    draft !== null && confirmedSubmission !== undefined && draft.sentAs === confirmedSubmission
  );
}
