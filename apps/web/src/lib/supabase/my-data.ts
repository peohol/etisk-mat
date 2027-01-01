import type { SupabaseClient } from "@supabase/supabase-js";
import type { UserOwnedTable } from "./user-owned-tables";

interface ExportedTable {
  /** Overskriften i fila. */
  title: string;
  /** Sammen med brukeren en unik nøkkel, så sidene aldri overlapper eller hopper over noe. */
  orderBy: readonly string[];
}

/**
 * Det brukeren får med når hen laster ned dataene sine. Null er tilgangsnøkler og engangskoder, som aldri skal ut av
 * databasen. En ny tabell må få en linje her før koden bygger.
 */
const EXPORTED: Readonly<Record<UserOwnedTable, ExportedTable | null>> = {
  user_preferences: { title: "Preferanser", orderBy: [] },
  favorites: { title: "Favoritter", orderBy: ["id"] },
  user_ratings: { title: "Stjerner", orderBy: ["id"] },
  planned_dishes: { title: "Planlagte retter", orderBy: ["id"] },
  preparations: { title: "Laget", orderBy: ["id"] },
  leftover_uses: { title: "Rester", orderBy: ["id"] },
  dish_feedback: { title: "Notater etter matlaging", orderBy: ["preparation_id"] },
  dish_blocks: { title: "Ikke foreslå igjen", orderBy: ["recipe_id"] },
  meal_calendar_settings: { title: "Valg for kalenderen", orderBy: [] },
  agent_calendar_changes: { title: "Endret av KI-assistenter", orderBy: ["id"] },
  shopping_purchases: {
    title: "Krysset av på handlelista",
    orderBy: ["planned_dish_id", "ingredient_id"],
  },
  shopping_items: { title: "Egne varer på handlelista", orderBy: ["id"] },
  shopping_lists: { title: "Tidligere handleliste", orderBy: [] },
  user_agent_connections: null,
  user_agent_tokens: null,
  qr_login_requests: null,
};

/** Databasen gir aldri flere rader enn dette om gangen. */
export const PAGE_SIZE = 1000;

async function allRows(
  client: SupabaseClient,
  userId: string,
  table: string,
  { orderBy }: ExportedTable,
): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  for (;;) {
    const query = orderBy.reduce(
      (ordered, column) => ordered.order(column),
      client.from(table).select("*").eq("user_id", userId),
    );
    const { data, error } = await query.range(rows.length, rows.length + PAGE_SIZE - 1);
    if (error) throw new Error(`Henting av ${table} feilet: ${error.message}`);
    rows.push(...data.map(({ user_id: _, ...row }) => row));
    if (data.length < PAGE_SIZE) return rows;
  }
}

/** Alt brukeren har lagret, tabell for tabell. Feiler én, får brukeren ikke en fil som ser hel ut. */
export async function loadMyData(
  client: SupabaseClient,
  userId: string,
): Promise<Record<string, Record<string, unknown>[]>> {
  const parts = Object.entries(EXPORTED).map(async ([table, exported]) =>
    exported ? [[exported.title, await allRows(client, userId, table, exported)] as const] : [],
  );
  return Object.fromEntries((await Promise.all(parts)).flat());
}
