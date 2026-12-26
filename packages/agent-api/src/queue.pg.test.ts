// Integrasjonstest av agentkøen (ADR 0177) mot en EPHEMERAL Postgres med det ekte skjemaet (alle
// migrasjonene). Verifiserer databasefunksjonene direkte og gjennom samme køport som drift bruker.
//
// Kjøres KUN når DATABASE_URL er satt (CI-jobben `supabase-import`).

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { applyMigrations, createPgPool, type PgPool } from "@etisk-mat/repository/testing";
import { hashAgentKey } from "./auth";
import { createQueuePort } from "./supabase";
import type { QueuePort } from "./ports";

const DATABASE_URL = process.env.DATABASE_URL;

describe.skipIf(!DATABASE_URL)("agentkø mot ephemeral Postgres", () => {
  let pool: PgPool;
  let queue: QueuePort;
  let workerA: string;
  let workerB: string;
  let reader: string;
  let controller: string;

  async function addKey(label: string, role: string): Promise<string> {
    const { rows } = await pool.query<{ id: string }>(
      "insert into agent_keys (label, role, key_hash) values ($1, $2, $3) returning id",
      [label, role, hashAgentKey(`${label}-nokkel-for-test`)],
    );
    return rows[0]!.id;
  }

  async function enqueue(subjectId: string, kind = "fill_gap", detail = "price") {
    return queue.enqueue({
      kind: kind as "fill_gap",
      subjectType: "ingredient",
      subjectId,
      subjectDetail: detail,
      payload: { hint: "test" },
      priority: 0,
      createdBy: "test",
    });
  }

  beforeAll(async () => {
    pool = createPgPool(DATABASE_URL as string);
    await applyMigrations(pool);
    queue = createQueuePort(
      async (fn, args) => {
        const names = Object.keys(args);
        const params = names.map((name, index) => `${name} => $${index + 1}`).join(", ");
        const { rows } = await pool.query<{ result: unknown }>(
          `select ${fn}(${params}) as result`,
          names.map((name) => args[name]),
        );
        return rows[0]!.result;
      },
      {
        counts: async () => [],
        list: async () => [],
        get: async () => null,
      },
    );
  }, 60_000);

  afterAll(async () => {
    await pool.query("truncate table agent_task_events, agent_tasks, agent_keys cascade");
    await pool.end();
  });

  beforeEach(async () => {
    await pool.query("truncate table agent_task_events, agent_tasks, agent_keys cascade");
    workerA = await addKey("tråd A", "kunnskap");
    workerB = await addKey("tråd B", "kunnskap");
    reader = await addKey("leser", "les");
    controller = await addKey("kontrollør", "kontroll");
  });

  it("avbrudd av aktive oppgaver for en gjenstand gir plass til en ny med ny payload", async () => {
    const first = await enqueue("ing-dill", "quality_check", "environment");
    const { rows } = await pool.query<{ result: number }>(
      "select agent_cancel_subject_tasks('quality_check', 'ingredient', 'ing-dill', 'environment', 'Fylling fjernet av redaktør.') as result",
    );
    expect(rows[0]!.result).toBe(1);
    const again = await enqueue("ing-dill", "quality_check", "environment");
    expect(again.created).toBe(true);
    expect(again.task.id).not.toBe(first.task.id);
    const events = await pool.query<{ action: string }>(
      "select action from agent_task_events where task_id = $1 order by id",
      [first.task.id],
    );
    expect(events.rows.map((row) => row.action)).toContain("cancel");
    // Idempotent: ingenting aktivt å avbryte for en annen dimensjon.
    const none = await pool.query<{ result: number }>(
      "select agent_cancel_subject_tasks('quality_check', 'ingredient', 'ing-dill', 'welfare', 'x') as result",
    );
    expect(none.rows[0]!.result).toBe(0);
  });

  it("enqueue er idempotent per aktiv gjenstand", async () => {
    const first = await enqueue("ing-feta");
    const second = await enqueue("ing-feta");
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.task.id).toBe(first.task.id);
    const other = await enqueue("ing-feta", "fill_gap", "environment");
    expect(other.created).toBe(true);
  });

  it("en bildenøkkel (ChatGPT) avvises av køen i databasen, også utenom rollekontrollen i API-et", async () => {
    await enqueue("ing-1");
    const images = await addKey("bilder", "bilder");
    expect(await queue.claim(images, null, 900)).toEqual({
      ok: false,
      code: "forbidden",
    });
  });

  it("samtidige uttak gir aldri samme oppgave to ganger", async () => {
    await enqueue("ing-1");
    await enqueue("ing-2");
    const results = await Promise.all(
      [workerA, workerB, workerA, workerB].map((key) => queue.claim(key, null, 900)),
    );
    const claimedIds = results.flatMap((r) => (r.ok && r.value.task ? [r.value.task.id] : []));
    expect(claimedIds).toHaveLength(2);
    expect(new Set(claimedIds).size).toBe(2);
    const empty = results.filter((r) => r.ok && !r.value.claimed);
    expect(empty).toHaveLength(2);
  });

  it("lesenøkler kan ikke ta oppgaver, og kontrollører tar bare kontrolloppgaver", async () => {
    await enqueue("ing-1");
    expect(await queue.claim(reader, null, 900)).toEqual({ ok: false, code: "forbidden" });
    expect(await queue.claim(controller, null, 900)).toMatchObject({
      ok: true,
      value: { claimed: false },
    });
    await enqueue("ing-1", "quality_check", "");
    const claimed = await queue.claim(controller, null, 900);
    expect(claimed.ok && claimed.value.task?.kind).toBe("quality_check");
  });

  it("utløpt leie kan tas på nytt, og det gamle håndtaket avvises", async () => {
    await enqueue("ing-1");
    const first = await queue.claim(workerA, null, 900);
    if (!first.ok || !first.value.task) throw new Error("forventet uttak");
    const oldToken = first.value.task.claimToken as string;
    await pool.query("update agent_tasks set lease_expires_at = now() - interval '1 second'");

    const second = await queue.claim(workerB, null, 900);
    if (!second.ok || !second.value.task) throw new Error("forventet nytt uttak");
    expect(second.value.task.id).toBe(first.value.task.id);
    expect(second.value.task.attempts).toBe(2);

    const stale = await queue.complete(workerA, first.value.task.id, oldToken, {
      summary: "for sent",
    });
    expect(stale).toEqual({ ok: false, code: "stale_claim" });
  });

  it("fullføring er idempotent og fjerner håndtak og leie", async () => {
    await enqueue("ing-1");
    const claimed = await queue.claim(workerA, ["fill_gap"], 900);
    if (!claimed.ok || !claimed.value.task) throw new Error("forventet uttak");
    const { id, claimToken } = claimed.value.task;
    const done = await queue.complete(workerA, id, claimToken as string, {
      summary: "Pris funnet.",
    });
    expect(done).toMatchObject({
      ok: true,
      value: { alreadyRecorded: false, task: { status: "done" } },
    });
    const again = await queue.complete(workerA, id, claimToken as string, {
      summary: "Pris funnet.",
    });
    expect(again).toMatchObject({ ok: true, value: { alreadyRecorded: true } });
    if (done.ok) {
      expect(done.value.task.claimToken).toBeNull();
      expect(done.value.task.leaseExpiresAt).toBeNull();
    }
    // Gjenstanden er ledig for en ny oppgave når den forrige er ferdig.
    expect((await enqueue("ing-1")).created).toBe(true);
  });

  it("could_not_complete teller forsøk og blokkerer etter maks; blocked gir avklaringsstatus", async () => {
    await enqueue("ing-1");
    await pool.query("update agent_tasks set max_attempts = 2");
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const claimed = await queue.claim(workerA, null, 900);
      if (!claimed.ok || !claimed.value.task) throw new Error("forventet uttak");
      const released = await queue.release(
        workerA,
        claimed.value.task.id,
        claimed.value.task.claimToken as string,
        "could_not_complete",
        `forsøk ${attempt}`,
      );
      expect(released).toMatchObject({
        ok: true,
        value: { status: attempt < 2 ? "pending" : "blocked", lastNote: `forsøk ${attempt}` },
      });
    }
    expect(await queue.claim(workerA, null, 900)).toMatchObject({
      ok: true,
      value: { claimed: false },
    });

    await enqueue("ing-2");
    const claimed = await queue.claim(workerB, null, 900);
    if (!claimed.ok || !claimed.value.task) throw new Error("forventet uttak");
    const blocked = await queue.release(
      workerB,
      claimed.value.task.id,
      claimed.value.task.claimToken as string,
      "blocked",
      "Trenger avklaring om kildedyr.",
    );
    expect(blocked).toMatchObject({
      ok: true,
      value: { status: "blocked", blockedReason: "needs_clarification" },
    });
  });

  it("et uttak som går ut uten levering etter siste forsøk blokkeres i stedet for å gå i ring", async () => {
    await enqueue("ing-1");
    await pool.query("update agent_tasks set max_attempts = 2");
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const claimed = await queue.claim(workerA, null, 900);
      expect(claimed).toMatchObject({
        ok: true,
        value: { claimed: true, task: { attempts: attempt } },
      });
      await pool.query("update agent_tasks set lease_expires_at = now() - interval '1 second'");
    }
    expect(await queue.claim(workerB, null, 900)).toMatchObject({
      ok: true,
      value: { claimed: false },
    });
    const { rows } = await pool.query<{
      status: string;
      blocked_reason: string;
      claim_token: string | null;
    }>("select status, blocked_reason, claim_token from agent_tasks");
    expect(rows).toEqual([
      { status: "blocked", blocked_reason: "max_attempts", claim_token: null },
    ]);
    const events = await pool.query<{ action: string }>(
      "select action from agent_task_events where action = 'expire'",
    );
    expect(events.rows).toHaveLength(1);
  });

  it("out_of_time etter siste forsøk blokkerer også", async () => {
    await enqueue("ing-1");
    await pool.query("update agent_tasks set max_attempts = 1");
    const claimed = await queue.claim(workerA, null, 900);
    if (!claimed.ok || !claimed.value.task) throw new Error("forventet uttak");
    const released = await queue.release(
      workerA,
      claimed.value.task.id,
      claimed.value.task.claimToken as string,
      "out_of_time",
      "Rakk det ikke.",
    );
    expect(released).toMatchObject({
      ok: true,
      value: { status: "blocked", blockedReason: "max_attempts" },
    });
  });

  it("not_attempted gir forsøket tilbake, også på siste forsøk, og legger oppgaven bakerst", async () => {
    await enqueue("ing-1");
    await enqueue("ing-2");
    await pool.query("update agent_tasks set max_attempts = 1");
    const first = await queue.claim(workerA, null, 900);
    if (!first.ok || !first.value.task) throw new Error("forventet uttak");
    expect(first.value.task.subjectId).toBe("ing-1");
    expect(
      await queue.release(
        workerA,
        first.value.task.id,
        first.value.task.claimToken as string,
        "not_attempted",
        "Venter på ny prisregel.",
      ),
    ).toMatchObject({ ok: true, value: { status: "pending", attempts: 0, blockedReason: null } });
    expect(await queue.claim(workerA, null, 900)).toMatchObject({
      value: { task: { subjectId: "ing-2" } },
    });
    expect(await queue.claim(workerA, null, 900)).toMatchObject({
      value: { task: { subjectId: "ing-1", attempts: 1 } },
    });
  });

  it("uttak kan avgrenses til type hull, uten å gi en rolle nye oppgaver", async () => {
    await enqueue("ing-1", "fill_gap", "price");
    await enqueue("ing-2", "fill_gap", "nutrition");
    await enqueue("ing-3", "quality_check", "price");
    expect(await queue.claim(workerA, ["fill_gap"], 900, ["nutrition"])).toMatchObject({
      value: { claimed: true, task: { subjectId: "ing-2" } },
    });
    expect(await queue.claim(workerA, null, 900, ["nutrition"])).toMatchObject({
      value: { claimed: false },
    });
    expect(await queue.claim(controller, null, 900, ["price"])).toMatchObject({
      value: { task: { subjectId: "ing-3" } },
    });
    expect(await queue.claim(controller, null, 900, ["price"])).toMatchObject({
      value: { claimed: false },
    });
  });

  it("en annen nøkkel kan ikke levere eller forlenge andres oppgave", async () => {
    await enqueue("ing-1");
    const claimed = await queue.claim(workerA, null, 900);
    if (!claimed.ok || !claimed.value.task) throw new Error("forventet uttak");
    const { id, claimToken } = claimed.value.task;
    expect(await queue.heartbeat(workerB, id, claimToken as string, 900)).toEqual({
      ok: false,
      code: "stale_claim",
    });
    expect(await queue.complete(workerB, id, claimToken as string, { summary: "x" })).toEqual({
      ok: false,
      code: "stale_claim",
    });
  });

  it("kall mot en ukjent oppgave gir not_found og logges uten fremmednøkkel", async () => {
    const missing = "00000000-0000-4000-8000-000000000000";
    const token = "00000000-0000-4000-8000-000000000001";
    expect(await queue.heartbeat(workerA, missing, token, 900)).toEqual({
      ok: false,
      code: "not_found",
    });
    expect(await queue.release(workerA, missing, token, "out_of_time", null)).toEqual({
      ok: false,
      code: "not_found",
    });
    expect(await queue.complete(workerA, missing, token, { summary: "x" })).toEqual({
      ok: false,
      code: "not_found",
    });
    const { rows } = await pool.query<{ task_id: string | null; detail: { task_id?: string } }>(
      "select task_id, detail from agent_task_events order by id",
    );
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row.task_id).toBeNull();
      expect(row.detail.task_id).toBe(missing);
    }
  });

  it("vellykket forlengelse logges", async () => {
    await enqueue("ing-1");
    const claimed = await queue.claim(workerA, null, 900);
    if (!claimed.ok || !claimed.value.task) throw new Error("forventet uttak");
    const heartbeat = await queue.heartbeat(
      workerA,
      claimed.value.task.id,
      claimed.value.task.claimToken as string,
      600,
    );
    expect(heartbeat.ok).toBe(true);
    const { rows } = await pool.query<{ action: string; outcome: string; task_id: string }>(
      "select action, outcome, task_id from agent_task_events where action = 'heartbeat'",
    );
    expect(rows).toEqual([{ action: "heartbeat", outcome: "ok", task_id: claimed.value.task.id }]);
  });

  it("en oppgave kan opprettes direkte som blokkert, og blokkerer en ledig på samme gjenstand", async () => {
    const blocked = await queue.enqueue({
      kind: "fill_gap",
      subjectType: "ingredient",
      subjectId: "ing-ingefaer",
      subjectDetail: "environment",
      payload: { rejected: { reason: "Krydder." } },
      priority: 20,
      createdBy: "kontroll",
      blocked: { reason: "rejected_by_review", note: "Krydder, trenger avklaring." },
    });
    expect(blocked).toMatchObject({
      created: true,
      task: {
        status: "blocked",
        blockedReason: "rejected_by_review",
        lastNote: "Krydder, trenger avklaring.",
      },
    });
    // En blokkert oppgave tas aldri ut, og en vanlig enqueue gjenbruker den (hullet fylles ikke på nytt).
    expect(await queue.claim(workerA, null, 900)).toMatchObject({
      ok: true,
      value: { claimed: false },
    });
    expect(await enqueue("ing-ingefaer", "fill_gap", "environment")).toMatchObject({
      created: false,
      task: { id: blocked.task.id, status: "blocked" },
    });

    const pending = await enqueue("ing-dill", "fill_gap", "environment");
    const blockedExisting = await queue.enqueue({
      kind: "fill_gap",
      subjectType: "ingredient",
      subjectId: "ing-dill",
      subjectDetail: "environment",
      payload: { rejected: { reason: "Feil." } },
      priority: 20,
      createdBy: "kontroll",
      blocked: { reason: "rejected_by_review", note: "Feil kategori." },
    });
    expect(blockedExisting).toMatchObject({
      created: false,
      task: {
        id: pending.task.id,
        status: "blocked",
        blockedReason: "rejected_by_review",
        payload: { hint: "test", rejected: { reason: "Feil." } },
      },
    });
    const events = await pool.query<{ action: string }>(
      "select action from agent_task_events where task_id = $1 order by id",
      [pending.task.id],
    );
    expect(events.rows.map((row) => row.action)).toEqual(["enqueue", "block"]);
  });

  it("koordinatoren svarer på en blokkert oppgave: ledig igjen med svaret og nullstilte forsøk", async () => {
    const coordinator = await addKey("koordinator", "koordinator");
    await enqueue("ing-1");
    await pool.query("update agent_tasks set max_attempts = 1");
    const claimed = await queue.claim(workerA, null, 900);
    if (!claimed.ok || !claimed.value.task) throw new Error("forventet uttak");
    const { id } = claimed.value.task;
    await queue.release(
      workerA,
      id,
      claimed.value.task.claimToken as string,
      "could_not_complete",
      "Fant ikke noe.",
    );

    for (const key of [workerA, controller, reader]) {
      expect(await queue.answerBlocked(key, id, "Prøv kategorien for krydder.")).toEqual({
        ok: false,
        code: "forbidden",
      });
    }
    expect(await queue.answerBlocked(coordinator, id, "   ")).toEqual({
      ok: false,
      code: "invalid_answer",
    });

    const answered = await queue.answerBlocked(coordinator, id, "Prøv kategorien for krydder.");
    expect(answered).toMatchObject({
      ok: true,
      value: {
        status: "pending",
        blockedReason: null,
        attempts: 0,
        lastNote: "Avklart: Prøv kategorien for krydder.",
        payload: {
          hint: "test",
          clarifications: [
            {
              answer: "Prøv kategorien for krydder.",
              answeredBy: "koordinator",
              blockedReason: "max_attempts",
              blockedNote: "Fant ikke noe.",
              attemptsBefore: 1,
            },
          ],
        },
      },
    });
    expect(await queue.answerBlocked(coordinator, id, "Igjen.")).toEqual({
      ok: false,
      code: "not_blocked",
    });
    const again = await queue.claim(workerB, null, 900);
    expect(again).toMatchObject({ ok: true, value: { claimed: true, task: { id, attempts: 1 } } });
  });

  it("hendelsesloggen er append-only og fylles i samme transaksjon", async () => {
    await enqueue("ing-1");
    await queue.claim(workerA, null, 900);
    const { rows } = await pool.query<{ action: string }>(
      "select action from agent_task_events order by id",
    );
    expect(rows.map((row) => row.action)).toEqual(["enqueue", "claim"]);
    await expect(pool.query("delete from agent_task_events")).rejects.toThrow(/append-only/);
    await expect(pool.query("update agent_task_events set action = 'x'")).rejects.toThrow(
      /append-only/,
    );
  });
});
