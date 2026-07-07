import { describe, expect, it } from "vitest";
import { evaluateLiveProjectionGuard, type LiveProjectionEnv } from "./liveProjection";

const DEV_ENV: LiveProjectionEnv = {
  SUPABASE_URL: "https://dev-projekt.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  ALLOW_LIVE_PROJECTION: "true",
};

describe("evaluateLiveProjectionGuard", () => {
  it("skriver når opt-in + URL + service-nøkkel er på plass", () => {
    const decision = evaluateLiveProjectionGuard(DEV_ENV);
    expect(decision.mode).toBe("write");
    expect(decision.targetHost).toBe("dev-projekt.supabase.co");
  });

  it("blokkerer uten opt-in (ALLOW_LIVE_PROJECTION ikke satt)", () => {
    const decision = evaluateLiveProjectionGuard({ ...DEV_ENV, ALLOW_LIVE_PROJECTION: undefined });
    expect(decision.mode).toBe("blocked");
  });

  it("blokkerer når kill-switch er på", () => {
    const decision = evaluateLiveProjectionGuard({ ...DEV_ENV, DISABLE_LIVE_PROJECTION: "true" });
    expect(decision.mode).toBe("blocked");
    expect(decision.reasons.join(" ")).toMatch(/slått av/i);
  });

  it("blokkerer uten Supabase-URL", () => {
    const decision = evaluateLiveProjectionGuard({
      ...DEV_ENV,
      SUPABASE_URL: undefined,
      NEXT_PUBLIC_SUPABASE_URL: undefined,
    });
    expect(decision.mode).toBe("blocked");
  });

  it("blokkerer uten service-role-nøkkel", () => {
    const decision = evaluateLiveProjectionGuard({ ...DEV_ENV, SUPABASE_SERVICE_ROLE_KEY: undefined });
    expect(decision.mode).toBe("blocked");
  });

  it("arver dev-seed-vakten, men blokkeres IKKE av NODE_ENV=production i miljøet", () => {
    // Web-runtime (Next) tvinger NODE_ENV=production på alle deploys. Vakten skal likevel tillate
    // skriving når opt-in-en (scoped til ikke-produksjon av repo-eier) er satt – NODE_ENV sendes
    // bevisst ikke inn (ADR 0170). Vi setter den i process.env for å bevise at den ignoreres.
    const original = process.env.NODE_ENV;
    try {
      (process.env as Record<string, string>).NODE_ENV = "production";
      const decision = evaluateLiveProjectionGuard(DEV_ENV);
      expect(decision.mode).toBe("write");
    } finally {
      if (original === undefined) delete (process.env as Record<string, string>).NODE_ENV;
      else (process.env as Record<string, string>).NODE_ENV = original;
    }
  });
});
