import { z } from "zod";
import { Id, IsoDateTime } from "./common";

/**
 * Agentkøen (ADR 0177): varig arbeidsstatus for kunnskapsarbeid, delt mellom parallelle agenttråder.
 * Speiler tabellen `agent_tasks` og databasefunksjonene i migrasjonen `20261208150000_agent_queue.sql`.
 * Vokabularet her og CHECK-ene i databasen må holdes i takt (testet i `agentTask.test.ts`).
 */

/**
 * Roller følger agentnøkkelen og er aldri en parameter fra agenten. `bilder` er for ChatGPT og har bare
 * bildeverktøyene: se hva som mangler bilde, og sende inn forslag. Ingen tilgang til køen eller tallene.
 */
export const AgentRole = z.enum(["les", "kunnskap", "kontroll", "koordinator", "bilder"]);
export type AgentRole = z.infer<typeof AgentRole>;

export const AgentTaskKind = z.enum([
  "fill_gap",
  "review_ingredient",
  "resolve_recipe_issue",
  "import_recipe",
  "quality_check",
  /** Agentkontroll av en oppskrift som venter på vurdering (ADR 0187, trinn D). */
  "review_recipe",
]);
export type AgentTaskKind = z.infer<typeof AgentTaskKind>;

export const AgentTaskSubjectType = z.enum(["ingredient", "recipe", "submission", "candidate"]);
export type AgentTaskSubjectType = z.infer<typeof AgentTaskSubjectType>;

export const AgentTaskStatus = z.enum(["pending", "claimed", "blocked", "done", "cancelled"]);
export type AgentTaskStatus = z.infer<typeof AgentTaskStatus>;

/**
 * Lukkede grunner for å gi fra seg en oppgave: `blocked` (venter på avklaring/avhengighet),
 * `could_not_complete` (prøvd uten hell), `out_of_time` (påbegynt, men ikke ferdig) og `not_attempted`
 * (ikke prøvd, eller kan ikke prøves ennå). Alle uttak teller mot maks forsøk, unntatt `not_attempted`
 * (migrasjon `20261226160000_agent_queue_choice_and_not_attempted.sql`).
 */
export const AgentTaskReleaseReason = z.enum([
  "blocked",
  "could_not_complete",
  "out_of_time",
  "not_attempted",
]);
export type AgentTaskReleaseReason = z.infer<typeof AgentTaskReleaseReason>;

/** Avvisningskoder fra køfunksjonene – returneres som tilstand, ikke som unntak. */
export const AgentQueueRejection = z.enum([
  "forbidden",
  "not_found",
  "not_claimed",
  "stale_claim",
  "lease_expired",
  "invalid_reason",
  "not_blocked",
  "invalid_answer",
]);
export type AgentQueueRejection = z.infer<typeof AgentQueueRejection>;

export const AgentTask = z
  .object({
    id: Id,
    kind: AgentTaskKind,
    subjectType: AgentTaskSubjectType,
    subjectId: Id,
    /** Skiller flere oppgaver av samme type på samme gjenstand (f.eks. dimensjon ved fill_gap). */
    subjectDetail: z.string(),
    payload: z.record(z.string(), z.unknown()),
    status: AgentTaskStatus,
    priority: z.number().int(),
    attempts: z.number().int().nonnegative(),
    maxAttempts: z.number().int().positive(),
    /** Håndtaket for gjeldende uttak; byttes ved hvert uttak. Kun satt når status er `claimed`. */
    claimToken: z.string().uuid().nullable(),
    claimedBy: z.string().uuid().nullable(),
    leaseExpiresAt: IsoDateTime.nullable(),
    blockedReason: z.string().nullable(),
    result: z.record(z.string(), z.unknown()).nullable(),
    lastNote: z.string().nullable(),
    createdBy: z.string(),
    createdAt: IsoDateTime,
    updatedAt: IsoDateTime,
    completedAt: IsoDateTime.nullable(),
  })
  .refine((task) => (task.status === "claimed") === (task.claimToken !== null), {
    message: "Bare en reservert oppgave har håndtak (claimToken).",
    path: ["claimToken"],
  });
export type AgentTask = z.infer<typeof AgentTask>;

/** Rapporten en agent leverer når en oppgave fullføres. Innholdsendringer skjer via egne handlinger. */
export const AgentTaskCompletion = z
  .object({
    /** Kort, etterprøvbar oppsummering på norsk bokmål av hva som ble gjort og hvorfor. */
    summary: z.string().min(1).max(2000),
    /** Hva som ble forsøkt, slik at neste tråd ikke gjentar utsiktsløse forsøk. */
    attempts: z.array(z.string().min(1).max(500)).max(20).default([]),
    /** Id-er for bevis/kilder/objekter resultatet bygger på. */
    references: z.array(Id).max(100).default([]),
  })
  .strict();
export type AgentTaskCompletion = z.infer<typeof AgentTaskCompletion>;
