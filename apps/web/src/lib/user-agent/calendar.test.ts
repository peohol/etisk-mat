import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const isFeatureEnabled = vi.fn(async () => true);
const proposeForUser = vi.fn();
vi.mock("@/lib/supabase/feature-switch", () => ({ isFeatureEnabled }));
vi.mock("@/lib/menu-proposal/for-user", () => ({ proposeForUser }));
vi.mock("@/lib/meal-calendar/server", () => ({ loadPlannedSides: vi.fn() }));

const { openAgentCalendar } = await import("./calendar");

const ACCESS = { userId: "anne", connectionId: "tilkobling" };
const rpc = vi.fn();
const client = { rpc, from: vi.fn() } as unknown as SupabaseClient;
const answer = (data: unknown) => ({ data, error: null });
const refusal = (code: string) => ({ data: null, error: { code, message: "hemmelig" } });

async function open() {
  rpc.mockResolvedValueOnce(answer("v1"));
  const calendar = await openAgentCalendar(client, ACCESS);
  if (typeof calendar === "string") throw new Error(calendar);
  return calendar;
}

describe("kalenderen til KI-agenten", () => {
  beforeEach(() => vi.clearAllMocks());

  it("åpnes ikke uten brukerens ja, eller når den er slått av", async () => {
    for (const [code, expected] of [
      ["42501", "not_allowed"],
      ["0A000", "switched_off"],
    ] as const) {
      rpc.mockResolvedValueOnce(refusal(code));
      expect(await openAgentCalendar(client, ACCESS)).toBe(expected);
    }
    // En ukjent feil er aldri et nei eller et ja.
    rpc.mockResolvedValueOnce(refusal("08006"));
    await expect(openAgentCalendar(client, ACCESS)).rejects.toThrow();
  });

  it("endrer bare gjennom databasen, med tilkoblingen og merket agenten så", async () => {
    const calendar = await open();
    const rows = { planned_on: "2027-01-05", recipe_id: "r", locked: false, leftovers_of: null };
    rpc.mockResolvedValueOnce(
      answer({ id: "e", version: "v2", repeated: false, before: {}, after: { x: rows } }),
    );
    const change = { do: "add", date: "2027-01-05", recipeId: "r" } as const;
    expect(await calendar.change("v0", [change])).toMatchObject({ id: "e", version: "v2" });
    expect(rpc).toHaveBeenLastCalledWith("user_agent_change_calendar", {
      p_connection: "tilkobling",
      p_version: "v0",
      p_changes: [{ ...change, meal: "middag" }],
    });
    for (const [code, expected] of [
      ["P0002", "changed"],
      ["55000", "fixed"],
      ["23503", "fixed"],
      ["54000", "too_many"],
      ["42501", "not_allowed"],
    ] as const) {
      rpc.mockResolvedValueOnce(refusal(code));
      expect(await calendar.change("v0", [change])).toBe(expected);
    }
    rpc.mockResolvedValueOnce(refusal("42704"));
    expect(await calendar.undo("annen")).toBe("unknown_change");
    expect(client.from).not.toHaveBeenCalled();
  });

  it("foreslår ikke middager når forslagene er slått av", async () => {
    isFeatureEnabled.mockResolvedValueOnce(false);
    const calendar = await open();
    expect(await calendar.propose({} as never, {} as never)).toBe("switched_off");
    expect(proposeForUser).not.toHaveBeenCalled();
  });
});
