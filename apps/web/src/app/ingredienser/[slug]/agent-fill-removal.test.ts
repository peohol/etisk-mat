import { describe, expect, it } from "vitest";
import {
  AGENT_FILL_REMOVAL_TEXT,
  agentFillRemovalAnchor,
  decidePriceRemoval,
  executeAgentFillRemoval,
  isRemovableAgentFillDimension,
  removalReason,
} from "./agent-fill-removal";

describe("agent-fill-removal", () => {
  it("godtar bare kjente områder, aldri arvede objektnøkler", () => {
    expect(isRemovableAgentFillDimension("environment")).toBe(true);
    expect(isRemovableAgentFillDimension("price")).toBe(true);
    expect(isRemovableAgentFillDimension("welfare")).toBe(false);
    expect(isRemovableAgentFillDimension("constructor")).toBe(false);
    expect(isRemovableAgentFillDimension("__proto__")).toBe(false);
  });

  it("har tekst og anker for hvert område", () => {
    for (const dimension of ["environment", "price"] as const) {
      expect(AGENT_FILL_REMOVAL_TEXT[dimension].button.length).toBeGreaterThan(0);
      expect(agentFillRemovalAnchor(dimension)).toBe(`automatisk-${dimension}`);
    }
  });

  describe("decidePriceRemoval", () => {
    const never = async () => {
      throw new Error("skal ikke leses");
    };

    it("trekker tilbake bare versjonen redaktøren så, når den er agentens", async () => {
      expect(
        await decidePriceRemoval({
          current: { id: "v2", origin: "agent" },
          expectedId: "v2",
          expectedRetracted: never,
        }),
      ).toBe("retract");
    });

    it("rører ikke en pris et menneske la inn", async () => {
      expect(
        await decidePriceRemoval({
          current: { id: "v2", origin: "import" },
          expectedId: "v2",
          expectedRetracted: never,
        }),
      ).toBe("not_agent");
    });

    it("et nytt trykk etter tilbaketrekking trekker ikke tilbake den eldre agentprisen", async () => {
      expect(
        await decidePriceRemoval({
          current: { id: "v1", origin: "agent" },
          expectedId: "v2",
          expectedRetracted: async () => true,
        }),
      ).toBe("already_removed");
      expect(
        await decidePriceRemoval({
          current: undefined,
          expectedId: "v2",
          expectedRetracted: async () => true,
        }),
      ).toBe("already_removed");
    });

    it("en nyere versjon mens siden var åpen gir beskjed om å laste på nytt", async () => {
      expect(
        await decidePriceRemoval({
          current: { id: "v3", origin: "agent" },
          expectedId: "v2",
          expectedRetracted: async () => false,
        }),
      ).toBe("changed");
      expect(
        await decidePriceRemoval({
          current: { id: "v3", origin: "agent" },
          expectedId: "finnes-ikke",
          expectedRetracted: async () => null,
        }),
      ).toBe("changed");
    });
  });

  describe("executeAgentFillRemoval", () => {
    function spies(cancelOk = true) {
      const calls: string[] = [];
      return {
        calls,
        cancel: async () => {
          calls.push("cancel");
          return cancelOk;
        },
        apply: async () => {
          calls.push("apply");
        },
      };
    }

    it("en avvist fjerning (f.eks. endret pris) avbryter ingen kontroll", async () => {
      const { calls, cancel } = spies();
      const result = await executeAgentFillRemoval(
        { kind: "refused", error: "Prisen er endret." },
        cancel,
      );
      expect(result).toEqual({ ok: false, error: "Prisen er endret." });
      expect(calls).toEqual([]);
    });

    it("allerede fjernet: ok uten å avbryte noe", async () => {
      const { calls, cancel } = spies();
      expect(await executeAgentFillRemoval({ kind: "nothing_to_do" }, cancel)).toEqual({
        ok: true,
      });
      expect(calls).toEqual([]);
    });

    it("avbryter kontrollen før verdien fjernes", async () => {
      const { calls, cancel, apply } = spies();
      expect(
        await executeAgentFillRemoval({ kind: "remove", lookupKey: null, apply }, cancel),
      ).toEqual({
        ok: true,
      });
      expect(calls).toEqual(["cancel", "apply"]);
    });

    it("fjerner ingenting når avbrytingen feiler", async () => {
      const { calls, cancel, apply } = spies(false);
      const result = await executeAgentFillRemoval(
        { kind: "remove", lookupKey: null, apply },
        cancel,
      );
      expect(result.ok).toBe(false);
      expect(calls).toEqual(["cancel"]);
    });
  });

  it("grunnen til neste forsøk har med kommentaren, eller sier at den mangler", () => {
    expect(removalReason("  gjelder ost, ikke fløte ")).toBe(
      "Fjernet av redaktør: gjelder ost, ikke fløte",
    );
    expect(removalReason(undefined)).toContain("uten kommentar");
    expect(removalReason("   ")).toContain("uten kommentar");
  });
});
