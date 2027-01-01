import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_MEAL, type CalendarChange } from "@etisk-mat/domain";
import { z } from "zod";
import { ChangedRows } from "@/lib/meal-calendar/agent-changes";
import { todayInNorway } from "@/lib/meal-calendar/dates";
import { loadPlannedSides } from "@/lib/meal-calendar/server";
import { createMealCalendarStore } from "@/lib/meal-calendar/store";
import { proposeForUser } from "@/lib/menu-proposal/for-user";
import { isFeatureEnabled } from "@/lib/supabase/feature-switch";
import type { AgentCalendar, CalendarRefusal } from "./agent-calendar";

/** Feilkodene fra reglene i databasen (`user_agent_calendar.sql` og kalenderens egne). */
const REFUSALS: Readonly<Record<string, CalendarRefusal>> = {
  "42501": "not_allowed",
  "0A000": "switched_off",
  P0002: "changed",
  "23505": "changed",
  "55000": "fixed",
  // En rett som er registrert som laget, kan ikke tas bort.
  "23503": "fixed",
  "54000": "too_many",
  "42704": "unknown_change",
};

const Changed = ChangedRows.extend({
  id: z.string(),
  version: z.string(),
  repeated: z.boolean(),
});

/**
 * Kalenderen til brukeren bak tilkoblingen, når hen har gitt agenten lov. Klienten går utenom radsikkerheten, så
 * `access` må komme fra det godkjente tokenet. Skriving går bare gjennom databasefunksjonene, som prøver tillatelsen
 * på nytt og finner brukeren selv.
 */
export async function openAgentCalendar(
  client: SupabaseClient,
  access: { userId: string; connectionId: string },
): Promise<AgentCalendar | CalendarRefusal> {
  async function call<T>(name: string, args: object, schema: z.ZodType<T>) {
    const { data, error } = await client.rpc(name, { p_connection: access.connectionId, ...args });
    const refusal = error && REFUSALS[error.code];
    if (refusal) return refusal;
    if (error) throw new Error(`${name} feilet: ${error.message}`);
    return { value: schema.parse(data) };
  }

  const opened = await call("user_agent_calendar_version", {}, z.string());
  if (typeof opened === "string") return opened;
  const store = createMealCalendarStore(client, access.userId);
  return {
    today: todayInNorway(),
    version: opened.value,
    between: store.between,
    settings: store.settings,
    sidesFor: loadPlannedSides,
    propose: async (request, profile) =>
      (await isFeatureEnabled("menu_proposals"))
        ? proposeForUser(request, store, profile)
        : "switched_off",
    async change(version, changes: readonly CalendarChange[]) {
      const done = await call(
        "user_agent_change_calendar",
        {
          p_version: version,
          p_changes: changes.map((change) =>
            change.do === "add" ? { ...change, meal: DEFAULT_MEAL } : change,
          ),
        },
        Changed,
      );
      return typeof done === "string" ? done : done.value;
    },
    async undo(changeId) {
      const undone = await call(
        "user_agent_undo_calendar_change",
        { p_change: changeId },
        z.string(),
      );
      return typeof undone === "string" ? undone : { version: undone.value };
    },
  };
}
