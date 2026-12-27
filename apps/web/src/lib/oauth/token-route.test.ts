import { expect, it, vi } from "vitest";
import { userOAuth } from "@/lib/user-agent/oauth";
import type { OAuthGrantStore } from "./server";
import { tokenRoute } from "./token-route";

vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({}) }));

const refreshWith = async (refresh: OAuthGrantStore["refresh"]) => {
  const route = tokenRoute(
    userOAuth,
    () => ({ refresh, exchangeCode: async () => false }),
    () => "hemmelig",
  );
  const response = await route(
    new Request("https://www.etiskmat.no/api/bruker/oauth/token", {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: "gammelt",
        client_id: "https://chatgpt.com/oauth/abc/client.json",
      }),
    }),
  );
  return { status: response.status, body: await response.json() };
};

it("skiller et avslag fra en feil, så klienten ikke glemmer en tilkobling som fortsatt gjelder", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  expect(await refreshWith(async () => false)).toMatchObject({
    status: 400,
    body: { error: "invalid_grant" },
  });
  expect(
    await refreshWith(async () => {
      throw new Error("slått av");
    }),
  ).toEqual({ status: 503, body: { error: "server_error" } });
});
