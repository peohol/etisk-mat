import { afterEach, describe, expect, it } from "vitest";
import { getLiveIngredientDetail, getLiveIngredients } from "./live-ingredients";

describe("getLiveIngredients", () => {
  const originalUrl = process.env.SUPABASE_URL;
  const originalKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  afterEach(() => {
    restore("SUPABASE_URL", originalUrl);
    restore("SUPABASE_SERVICE_ROLE_KEY", originalKey);
  });

  it("returnerer not_configured når Supabase-miljøvariablene mangler", async () => {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const result = await getLiveIngredients();
    expect(result.status).toBe("not_configured");
  });

  it("getLiveIngredientDetail returnerer not_configured uten miljøvariabler", async () => {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const result = await getLiveIngredientDetail("havregryn");
    expect(result.status).toBe("not_configured");
  });
});

function restore(key: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[key];
  } else {
    process.env[key] = value;
  }
}
