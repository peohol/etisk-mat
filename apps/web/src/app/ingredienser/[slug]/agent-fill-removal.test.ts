import { describe, expect, it } from "vitest";
import {
  AGENT_FILL_REMOVAL_TEXT,
  agentFillRemovalAnchor,
  isRemovableAgentFillDimension,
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
});
