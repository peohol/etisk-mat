import "server-only";
import { Uuid, type IsoDate } from "@etisk-mat/domain";
import { z } from "zod";
import { ChangedRows } from "./agent-changes";
import { relativeDay, todayInNorway } from "./dates";
import { calendarSession } from "./server";

/** En endring en KI-assistent har gjort. */
export interface RecentAgentChange {
  id: string;
  /** «ChatGPT endret kalenderen i dag kl. 18.40». */
  heading: string;
  rows: ChangedRows;
}

const CHANGES = "agent_calendar_changes";
/** Så lenge står en endring øverst i kalenderen. Etterpå er den en del av planen. */
const SHOWN_MS = 24 * 60 * 60 * 1000;
const MAX_SHOWN = 3;
const CLOCK = new Intl.DateTimeFormat("nb-NO", { timeStyle: "short", timeZone: "Europe/Oslo" });

const Row = ChangedRows.extend({ id: Uuid, agent_name: z.string(), created_at: z.string() });

/** Det KI-assistentene har endret det siste døgnet, sist gjort først. Tom når det ikke kan hentes. */
export async function loadRecentAgentChanges(today: IsoDate): Promise<RecentAgentChange[]> {
  try {
    const session = await calendarSession();
    if (!session) return [];
    const { data, error } = await session.client
      .from(CHANGES)
      .select("id, agent_name, created_at, before, after")
      .eq("user_id", session.userId)
      .is("undone_at", null)
      .gte("created_at", new Date(Date.now() - SHOWN_MS).toISOString())
      .order("created_at", { ascending: false })
      .limit(MAX_SHOWN);
    if (error) throw new Error(error.message);
    return Row.array()
      .parse(data)
      .map(({ id, agent_name, created_at, ...rows }) => {
        const at = new Date(created_at);
        return {
          id,
          heading: `${agent_name} endret kalenderen ${relativeDay(todayInNorway(at), today)} kl. ${CLOCK.format(at)}`,
          rows,
        };
      });
  } catch (error) {
    console.error("Endringene fra KI-assistenter kunne ikke hentes:", error);
    return [];
  }
}

/** False når noe av det er endret, låst eller laget siden. Da er ingenting angret. */
export async function undoAgentChange(changeId: string): Promise<boolean> {
  const session = await calendarSession();
  if (!session) throw new Error("Ingen er logget inn.");
  const { error } = await session.client.rpc("undo_agent_calendar_change", { p_change: changeId });
  if (!error) return true;
  if (["P0002", "55000", "23503", "23505", "42704"].includes(error.code)) return false;
  throw new Error(`Angring av en endring feilet: ${error.message}`);
}
