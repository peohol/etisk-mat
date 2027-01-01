import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { loadMyData, PAGE_SIZE } from "./my-data";

const ANNE = "00000000-0000-4000-8000-00000000000a";

/** Databasen med `total` egne varer, og én rad i resten av tabellene. */
function database(total: number, status = 200) {
  const requests: URL[] = [];
  const client = createClient("http://database.test", "nokkel", {
    global: {
      fetch: async (input) => {
        const url = new URL(String(input));
        requests.push(url);
        const offset = Number(url.searchParams.get("offset"));
        const limit = Number(url.searchParams.get("limit"));
        const rows = url.pathname.endsWith("/shopping_items") ? total : 1;
        const page = Array.from(
          { length: Math.max(Math.min(limit, rows - offset), 0) },
          (_, i) => ({
            user_id: ANNE,
            nr: offset + i,
          }),
        );
        return new Response(JSON.stringify(status === 200 ? page : { message: "nede" }), {
          status,
        });
      },
    },
  });
  return { client, requests };
}

describe("dataene brukeren laster ned", () => {
  it("henter bare brukerens egne rader, og aldri tilgangsnøkler", async () => {
    const { client, requests } = database(1);
    const data = await loadMyData(client, ANNE);
    expect(data["Planlagte retter"]).toEqual([{ nr: 0 }]);
    for (const url of requests) {
      expect(url.searchParams.get("user_id")).toBe(`eq.${ANNE}`);
      expect(url.pathname).not.toMatch(/token|user_agent|qr/);
    }
  });

  it("får med alt når det er mer enn én side", async () => {
    const { client } = database(PAGE_SIZE * 2 + 5);
    const items = (await loadMyData(client, ANNE))["Egne varer på handlelista"]!;
    expect(new Set(items.map(({ nr }) => nr)).size).toBe(PAGE_SIZE * 2 + 5);
  });

  it("gir ingen fil når noe mangler", async () => {
    await expect(loadMyData(database(1, 500).client, ANNE)).rejects.toThrow("feilet");
  });
});
