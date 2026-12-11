/**
 * Konfliktfrie ID-er for beslutningsloggen (ADR-er i `docs/adr/`).
 *
 * Før: fortløpende nummer (`0193-…`). Parallelle tråder tok samme «neste nummer» og fikk dubletter.
 * Nå: `ÅÅÅÅMMDD-xxxx` – dato (Oslo-tid) + fire tilfeldige tegn. Ingen trenger å vite hva andre
 * tråder holder på med, og dato-prefikset gjør at filene fortsatt sorteres kronologisk.
 * Eksisterende fortløpende nummer beholdes uendret, så alle gamle henvisninger virker.
 */
import { randomInt } from "node:crypto";

/** Høyeste fortløpende nummer. Nye ADR-er får aldri fortløpende nummer etter dette. */
export const LAST_LEGACY_NUMBER = 193;

/**
 * Fortløpende nummer som ble brukt to ganger før ordningen ble endret. Låst historikk: listen skal
 * aldri utvides – nye dubletter avvises.
 */
export const KNOWN_LEGACY_DUPLICATES: ReadonlySet<string> = new Set([
  "0082",
  "0086",
  "0089",
  "0101",
  "0102",
  "0136",
  "0139",
  "0141",
  "0149",
  "0150",
  "0166",
]);

/** Crockford-aktig base32 uten lett forvekslede tegn (i, l, o, u). 32^4 ≈ 1 million per dag. */
export const ID_ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";
const SUFFIX_LENGTH = 4;

const SUFFIX = `[${ID_ALPHABET}]{${SUFFIX_LENGTH}}`;
const NEW_ID = `\\d{8}-${SUFFIX}`;
const SLUG = "[a-z0-9]+(?:-[a-z0-9]+)*";

const LEGACY_FILE_RE = new RegExp(`^(\\d{4})-${SLUG}\\.md$`);
const NEW_FILE_RE = new RegExp(`^(${NEW_ID})-${SLUG}\\.md$`);
const NEW_ID_RE = new RegExp(`^${NEW_ID}$`);
/** Henvisning i tekst: «ADR 20261211-k7q2» eller «ADR-20261211-k7q2». */
const NEW_REFERENCE_RE = new RegExp(`\\bADR[ -](\\d{8}-[0-9a-z]{${SUFFIX_LENGTH}})\\b`, "g");

export type AdrFile =
  { kind: "legacy"; id: string; fileName: string } | { kind: "new"; id: string; fileName: string };

export function isNewAdrId(id: string): boolean {
  return NEW_ID_RE.test(id) && isValidDate(id.slice(0, 8));
}

function isValidDate(yyyymmdd: string): boolean {
  const year = Number(yyyymmdd.slice(0, 4));
  const month = Number(yyyymmdd.slice(4, 6));
  const day = Number(yyyymmdd.slice(6, 8));
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/** Dato i Oslo-tid som `ÅÅÅÅMMDD` (ADR-datoer er norske). */
export function osloDateStamp(now: Date): string {
  // sv-SE gir ISO-rekkefølgen ÅÅÅÅ-MM-DD.
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Oslo" })
    .format(now)
    .replaceAll("-", "");
}

export function newAdrId(now: Date, random: (max: number) => number = randomInt): string {
  let suffix = "";
  for (let i = 0; i < SUFFIX_LENGTH; i += 1) suffix += ID_ALPHABET[random(ID_ALPHABET.length)];
  return `${osloDateStamp(now)}-${suffix}`;
}

/** Filnavnvennlig slug av en norsk tittel (æ→ae, ø→o, å→a). */
export function slugify(title: string, maxLength = 60): string {
  const slug = title
    .toLowerCase()
    .replaceAll("æ", "ae")
    .replaceAll("ø", "o")
    .replaceAll("å", "a")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const trimmed = slug.slice(0, maxLength).replace(/-+$/g, "");
  return trimmed || "beslutning";
}

export function adrFileName(id: string, title: string): string {
  return `${id}-${slugify(title)}.md`;
}

/** Tolker et filnavn i `docs/adr/`. `null` betyr at navnet ikke følger noen av ordningene. */
export function parseAdrFileName(fileName: string): AdrFile | null {
  const fresh = NEW_FILE_RE.exec(fileName);
  if (fresh?.[1] && isNewAdrId(fresh[1])) return { kind: "new", id: fresh[1], fileName };
  const legacy = LEGACY_FILE_RE.exec(fileName);
  if (legacy?.[1]) return { kind: "legacy", id: legacy[1], fileName };
  return null;
}

/** Filer i ADR-mappen som ikke er beslutninger. */
const NON_ADR_FILES = new Set(["README.md"]);

/**
 * Sjekker hele ADR-mappen. Returnerer en liste med problemer på norsk (tom liste = alt i orden).
 */
export function checkAdrFiles(fileNames: readonly string[]): string[] {
  const problems: string[] = [];
  const byId = new Map<string, string[]>();

  for (const fileName of fileNames) {
    if (NON_ADR_FILES.has(fileName) || !fileName.endsWith(".md")) continue;
    const parsed = parseAdrFileName(fileName);
    if (!parsed) {
      problems.push(
        `${fileName}: ugyldig navn. Lag nye ADR-er med \`pnpm adr:ny "Tittel"\` (gir ÅÅÅÅMMDD-xxxx-tittel.md).`,
      );
      continue;
    }
    if (parsed.kind === "legacy" && Number(parsed.id) > LAST_LEGACY_NUMBER) {
      problems.push(
        `${fileName}: fortløpende nummer brukes ikke lenger etter ${LAST_LEGACY_NUMBER}. ` +
          `Lag ADR-en med \`pnpm adr:ny "Tittel"\` i stedet.`,
      );
    }
    byId.set(parsed.id, [...(byId.get(parsed.id) ?? []), fileName]);
  }

  for (const [id, files] of byId) {
    if (files.length < 2) continue;
    if (KNOWN_LEGACY_DUPLICATES.has(id) && files.length === 2) continue;
    problems.push(`ADR ${id} brukes av flere filer: ${files.join(", ")}.`);
  }
  return problems;
}

/** Alle henvisninger til ADR-er med ny ID i en tekst. */
export function findNewAdrReferences(text: string): string[] {
  return [...text.matchAll(NEW_REFERENCE_RE)].map((match) => match[1] ?? "");
}

/** Henvisninger til nye ADR-ID-er som ikke finnes som fil. */
export function findDanglingReferences(text: string, existingIds: ReadonlySet<string>): string[] {
  return [...new Set(findNewAdrReferences(text))].filter((id) => !existingIds.has(id));
}

export function adrTemplate(id: string, title: string, dateIso: string): string {
  return `# ADR ${id}: ${title}

- Status: Foreslått
- Dato: ${dateIso}
- Bygger på:

## Kontekst

## Beslutning

## Konsekvenser
`;
}
