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
