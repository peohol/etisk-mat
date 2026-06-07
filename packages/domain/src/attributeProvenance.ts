import { z } from "zod";
import { Confidence, Id, IsoDateTime, SubjectType } from "./common";

// Attributt-nivå provenance.
//
// Mens SourceMetadata/EvidenceItem sporer kilder generelt, og ProvenanceRun
// sporer kjøringer, knytter denne modellen ETT enkeltattributt på en entitet
// (f.eks. `densityGramPerMl`, `gramPerPiece`, en næringsverdi eller prisdata)
// til kilder/bevis og confidence.
//
// I v1 etableres bare kontrakten. Eksisterende entiteter migreres IKKE til å
// kreve dette ennå; modellen tas i bruk gradvis når faktatall får kilder.

export const AttributeProvenance = z
  .object({
    id: Id,
    /** Hvilken entitet attributtet hører til. */
    subjectType: SubjectType,
    subjectId: Id,
    /**
     * Attributtets navn/sti, f.eks. "densityGramPerMl", "gramPerPiece",
     * "nutrition.energyKcalPer100g" eller "price.nokPerKg".
     */
    attribute: z.string().min(1),
    /** Fastsatt verdi (valgfri strukturert tallverdi). */
    value: z.number().optional(),
    /** Enhet for `value`, fritekst i v1 (f.eks. "g/ml", "g", "kcal/100 g"). */
    valueUnit: z.string().min(1).optional(),
    /** Bevis som underbygger attributtet. */
    evidenceIds: z.array(Id).default([]),
    /** Kilder direkte (når egne EvidenceItem ikke brukes). */
    sourceIds: z.array(Id).default([]),
    confidence: Confidence,
    /** Hvilken kjøring som fastsatte attributtet (kobling til pipeline-provenance). */
    provenanceRunId: Id.optional(),
    createdAt: IsoDateTime,
    notes: z.string().optional(),
  })
  .refine((attr) => attr.evidenceIds.length > 0 || attr.sourceIds.length > 0, {
    message: "Attributt-provenance må peke på minst ett bevis eller én kilde.",
    path: ["evidenceIds"],
  });
export type AttributeProvenance = z.infer<typeof AttributeProvenance>;
