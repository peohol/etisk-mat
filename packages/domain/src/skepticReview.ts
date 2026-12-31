import { z } from "zod";

/**
 * Resultatet fra skeptiker-agenten: en bevisst motpart som angriper den samlede evidenspakken for
 * én ingrediens eller oppskrift FØR publisering. Skeptikeren leter etter svakheter (dårlig kildevalg,
 * oversettelsesfeil, ugyldige enhetskonverteringer, overtolkning av usikre studier, sannsynlige
 * merge-feil, konflikt mellom kilder, skjult usikkerhet og formell inkonsistens) og kan sette
 * publiseringsblokkere. Publiserings-agenten skal aldri publisere når det finnes åpne røde flagg.
 */

/** Samlet utfall av en skeptisk gjennomgang. */
export const SkepticReviewStatus = z.enum(["pass", "pass_with_warnings", "fail"]);
export type SkepticReviewStatus = z.infer<typeof SkepticReviewStatus>;

/** Kategori for et funn fra skeptikeren. */
export const SkepticFindingCategory = z.enum([
  "kildevalg",
  "oversettelse",
  "enhetskonvertering",
  "overtolkning",
  "merge_identitet",
  "konflikt_mellom_kilder",
  "skjult_usikkerhet",
  "formell_inkonsistens",
  /** Fremgangsmåten er riktig, men tungvint å følge. Stegene skrives på nytt før publisering (ADR 20261231-h4rj). */
  "arbeidsflyt",
  "annet",
]);
export type SkepticFindingCategory = z.infer<typeof SkepticFindingCategory>;

/** Et enkelt funn med kategori og beskrivelse (norsk bokmål). */
export const SkepticFinding = z.object({
  category: SkepticFindingCategory,
  detail: z.string().min(1),
  /** Ingredienslinjen (0-basert posisjon) et `merge_identitet`-funn om feil kobling gjelder (#787). */
  linePosition: z.number().int().nonnegative().optional(),
});
export type SkepticFinding = z.infer<typeof SkepticFinding>;

export const SkepticReview = z
  .object({
    status: SkepticReviewStatus,
    /** Kritiske funn som hindrer publisering. */
    criticalFindings: z.array(SkepticFinding).default([]),
    /** Ikke-kritiske funn (advarsler/forbedringer). */
    noncriticalFindings: z.array(SkepticFinding).default([]),
    /** Konkrete handlinger som kreves før innholdet kan godkjennes. */
    requiredActions: z.array(z.string().min(1)).default([]),
    /** Eksplisitte publiseringsblokkere (røde flagg). */
    publishBlockers: z.array(z.string().min(1)).default([]),
  })
  .refine(
    (r) =>
      r.status !== "pass" || (r.criticalFindings.length === 0 && r.publishBlockers.length === 0),
    {
      message: "status 'pass' krever ingen kritiske funn og ingen publiseringsblokkere.",
      path: ["status"],
    },
  )
  .refine(
    (r) => r.status !== "fail" || r.criticalFindings.length > 0 || r.publishBlockers.length > 0,
    {
      message: "status 'fail' krever minst ett kritisk funn eller én publiseringsblokker.",
      path: ["status"],
    },
  )
  .refine((r) => r.publishBlockers.length === 0 || r.status === "fail", {
    message: "Publiseringsblokkere må gi status 'fail'.",
    path: ["publishBlockers"],
  });
export type SkepticReview = z.infer<typeof SkepticReview>;
