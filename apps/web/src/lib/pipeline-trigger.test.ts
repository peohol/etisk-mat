import { describe, expect, it, vi } from "vitest";
import { triggerPipelineRun } from "./pipeline-trigger";

describe("triggerPipelineRun (ADR 0155: hendelse-trigget agent-kjøring, best-effort)", () => {
  it("er en stille no-op uten konfigurert trigger-URL", async () => {
    const fetchImpl = vi.fn();
    const result = await triggerPipelineRun("test", { env: {}, fetchImpl });
    expect(result.outcome).toBe("skipped");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("POST-er til trigger-URL-en med bearer-token og begrunnelse", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true });
    const result = await triggerPipelineRun("Ny oppskrift i innboksen (sub-1)", {
      env: {
        ROUTINE_TRIGGER_URL: "https://example.com/routine/trigger",
        ROUTINE_TRIGGER_TOKEN: "hemmelig",
      },
      fetchImpl,
    });
    expect(result.outcome).toBe("sent");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://example.com/routine/trigger");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.authorization).toBe("Bearer hemmelig");
    // Påkrevde headere for det eksperimentelle Routine-`/fire`-endepunktet (ellers HTTP 400).
    expect(headers["anthropic-beta"]).toBe("experimental-cc-routine-2026-04-01");
    expect(headers["anthropic-version"]).toBe("2023-06-01");
    // Begrunnelsen sendes som `text` (feltet `/fire` faktisk leser), ikke `reason`.
    expect(JSON.parse(String(init.body))).toEqual({ text: "Ny oppskrift i innboksen (sub-1)" });
  });

  it("lar anthropic-beta-headeren overstyres via miljøet (framtidssikring)", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true });
    await triggerPipelineRun("test", {
      env: {
        ROUTINE_TRIGGER_URL: "https://example.com/t",
        ROUTINE_TRIGGER_BETA: "experimental-cc-routine-2027-01-01",
      },
      fetchImpl,
    });
    const [, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>)["anthropic-beta"]).toBe(
      "experimental-cc-routine-2027-01-01",
    );
  });

  it("utelater authorization-headeren når token ikke er satt", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true });
    await triggerPipelineRun("test", {
      env: { ROUTINE_TRIGGER_URL: "https://example.com/t" },
      fetchImpl,
    });
    const [, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(init.headers as Record<string, string>).not.toHaveProperty("authorization");
  });

  it("kaster ALDRI: nettverksfeil og ikke-2xx rapporteres som failed", async () => {
    const failing = vi.fn().mockRejectedValue(new Error("nett nede"));
    await expect(
      triggerPipelineRun("test", { env: { ROUTINE_TRIGGER_URL: "https://x" }, fetchImpl: failing }),
    ).resolves.toEqual({ outcome: "failed" });

    const non2xx = vi.fn().mockResolvedValue({ ok: false, status: 500 });
    await expect(
      triggerPipelineRun("test", { env: { ROUTINE_TRIGGER_URL: "https://x" }, fetchImpl: non2xx }),
    ).resolves.toEqual({ outcome: "failed" });
  });
});
