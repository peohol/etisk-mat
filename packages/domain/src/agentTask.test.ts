import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  AgentRole,
  AgentTask,
  AgentTaskKind,
  AgentTaskStatus,
  AgentTaskSubjectType,
} from "./agentTask";

const MIGRATIONS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../supabase/migrations",
);
const QUEUE_MIGRATION = readFileSync(
  path.join(MIGRATIONS_DIR, "20261208150000_agent_queue.sql"),
  "utf8",
);
/** Den nyeste migrasjonen som setter oppgavetypene på nytt (ADR 0187), ellers kømigrasjonen. */
const KIND_MIGRATION = newestWithConstraint("agent_tasks_kind_check");
/** Tilsvarende for rollene (`bilder` kom 2026-12-26). */
const ROLE_MIGRATION = newestWithConstraint("agent_keys_role_check");

function newestWithConstraint(name: string): string {
  return (
    readdirSync(MIGRATIONS_DIR)
      .filter((file) => file.endsWith(".sql"))
      .sort()
      .map((file) => readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"))
      .filter((sql) => sql.includes(`add constraint ${name}`))
      .at(-1) ?? QUEUE_MIGRATION
  );
}

/** Henter verdilisten i `<kolonne> in ('a', 'b', …)` fra migrasjonens CHECK. */
function checkValues(column: string): string[] {
  const sql =
    column === "kind" ? KIND_MIGRATION : column === "role" ? ROLE_MIGRATION : QUEUE_MIGRATION;
  const match = new RegExp(`${column} in \\(([^)]*)\\)`).exec(sql);
  if (!match?.[1]) throw new Error(`Fant ikke CHECK for ${column}`);
  return [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1] as string);
}

describe("agentkø-vokabularet er i takt med databasen", () => {
  it.each([
    ["role", AgentRole.options],
    ["kind", AgentTaskKind.options],
    ["subject_type", AgentTaskSubjectType.options],
    ["status", AgentTaskStatus.options],
  ])("%s", (column, values) => {
    expect(checkValues(column).sort()).toEqual([...values].sort());
  });
});

describe("AgentTask", () => {
  const base = {
    id: "1b0f6a9e-2c1d-4c4e-9f5a-0e7c1f2a3b4c",
    kind: "fill_gap",
    subjectType: "ingredient",
    subjectId: "ing-mvt-feta",
    subjectDetail: "price",
    payload: {},
    status: "pending",
    priority: 0,
    attempts: 0,
    maxAttempts: 3,
    claimToken: null,
    claimedBy: null,
    leaseExpiresAt: null,
    blockedReason: null,
    result: null,
    lastNote: null,
    createdBy: "system",
    createdAt: "2026-12-08T15:00:00.000Z",
    updatedAt: "2026-12-08T15:00:00.000Z",
    completedAt: null,
  };

  it("godtar en ledig oppgave", () => {
    expect(AgentTask.safeParse(base).success).toBe(true);
  });

  it("avviser en reservert oppgave uten håndtak", () => {
    expect(AgentTask.safeParse({ ...base, status: "claimed" }).success).toBe(false);
  });
});
