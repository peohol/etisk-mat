import { z } from "zod";
import { Confidence, Id, IsoDateTime } from "./common";

// Agent-/pipeline-provenance.
//
// Mens SourceMetadata/EvidenceItem sporer KILDEN til data, sporer modellene her
// HVILKEN agent/prosess som produserte, tolket eller transformerte dataene.
// Dette er rene datakontrakter: ingen database, ingen API-kall.

/** Hvem/hva som startet en kjøring. */
export const ActorType = z.enum(["human", "agent", "system"]);
export type ActorType = z.infer<typeof ActorType>;

/** Hvilken type prosess en provenance-kjøring representerer. */
export const ProvenanceRunType = z.enum([
  "recipe_import",
  "recipe_standardization",
  "ingredient_extraction",
  "evidence_review",
  "scoring",
  // Generell, kilde-agnostisk import av data fra en godkjent kilde (snapshot → entiteter).
  // Kildespesifikk kontekst (hvilken kilde, antall, hashes) hører hjemme i notes/inputHash/
  // outputHash, ikke i selve typen.
  "source_import",
  // Agent-generering av strukturerte veiledede steg (RecipeStep[]) for en oppskrift. Se ADR 0027.
  "guided_step_generation",
  // Agent-generering av forklaringer (kort + teknisk) for en ingrediens/oppskrift. Se ADR 0031.
  "explanation_generation",
  // Agent-forslag av linjenivå-substitusjoner for en oppskrift (tekst-tolkning). Se ADR 0124.
  "substitution_suggestion",
  // Agent-klassifisering av KILDEDYR per ingrediens (tekst-tolkning: hvilket dyr stammer ingrediensen
  // fra). Velferdstallene forblir deterministiske (prinsipp 9) – agenten velger bare rubrikk. Se ADR 0138.
  "welfare_source_classification",
  // Agent-valg av oppslagsnøkkel/kilde for å fylle et ingrediens-hull fra hint-køen (tekst-tolkning:
  // hvilken vare/hvilket kildedyr admins hint peker på). Selve tallet hentes deterministisk fra den
  // godkjente kilden (prinsipp 9) – agenten velger bare oppslaget. Se ADR 0147.
  "gap_fill_suggestion",
  // Agent-generering av et bilde for en oppskrift/ingrediens via bildemodell (f.eks. OpenAI
  // gpt-image-1). Bildet publiseres ALDRI direkte – admin godkjenner før det vises. Se ADR 0150.
  "image_generation",
]);
export type ProvenanceRunType = z.infer<typeof ProvenanceRunType>;

/** Status for en kjøring. */
export const ProvenanceRunStatus = z.enum(["draft", "succeeded", "failed", "needs_review"]);
export type ProvenanceRunStatus = z.infer<typeof ProvenanceRunStatus>;

/** Hvilket delsteg i en kjøring som utføres. */
export const AgentStepType = z.enum([
  "source_review",
  "extraction",
  "translation",
  "unit_conversion",
  "validation",
  "scoring",
  "critique",
]);
export type AgentStepType = z.infer<typeof AgentStepType>;

/** Status for et delsteg. */
export const AgentStepStatus = z.enum([
  "pending",
  "succeeded",
  "failed",
  "skipped",
  "needs_review",
]);
export type AgentStepStatus = z.infer<typeof AgentStepStatus>;

/** Referanse til en versjonert prompt (peker, ikke selve prompten). */
export const PromptVersionRef = z.object({
  /** Nøkkel for prompten, f.eks. "recipe-standardization". */
  promptKey: z.string().min(1),
  version: z.string().min(1),
  /** Valgfri hash av prompt-teksten for nøyaktig sporing. */
  hash: z.string().min(1).optional(),
});
export type PromptVersionRef = z.infer<typeof PromptVersionRef>;

/**
 * Referanse til modellen/prosessen som produserte output.
 * Kun metadata – ingen modell-API kalles, og ingen modellidentitet hardkodes her.
 */
export const ModelRef = z.object({
  /** F.eks. "anthropic", "openai", "internal", "manual". */
  provider: z.string().min(1),
  /** Modell-/prosessnavn eller -id. */
  name: z.string().min(1),
  version: z.string().min(1).optional(),
});
export type ModelRef = z.infer<typeof ModelRef>;

/**
 * Referanse til et snapshot av inndata (for reproduserbarhet).
 * Peker til innholdet via hash/uri – selve dataene lagres ikke her.
 */
export const InputSnapshotRef = z.object({
  hash: z.string().min(1),
  description: z.string().min(1).optional(),
  /** Peker til hvor snapshotet er lagret. Ikke i bruk i v1 (ingen lagring). */
  uri: z.string().min(1).optional(),
  byteSize: z.number().int().nonnegative().optional(),
});
export type InputSnapshotRef = z.infer<typeof InputSnapshotRef>;

/**
 * Resultatet et delsteg eller en kjøring produserte.
 * Invariant: output kan ikke markeres som lagret før det er validert.
 */
export const AgentOutput = z
  .object({
    schemaName: z.string().min(1),
    schemaVersion: z.string().min(1),
    validated: z.boolean().default(false),
    validationErrors: z.array(z.string()).default([]),
    outputHash: z.string().min(1).optional(),
    /** Id-er på entiteter som faktisk ble lagret. Krever validated = true. */
    storedEntityIds: z.array(Id).default([]),
  })
  .refine((output) => output.storedEntityIds.length === 0 || output.validated, {
    message: "Output må være validert (validated: true) før det kan markeres som lagret.",
    path: ["storedEntityIds"],
  });
export type AgentOutput = z.infer<typeof AgentOutput>;

/** Et delsteg i en kjøring (f.eks. uthenting, oversettelse, validering, kritikk). */
export const AgentStep = z.object({
  id: Id,
  stepType: AgentStepType,
  status: AgentStepStatus.default("pending"),
  startedAt: IsoDateTime.optional(),
  completedAt: IsoDateTime.optional(),
  input: InputSnapshotRef.optional(),
  output: AgentOutput.optional(),
  confidence: Confidence.optional(),
  errors: z.array(z.string()).default([]),
  warnings: z.array(z.string()).default([]),
  notes: z.string().optional(),
});
export type AgentStep = z.infer<typeof AgentStep>;

/**
 * En kjøring som produserte, tolket eller transformerte data.
 * Invariant: en vellykket kjøring (succeeded) må ha outputHash.
 */
export const ProvenanceRun = z
  .object({
    id: Id,
    runType: ProvenanceRunType,
    status: ProvenanceRunStatus.default("draft"),
    createdBy: ActorType,
    startedAt: IsoDateTime,
    completedAt: IsoDateTime.optional(),
    /** Hvilken prompt-versjon som ble brukt (om noen). */
    promptVersion: PromptVersionRef.optional(),
    /** Hvilken modell/prosess som ble brukt (om noen). */
    modelRef: ModelRef.optional(),
    inputHash: z.string().min(1).optional(),
    outputHash: z.string().min(1).optional(),
    /** Rikere referanse til inndata-snapshot (valgfritt). */
    inputSnapshot: InputSnapshotRef.optional(),
    steps: z.array(AgentStep).default([]),
    outputs: z.array(AgentOutput).default([]),
    /** Kilder (SourceMetadata-id-er) som inngikk. */
    sourceIds: z.array(Id).default([]),
    /** Bevis (EvidenceItem-id-er) som inngikk eller ble produsert. */
    evidenceIds: z.array(Id).default([]),
    confidence: Confidence.optional(),
    errors: z.array(z.string()).default([]),
    warnings: z.array(z.string()).default([]),
    notes: z.string().optional(),
  })
  .refine((run) => run.status !== "succeeded" || run.outputHash !== undefined, {
    message: "En vellykket kjøring (succeeded) må ha outputHash.",
    path: ["outputHash"],
  });
export type ProvenanceRun = z.infer<typeof ProvenanceRun>;
