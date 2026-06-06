import { z } from "zod";
import { Confidence, Id, IsoDateTime } from "./common";
import { SourceMetadata } from "./source";
import { ScoreDimension } from "./score";

/**
 * Et enkeltstående bevis/datapunkt som knytter en påstand til en kilde med
 * confidence. EvidenceItem er byggesteinen all skåring til slutt skal kunne
 * spores tilbake til. Ikke-forhandlelig: ingen vurdering uten kilde.
 */
export const EvidenceItem = z.object({
  id: Id,
  /** Hva som faktisk hevdes/observeres. Nøytral, etterprøvbar formulering. */
  claim: z.string().min(1),
  /** Hvilken skåringsdimensjon beviset informerer (valgfritt – noen bevis er rent beskrivende). */
  dimension: ScoreDimension.optional(),
  /** Strukturert tallverdi der det er relevant (f.eks. utslipp eller næringsinnhold). */
  value: z.number().optional(),
  /** Enhet for `value`, fritekst i v1 (f.eks. "kg CO2e/kg" eller "g/100 g"). */
  valueUnit: z.string().min(1).optional(),
  source: SourceMetadata,
  confidence: Confidence,
  retrievedAt: IsoDateTime,
  notes: z.string().optional(),
});
export type EvidenceItem = z.infer<typeof EvidenceItem>;
