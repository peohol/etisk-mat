import { describe, expect, it } from "vitest";
import { checkRecipeDecision } from "./recipe-decision-override";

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
});
