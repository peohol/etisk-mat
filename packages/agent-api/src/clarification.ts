import { z } from "zod";
import { AgentTaskKind, type AgentTask } from "@etisk-mat/domain";
import type { ActionDefinition, ActionResult } from "./actions";
import type { Caller, QueueOutcome } from "./ports";

/**
 * Avklaringskøen, del 1 (ADR 0177 pkt. 4). Blokkerte oppgaver venter på et svar: en agent ga den fra
 * seg (`needs_clarification`), den brukte opp forsøkene (`max_attempts`), eller kontrolløren underkjente
 * en fylling og ba om avklaring før et nytt forsøk (`rejected_by_review`). Koordinatoren lister dem og
 * setter dem ledige igjen med et svar, som følger med oppgaven i `payload.clarifications`.
 */

/** Grunnen kontrolløren setter når en underkjent fylling ikke skal prøves på nytt før avklaring. */
export const BLOCKED_BY_REVIEW = "rejected_by_review";

const BLOCKED_REASON_TEXT: Record<string, string> = {
  needs_clarification: "En agent ga fra seg oppgaven fordi den trenger en avklaring.",
  max_attempts: "Oppgaven brukte opp forsøkene uten å lykkes.",
  [BLOCKED_BY_REVIEW]:
    "Kontrolløren underkjente fyllingen og ba om avklaring før hullet prøves på nytt.",
};

function describeBlockedReason(reason: string | null): string {
  return (reason && BLOCKED_REASON_TEXT[reason]) ?? "Oppgaven venter på avklaring.";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Det koordinatoren trenger for å svare: hva det gjelder, hvorfor den står, og hva som er prøvd. */
function summarizeBlockedTask(task: AgentTask) {
  const rejected = asRecord(task.payload.rejected);
  const clarifications = Array.isArray(task.payload.clarifications)
    ? task.payload.clarifications
    : [];
  return {
    id: task.id,
    kind: task.kind,
    subjectType: task.subjectType,
    subjectId: task.subjectId,
    subjectDetail: task.subjectDetail,
    name: typeof task.payload.name === "string" ? task.payload.name : null,
    slug: typeof task.payload.slug === "string" ? task.payload.slug : null,
    blockedReason: task.blockedReason,
    why: describeBlockedReason(task.blockedReason),
    lastNote: task.lastNote,
    rejected: rejected
      ? { lookupKey: rejected.lookupKey ?? null, reason: rejected.reason ?? null }
      : null,
    attempts: task.attempts,
    earlierClarifications: clarifications.length,
    updatedAt: task.updatedAt,
  };
}

export function clarificationActions(deps: {
  ok: (data: unknown) => ActionResult;
  fromQueue: <T>(outcome: QueueOutcome<T>, map: (value: T) => unknown) => ActionResult;
  presentTask: (task: AgentTask, caller: Caller) => AgentTask;
}): ActionDefinition[] {
  const { ok, fromQueue, presentTask } = deps;

  const listInput = z
    .object({
      kinds: z.array(AgentTaskKind).min(1).optional(),
      limit: z.number().int().min(1).max(200).default(50),
    })
    .strict();

  const answerInput = z
    .object({
      taskId: z.string().uuid(),
      answer: z.string().trim().min(5).max(2000),
    })
    .strict();

  const list: ActionDefinition<typeof listInput> = {
    name: "list_blocked_tasks",
    description:
      "Avklaringskøen: blokkerte oppgaver som venter på et svar, med hvorfor de står (why), siste merknad og eventuell underkjenning fra kontrollen. Koordinatoren svarer med answer_blocked_task.",
    roles: ["koordinator", "kontroll", "les"],
    input: listInput,
    handler: async (ports, _caller, input) => {
      const tasks = await ports.queue.list({
        statuses: ["blocked"],
        kinds: input.kinds,
        limit: input.limit,
      });
      return ok({ count: tasks.length, tasks: tasks.map(summarizeBlockedTask) });
    },
  };

  const answer: ActionDefinition<typeof answerInput> = {
    name: "answer_blocked_task",
    description:
      "Svar på en blokkert oppgave (kun koordinator). Svaret lagres i oppgavens payload.clarifications, forsøkene nullstilles og oppgaven blir ledig igjen, så neste agent ser svaret. Skriv svaret som en konkret instruks (f.eks. hvilken kategori som gjelder, eller hva som må unngås).",
    roles: ["koordinator"],
    loggedByQueue: true,
    input: answerInput,
    handler: async (ports, caller, input) =>
      fromQueue(await ports.queue.answerBlocked(caller.keyId, input.taskId, input.answer), (task) =>
        presentTask(task, caller),
      ),
  };

  return [list, answer] as unknown as ActionDefinition[];
}
