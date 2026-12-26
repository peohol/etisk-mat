import { z } from "zod";

/**
 * Stabil identifikator (bred type for bakoverkompatibilitet). I produksjon er dette
 * en UUID (se `ProductionId`/`Uuid`); i eksempel-/fixturedata tillates lesbare id-er
 * (se `FIXTURE_ID_PATTERN`). Se docs/adr/0009-id-strategy.md.
 */
export const Id = z.string().min(1).describe("Stabil identifikator");

/** Streng UUID – ekte produksjons-ID for lagrede data. */
export const Uuid = z.string().uuid();

/** Produksjons-ID = UUID. Bruk denne der kun ekte UUID skal godtas. */
export const ProductionId = Uuid;

/**
 * Mønster for lesbare eksempel-/fixture-ID-er: små bokstaver/tall med bindestrek,
 * f.eks. "recipe-eggerore-gulrot", "ing-rapsolje", "src-rec-1". Kun ment for
 * test-/seed-data, ikke produksjon.
 */
export const FIXTURE_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Er verdien en gyldig UUID? */
export function isUuid(value: string): boolean {
  return Uuid.safeParse(value).success;
}

/** Er verdien en lesbar fixture-ID (og ikke en UUID)? */
export function isFixtureId(value: string): boolean {
  return !isUuid(value) && FIXTURE_ID_PATTERN.test(value);
}

/** URL-vennlig slug i små bokstaver, ord skilt med bindestrek. */
export const Slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Må være en slug i små bokstaver med bindestrek mellom ord");

/**
 * Folder norske/europeiske diakritiske tegn til ASCII for diakritikk-UAVHENGIG navnesammenligning
 * (ADR 0086-oppfølging). Ingrediens-id-er/slugger er ASCII (f.eks. «hvitlok» for «hvitløk»,
 * «jalapeno» for «jalapeño»), så katalog-/nøkkelordmatching som bruder aksenter må folde begge sider.
 * Brukes KUN til sammenligning – ikke til visningstekst (vi viser alltid korrekt bokmål).
 */
export function foldDiacritics(value: string): string {
  return value
    .replace(/ø/g, "o")
    .replace(/æ/g, "ae")
    .replace(/å/g, "a")
    .replace(/[éèê]/g, "e")
    .replace(/ñ/g, "n")
    .replace(/ü/g, "u")
    .replace(/ç/g, "c");
}

/**
 * Valgfrie norske bøyningsendelser for substantiv/adjektiv, som ett ikke-fangende ledd (ADR 0091).
 * Brukes til å gjøre nøkkelord-matching bøynings-TOLERANT: en stamme treffer sine norske bøyninger
 * (kikert→kikerter, linse→linser, bønne→bønner, ert→erter, urt→urter), ikke bare grunnformen.
 *
 * BEVISST AVGRENSET (ikke `[a-z]*`): kun de faktiske flertalls-/bestemt-form-endelsene, alltid
 * etterfulgt av `\b`. To grunner til at det ikke blir for vidt:
 *   1. Det utelukker at en stamme sluker en NY ordstamme – «kål» matcher IKKE «kålrot» (`rot` er
 *      ingen bøyningsendelse), så spesifikk→generell-rutingen bevares (kålrot → Root Vegetables).
 *   2. Genitiv-`s` er BEVISST UTELATT: en valgfri hale-`s` ville latt «sau» sluke «saus», «purre»
 *      sluke «purres» osv. Ingrediensnavn brukes ikke i genitiv i oppskrifter, så tapet er null mot
 *      en reell kollisjonsrisiko.
 * Endelsene dekker bokmål (-er/-ene/-en/-et/-a/-e) og tåler nynorsk (-ar/-ane). Tar `\b`-en med, så
 * mønsteret avsluttes på en ordgrense. Brukes på diakritikk-FOLDET tekst (kun a-z), så endelsene
 * trenger ikke aksenter. (Irregulære omlyd-flertall som «gulrot»→«gulrøtter» dekkes bevisst ikke –
 * de er sjeldne i kildedata og ville krevd en mye videre regel.)
 */
export const NORWEGIAN_INFLECTION_SUFFIX = "(?:e|a|en|et|ene|er|ar|ane|r)?\\b";

/**
 * Bygger et bøynings-tolerant regex fra en `|`-separert liste norske stammer (folded, a-z), på formen
 * `\b(?:stamme1|stamme2|…)<bøyning>`. Stammene anker ordSTARTEN (`\b`), suffikset kun ordSLUTTEN, så
 * matchingen er bøyningstolerant uten å bli prefiks-grådig. Innkapsler `NORWEGIAN_INFLECTION_SUFFIX`.
 */
export function norwegianStemPattern(stems: string, flags = ""): RegExp {
  return new RegExp(`\\b(?:${stems})${NORWEGIAN_INFLECTION_SUFFIX}`, flags);
}

/** Teksten slik navnemønstrene leser den: små bokstaver uten diakritiske tegn. */
export const foldForNameMatch = (text: string): string => foldDiacritics(text.toLowerCase());

/**
 * Mønster som finner en ingrediens omtalt i foldet tekst (`foldForNameMatch`), med bøyning. Bare ordet foran
 * første komma teller («Olivenolje, ekstra virgin»). Undefined når navnet ikke har noe å lete etter.
 */
export function ingredientNamePattern(name: string): RegExp | undefined {
  const stem = foldForNameMatch(name.split(",")[0]!)
    .replace(/[^a-z0-9 -]/g, "")
    .trim();
  if (stem.length === 0) return undefined;
  // Ord på -e får bare -n i bestemt form: «olivenolje» → «olivenoljen».
  return norwegianStemPattern(stem.endsWith("e") ? `${stem}|${stem}n` : stem);
}

/**
 * Sant kun for http(s)-URL-er – avviser javascript:/data:/file:-skjema o.l. som ellers kan rendres som
 * en klikkbar lenke (lenke-injeksjon). Brukes som sikkerhetsgate for ALL admin-/kilde-oppgitt URL
 * (ADR 0110/0113). Delt helper – ikke dupliser per kall.
 */
export function isHttpUrl(value: string): boolean {
  try {
    const protocol = new URL(value).protocol;
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

/** ISO 8601 dato-tid. UTC (Z-suffiks) anbefales. */
export const IsoDateTime = z.string().datetime({ offset: true });

/** ISO 8601 dato på formen YYYY-MM-DD. */
export const IsoDate = z.string().date();

/**
 * Confidence / usikkerhet i intervallet [0, 1].
 * Ikke-forhandlelig: ALLE vurderinger i systemet skal bære et confidence-tall.
 * Se docs/scoring/principles.md for confidence-rubrikken.
 */
export const Confidence = z
  .number()
  .min(0)
  .max(1)
  .describe("Confidence/usikkerhet i intervallet 0–1");

/**
 * Livssyklus for innhold. Fungerer som publiseringsport: kun `published`-innhold
 * skal vises utad, og publisering krever kilde (håndheves i Recipe/Ingredient).
 */
export const LifecycleStatus = z.enum(["draft", "needs_review", "published"]);

/** Hvilken entitetstype en skår eller et bevis gjelder for. */
export const SubjectType = z.enum(["ingredient", "recipe"]);

export type Id = z.infer<typeof Id>;
export type Uuid = z.infer<typeof Uuid>;
export type ProductionId = Uuid;
export type Slug = z.infer<typeof Slug>;
export type IsoDateTime = z.infer<typeof IsoDateTime>;
export type IsoDate = z.infer<typeof IsoDate>;
export type Confidence = z.infer<typeof Confidence>;
export type LifecycleStatus = z.infer<typeof LifecycleStatus>;
export type SubjectType = z.infer<typeof SubjectType>;
