import type {
  AgentQueueRejection,
  AgentRole,
  AgentTask,
  AgentTaskKind,
  AgentTaskReleaseReason,
  AgentTaskStatus,
  AgentTaskSubjectType,
  EvidenceItem,
  Ingredient,
  Recipe,
} from "@etisk-mat/domain";

/**
 * Portene handlingene bruker (ADR 0177). Kjernen kjenner ikke Supabase eller HTTP; adapterne
 * (`supabase.ts`) og testene (falske porter) leverer implementasjonene. Slik kan samme handlingsliste
 * eksponeres over HTTP/CLI nå og MCP senere uten ny logikk.
 */

/** Den autentiserte kalleren. Rollen kommer fra nøkkelen, aldri fra forespørselen. */
export interface Caller {
  keyId: string;
  role: AgentRole;
  label: string;
}

export type QueueOutcome<T> = { ok: true; value: T } | { ok: false; code: AgentQueueRejection };

export interface ClaimOutcome {
  claimed: boolean;
  task?: AgentTask;
}

export interface CompleteOutcome {
  alreadyRecorded: boolean;
  task: AgentTask;
}

export interface EnqueueInput {
  kind: AgentTaskKind;
  subjectType: AgentTaskSubjectType;
  subjectId: string;
  subjectDetail: string;
  payload: Record<string, unknown>;
  priority: number;
  createdBy: string;
}

export interface QueuePort {
  counts(): Promise<Array<{ kind: AgentTaskKind; status: AgentTaskStatus; count: number }>>;
  list(filter: {
    statuses: AgentTaskStatus[];
    kinds?: AgentTaskKind[];
    limit: number;
  }): Promise<AgentTask[]>;
  get(taskId: string): Promise<AgentTask | null>;
  enqueue(input: EnqueueInput): Promise<{ created: boolean; task: AgentTask }>;
  claim(
    keyId: string,
    kinds: AgentTaskKind[] | null,
    leaseSeconds: number,
  ): Promise<QueueOutcome<ClaimOutcome>>;
  heartbeat(
    keyId: string,
    taskId: string,
    claimToken: string,
    leaseSeconds: number,
  ): Promise<QueueOutcome<AgentTask>>;
  release(
    keyId: string,
    taskId: string,
    claimToken: string,
    reason: AgentTaskReleaseReason,
    note: string | null,
  ): Promise<QueueOutcome<AgentTask>>;
  complete(
    keyId: string,
    taskId: string,
    claimToken: string,
    result: Record<string, unknown>,
  ): Promise<QueueOutcome<CompleteOutcome>>;
}

export interface ContentPort {
  listRecipes(): Promise<Recipe[]>;
  listIngredients(): Promise<Ingredient[]>;
  /** Alle aliaser (ett kall, brukes av søk og ingrediensoppslag). */
  listAliases(): Promise<Array<{ ingredientId: string; alias: string }>>;
  /** Alle bevis der `subjectId` er ingrediensen/oppskriften. */
  listEvidenceForSubject(subjectId: string): Promise<EvidenceItem[]>;
}

export interface AuditPort {
  /** Slår opp en aktiv (ikke tilbaketrukket) nøkkel på SHA-256-hash. */
  findCallerByKeyHash(keyHash: string): Promise<Caller | null>;
  /** Append-only hendelse. Skal aldri inneholde nøkler eller kildetekst. */
  logEvent(event: {
    keyId: string | null;
    taskId: string | null;
    action: string;
    outcome: "ok" | "rejected" | "error";
    detail: Record<string, unknown>;
  }): Promise<void>;
}

export interface AgentApiPorts {
  queue: QueuePort;
  content: ContentPort;
  audit: AuditPort;
}
