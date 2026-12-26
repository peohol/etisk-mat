import type { AgentTask } from "@etisk-mat/domain";
import type { ActionResult } from "./actions";
import type { AgentApiPorts, Caller, QueueOutcome } from "./ports";

/** Felles hjelpere for handlinger som avgjør en reservert oppgave (trinn B og C). */
export interface TaskHelpers {
  ok: (data: unknown) => ActionResult;
  fail: (code: string, message: string, details?: unknown) => ActionResult;
  fromQueue: <T>(outcome: QueueOutcome<T>, map: (value: T) => unknown) => ActionResult;
}

/** Leieperioden en avgjørelse forlenger uttaket med. */
export const DECISION_LEASE_SECONDS = 900;

export function isActionResult(value: unknown): value is ActionResult {
  return typeof value === "object" && value !== null && "ok" in value;
}

/**
 * Laster oppgaven, sjekker at den er av riktig type og bekrefter uttaket (heartbeat) før noe skrives.
 * Returnerer oppgaven, eller et ferdig feilsvar.
 */
export function createTaskHolder({ fail, fromQueue }: TaskHelpers) {
  return async function holdTask(
    ports: AgentApiPorts,
    caller: Caller,
    input: { taskId: string; claimToken: string },
    expected: (task: AgentTask) => boolean,
    wrongMessage: string,
  ): Promise<AgentTask | ActionResult> {
    const task = await ports.queue.get(input.taskId);
    if (!task) return fail("not_found", "Fant ingen oppgave med denne id-en.");
    if (!expected(task)) return fail("wrong_task", wrongMessage);
    const held = await ports.queue.heartbeat(
      caller.keyId,
      input.taskId,
      input.claimToken,
      DECISION_LEASE_SECONDS,
    );
    if (!held.ok) return fromQueue(held, () => null);
    return task;
  };
}

/** Alle oppgaver som passer filteret, lest side for side så ingen faller bort. */
export async function listAllTasks(
  ports: AgentApiPorts,
  filter: Omit<Parameters<AgentApiPorts["queue"]["list"]>[0], "limit" | "offset">,
): Promise<AgentTask[]> {
  const pageSize = 200;
  const all: AgentTask[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const page = await ports.queue.list({ ...filter, limit: pageSize, offset });
    all.push(...page);
    if (page.length < pageSize) return all;
  }
}

/** Alle aktive kontrolloppgaver for én `subjectDetail`-gruppe. */
export async function listActiveReviews(
  ports: AgentApiPorts,
  subjectDetails: string[] | undefined,
  reviewWith: string,
): Promise<AgentTask[]> {
  const all = await listAllTasks(ports, {
    statuses: ["pending", "claimed", "blocked"],
    kinds: ["quality_check"],
    ...(subjectDetails ? { subjectDetails } : {}),
  });
  return all.filter((task) => task.payload.reviewWith === reviewWith);
}
