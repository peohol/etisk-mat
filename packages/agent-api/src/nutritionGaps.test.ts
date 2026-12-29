import { describe, expect, it } from "vitest";
import type { AgentTask } from "@etisk-mat/domain";
import { NUTRITION_LENDERS } from "@etisk-mat/matvaretabellen";
import { dispatch } from "./dispatch";
import { fakePorts, TASK } from "./testPorts";
import type { EnqueueInput, GapPort, OpenGap } from "./ports";

const KUNNSKAP = "nokkel-kunnskap-000000000";
const KOORDINATOR = "nokkel-koordinator-000000";
const LESER = "nokkel-les-0000000000000";
const TOKEN = "5d2f0c1a-7b3e-4f6a-9c8d-1e2f3a4b5c6d";

const NUTRITION_GAP: OpenGap = {
  ingredientId: "ing-kjernemelk",
  slug: "kjernemelk",
  name: "Kjernemelk",
  category: "meieri",
  dimension: "nutrition",
};

const FILL_TASK: AgentTask = {
  ...TASK,
  subjectId: "ing-kjernemelk",
  subjectDetail: "nutrition",
  status: "claimed",
  claimToken: TOKEN,
  claimedBy: "k-kun",
  result: null,
  completedAt: null,
};

const LENDER = NUTRITION_LENDERS[0]!;

function nutritionPorts(gaps: OpenGap[] = [NUTRITION_GAP]) {
  const base = fakePorts();
  const fills: Array<Parameters<GapPort["fillGap"]>[0]> = [];
  const enqueued: EnqueueInput[] = [];
  const ports = {
    ...base.ports,
    gaps: {
      listOpenGaps: async () => gaps,
      fillGap: async (input: Parameters<GapPort["fillGap"]>[0]) => {
        fills.push(input);
        return { ok: true as const, stored: 1, summary: "lånt" };
      },
      revertFill: (async () => ({ ok: true as const })) as GapPort["revertFill"],
    },
    queue: {
      ...base.ports.queue,
      get: async (id: string) => (id === FILL_TASK.id ? FILL_TASK : null),
      heartbeat: async () => ({ ok: true as const, value: FILL_TASK }),
      complete: async () => ({
        ok: true as const,
        value: { alreadyRecorded: false, task: FILL_TASK },
      }),
      enqueue: async (input: EnqueueInput) => {
        enqueued.push(input);
        return { created: true, task: { ...TASK, id: "c0ffee00-0000-4000-8000-000000000000" } };
      },
    },
  };
  return { ports, fills, enqueued };
}

describe("fyll hull for næring (datalån) via agent-API-et", () => {
  it("næringshull er fyllbare med mindre koden sier nei", async () => {
    const blocked = { ...NUTRITION_GAP, ingredientId: "ing-x", agentBlockedReason: "Har lån." };
    const { ports } = nutritionPorts([NUTRITION_GAP, blocked]);
    const result = await dispatch(ports, LESER, {
      action: "list_gaps",
      input: { dimension: "nutrition" },
    });
    const gaps = (result as { data: { gaps: Array<{ agentCanFill: boolean; whyNot?: string }> } })
      .data.gaps;
    expect(gaps.map((gap) => [gap.agentCanFill, gap.whyNot])).toEqual([
      [true, undefined],
      [false, "Har lån."],
    ]);
  });

  it("gap_options lister utlånerne med navn, og id-ene er de lovlige valgene", async () => {
    const { ports } = nutritionPorts();
    const result = await dispatch(ports, LESER, {
      action: "gap_options",
      input: { dimension: "nutrition", ingredientName: "Kjernemelk" },
    });
    const data = (
      result as { data: { options: string[]; lenders: Array<{ id: string; name: string }> } }
    ).data;
    expect(data.options.length).toBeGreaterThan(10);
    expect(data.lenders.map((lender) => lender.id)).toEqual(data.options);
    expect(data.lenders.every((lender) => lender.name.length > 0)).toBe(true);
  });

  it("enqueue_gap_tasks tar med næringshull", async () => {
    const { ports, enqueued } = nutritionPorts();
    await dispatch(ports, KOORDINATOR, { action: "enqueue_gap_tasks" });
    expect(enqueued.map((task) => task.subjectDetail)).toEqual(["nutrition"]);
  });

  it("fill_gap lagrer lånet og bestiller kontroll; ukjent utlåner avvises uten skriving", async () => {
    const good = nutritionPorts();
    expect(
      await dispatch(good.ports, KUNNSKAP, {
        action: "fill_gap",
        input: {
          taskId: FILL_TASK.id,
          claimToken: TOKEN,
          lookupKey: LENDER.id,
          match: "proxy",
          rationale: "Nærmeste meieriprodukt med egne tall i Matvaretabellen.",
        },
      }),
    ).toMatchObject({ ok: true, data: { completed: true } });
    expect(good.fills).toEqual([
      expect.objectContaining({
        dimension: "nutrition",
        lookupKey: LENDER.id,
        nutritionMatch: "proxy",
      }),
    ]);
    expect(good.enqueued).toEqual([
      expect.objectContaining({
        kind: "quality_check",
        subjectDetail: "nutrition",
        payload: expect.objectContaining({ match: "proxy", summary: "lånt" }),
      }),
    ]);

    const bad = nutritionPorts();
    expect(
      await dispatch(bad.ports, KUNNSKAP, {
        action: "fill_gap",
        input: {
          taskId: FILL_TASK.id,
          claimToken: TOKEN,
          lookupKey: "Kjernemelk",
          rationale: "Navnet er ikke en utlåner-id.",
        },
      }),
    ).toMatchObject({ code: "invalid_lookup" });
    expect(bad.fills).toEqual([]);
  });

  it("fill_gap krever at agenten sier om matvaren er samme matvare eller en stedfortreder (#683)", async () => {
    const { ports, fills } = nutritionPorts();
    expect(
      await dispatch(ports, KUNNSKAP, {
        action: "fill_gap",
        input: {
          taskId: FILL_TASK.id,
          claimToken: TOKEN,
          lookupKey: "mvt:09.015",
          rationale: "Sirup er det nærmeste i Matvaretabellen.",
        },
      }),
    ).toMatchObject({ ok: false, code: "invalid_input", message: expect.stringMatching(/proxy/) });
    expect(fills).toEqual([]);
  });

  it("fill_gap godtar «mvt:<matvarekode>» for en ny matvare fra Matvaretabellen (ADR 0185)", async () => {
    const { ports, fills } = nutritionPorts();
    expect(
      await dispatch(ports, KUNNSKAP, {
        action: "fill_gap",
        input: {
          taskId: FILL_TASK.id,
          claimToken: TOKEN,
          lookupKey: "mvt:01.329",
          match: "same_food",
          rationale: "Mozzarella finnes ikke i korpuset; hentet fra Matvaretabellen.",
        },
      }),
    ).toMatchObject({ ok: true });
    expect(fills).toEqual([expect.objectContaining({ lookupKey: "mvt:01.329" })]);
    const bad = nutritionPorts();
    expect(
      await dispatch(bad.ports, KUNNSKAP, {
        action: "fill_gap",
        input: {
          taskId: FILL_TASK.id,
          claimToken: TOKEN,
          lookupKey: "mvt:../hemmelig",
          rationale: "Ugyldig matvarekode skal avvises.",
        },
      }),
    ).toMatchObject({ code: "invalid_lookup" });
    expect(bad.fills).toEqual([]);
  });

  it("fill_gap godtar USDA bare når agenten har søkt i Matvaretabellen, og kontrolløren ser søkene (#941)", async () => {
    const usda = (attempts: string[]) => ({
      action: "fill_gap",
      input: {
        taskId: FILL_TASK.id,
        claimToken: TOKEN,
        lookupKey: "fdc:174527",
        match: "same_food",
        rationale: "Tynn, salt cayennesaus, samme type vare som i oppskriften.",
        ...(attempts.length > 0 ? { attempts } : {}),
      },
    });
    const without = nutritionPorts();
    expect(await dispatch(without.ports, KUNNSKAP, usda([]))).toMatchObject({
      code: "invalid_input",
      message: expect.stringMatching(/attempts/),
    });
    expect(without.fills).toEqual([]);

    const attempts = ["Matvaretabellen, «chilisaus»: bare søt chilisaus"];
    const good = nutritionPorts();
    expect(await dispatch(good.ports, KUNNSKAP, usda(attempts))).toMatchObject({ ok: true });
    expect(good.fills).toEqual([expect.objectContaining({ lookupKey: "fdc:174527" })]);
    expect(good.enqueued[0]?.payload).toMatchObject({ lookupKey: "fdc:174527", attempts });
  });

  it("nutrition_candidates søker i USDA når agenten ber om det, og gir nøkkelen til fill_gap (#941)", async () => {
    const { ports } = nutritionPorts();
    const sources: string[] = [];
    const nutritionCandidates: GapPort["nutritionCandidates"] = async (_query, source) => {
      sources.push(source);
      return {
        ok: true,
        candidates: [{ foodId: "174527", foodName: "Sauce, hot", nutrientsPer100g: { kcal: 11 } }],
      };
    };
    const search = (input: Record<string, string>) =>
      dispatch({ ...ports, gaps: { ...ports.gaps, nutritionCandidates } }, KUNNSKAP, {
        action: "nutrition_candidates",
        input: { query: "hot sauce", ...input },
      });
    expect(await search({ source: "usda" })).toMatchObject({
      data: { source: "USDA FoodData Central", candidates: [{ lookupKey: "fdc:174527" }] },
    });
    expect(await search({})).toMatchObject({
      data: { source: "Matvaretabellen", candidates: [{ lookupKey: "mvt:174527" }] },
    });
    expect(sources).toEqual(["usda", "matvaretabellen"]);
  });

  it("nutrition_candidates søker i Matvaretabellen via porten", async () => {
    const { ports } = nutritionPorts();
    const withSearch = {
      ...ports,
      gaps: {
        ...ports.gaps,
        nutritionCandidates: async (query: string) => ({
          ok: true as const,
          candidates: [
            {
              foodId: "01.329",
              foodName: `Ost, ${query}`,
              lenderId: null,
              nutrientsPer100g: { kcal: 280 },
              portions: ["1 dl = 40 g"],
              ediblePercent: 100,
            },
          ],
        }),
      },
    };
    expect(
      await dispatch(withSearch, KUNNSKAP, {
        action: "nutrition_candidates",
        input: { query: "mozzarella" },
      }),
    ).toMatchObject({
      ok: true,
      data: {
        candidates: [
          {
            foodId: "01.329",
            foodName: "Ost, mozzarella",
            lenderId: null,
            nutrientsPer100g: { kcal: 280 },
            portions: ["1 dl = 40 g"],
            ediblePercent: 100,
          },
        ],
      },
    });
    expect(
      await dispatch(ports, KUNNSKAP, { action: "nutrition_candidates", input: { query: "ost" } }),
    ).toMatchObject({ code: "unavailable" });
  });
});
