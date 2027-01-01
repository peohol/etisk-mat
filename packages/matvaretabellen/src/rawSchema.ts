import { z } from "zod";
import { IsoDateTime } from "@etisk-mat/domain";

/**
 * Zod-schema for den MINIMALE Matvaretabellen-råstrukturen vi lagrer i test-snapshotet.
 *
 * Dette er bevisst bare et utsnitt av `foods.json`-formatet – nok til at mappingen til `Ingredient`/
 * `EvidenceItem` er etterprøvbar (matvarekode, energi/kalorier og de næringskonstituentene vi mapper),
 * og nok til å gjenberegne `snapshotHash`. Det er IKKE en full modell av Matvaretabellens API.
 */

/** En målt verdi i Matvaretabellen: tallverdi, enhet og kildekode (sourceId). */
export const RawMeasuredValue = z.object({
  sourceId: z.string().min(1),
  quantity: z.number(),
  unit: z.string().min(1),
});
export type RawMeasuredValue = z.infer<typeof RawMeasuredValue>;

/** En næringskonstituent (per 100 g) slik den ligger i `food.constituents`. */
export const RawConstituent = z.object({
  nutrientId: z.string().min(1),
  sourceId: z.string().min(1),
  quantity: z.number(),
  unit: z.string().min(1),
});
export type RawConstituent = z.infer<typeof RawConstituent>;

/** Den lagrede delen av én matvare. Energi (kJ) og kalorier (kcal) ligger på toppnivå. */
export const RawFood = z.object({
  foodId: z.string().min(1),
  foodName: z.string().min(1),
  foodGroupId: z.string().min(1),
  /** Energi i kJ (Matvaretabellens `energy`). */
  energy: RawMeasuredValue,
  /** Energi i kcal (Matvaretabellens `calories`). */
  calories: RawMeasuredValue,
  constituents: z.array(RawConstituent).min(1),
});
export type RawFood = z.infer<typeof RawFood>;

/** En porsjon/husholdningsmål fra Matvaretabellens `food.portions` (f.eks. «1 dl = 55 g»). */
export const RawPortion = z.object({
  portionName: z.string().min(1),
  /** Tom for «glass (stort)» og «glass (lite)» i kilden. Da brukes målet ikke til å regne ut vekt. */
  portionUnit: z.string(),
  quantity: z.number(),
  unit: z.string().min(1),
});
export type RawPortion = z.infer<typeof RawPortion>;

/**
 * Én snapshot-rad: rådata fra kilden + hentetidspunkt og reproduserbar hash.
 *
 * `portions` er valgfri og bevisst UTENFOR `raw`/`snapshotHash` (ADR 0060): porsjonsdataen
 * brukes til masse­oppløsning (tetthet/gram-per-stykk), ikke til næringsverdiene, så å legge
 * den til endrer ikke de eksisterende nærings-hashene.
 */
export const SnapshotRow = z.object({
  retrievedAt: IsoDateTime,
  snapshotHash: z
    .string()
    .regex(/^sha256:[0-9a-f]{64}$/, "snapshotHash må være 'sha256:<64 hex-tegn>'."),
  raw: RawFood,
  portions: z.array(RawPortion).optional(),
});
export type SnapshotRow = z.infer<typeof SnapshotRow>;

/** Metadata for hele snapshotet. Dokumenterer kilde, lisens og at dette IKKE er en fullimport. */
export const SnapshotMeta = z.object({
  description: z.string().min(1),
  sourceRecordId: z.literal("src-matvaretabellen"),
  endpoint: z.string().url(),
  locale: z.string().min(1),
  license: z.string().min(1),
  attribution: z.string().min(1),
  retrievedAt: IsoDateTime,
  snapshotHashAlgorithm: z.string().min(1),
  /** Eksplisitt invariant: dette er en kontrollert testimport, ikke en fullimport. */
  isFullImport: z.literal(false),
  /** Matvaretabellen-kildekoder brukt i snapshotet (sourceId → beskrivelse), for sporbarhet. */
  sourceCodes: z.record(z.string(), z.string()),
  note: z.string().min(1),
});
export type SnapshotMeta = z.infer<typeof SnapshotMeta>;

/**
 * Hele snapshotet: metadata + kuraterte rader. Korpuset er bevisst KONTROLLERT (ikke en
 * fullimport av hele tabellen), men vokser etter hvert som oppskriftsimporten trenger flere
 * ingredienser (ADR 0058). Et romslig tak hindrer en utilsiktet fullimport (~6000 matvarer).
 */
export const Snapshot = z.object({
  _meta: SnapshotMeta,
  rows: z.array(SnapshotRow).min(3).max(500),
});
export type Snapshot = z.infer<typeof Snapshot>;
