import { describe, expect, it } from "vitest";
import { checkRecipeDecision as check } from "./recipe-decision-override";

const checkRecipeDecision = (
  input: Omit<Parameters<typeof check>[0], "hasServingRole"> & { hasServingRole?: boolean },
) => check({ hasServingRole: true, ...input });

describe("redaktørens beslutning om en oppskrift (ADR 0189)", () => {
  it("godtar forkasting uten markør", () => {
    expect(
      checkRecipeDecision({ decision: "rejected", overrideRequested: false, openBlockerCount: 2 }),
    ).toEqual({ ok: true, marker: "" });
  });

  it("avviser vanlig godkjenning, også med åpne blokkere", () => {
    for (const openBlockerCount of [0, 3]) {
      expect(
        checkRecipeDecision({ decision: "approved", overrideRequested: false, openBlockerCount }),
      ).toEqual({ ok: false, status: "approval_retired" });
    }
  });

  it("godtar eksplisitt overstyring og fører den i notatet", () => {
    expect(
      checkRecipeDecision({ decision: "approved", overrideRequested: true, openBlockerCount: 1 }),
    ).toEqual({ ok: true, marker: "[Overstyrte 1 uløst blokker ved publisering]" });
    expect(
      checkRecipeDecision({ decision: "approved", overrideRequested: true, openBlockerCount: 0 }),
    ).toEqual({ ok: true, marker: "[Overstyrte publiseringskontrollen]" });
  });

  it("lar ikke overstyring publisere en oppskrift uten serveringsrolle (#825)", () => {
    const input = { overrideRequested: true, openBlockerCount: 0, hasServingRole: false };
    expect(checkRecipeDecision({ decision: "approved", ...input })).toEqual({
      ok: false,
      status: "missing_serving_role",
    });
    expect(checkRecipeDecision({ decision: "rejected", ...input }).ok).toBe(true);
  });
});
