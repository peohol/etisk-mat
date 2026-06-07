import { describe, expect, it } from "vitest";
import {
  DEFAULT_PRODUCTION_POLICY,
  FIXTURE_POLICY,
  idMeetsPolicy,
} from "./policy";

const UUID = "550e8400-e29b-41d4-a716-446655440000";

describe("idMeetsPolicy", () => {
  it("godtar UUID uansett policy", () => {
    expect(idMeetsPolicy(UUID, DEFAULT_PRODUCTION_POLICY)).toBe(true);
    expect(idMeetsPolicy(UUID, FIXTURE_POLICY)).toBe(true);
  });

  it("avviser lesbar fixture-id under produksjonspolicy", () => {
    expect(idMeetsPolicy("ing-rapsolje", DEFAULT_PRODUCTION_POLICY)).toBe(false);
  });

  it("godtar lesbar fixture-id under fixture-policy", () => {
    expect(idMeetsPolicy("ing-rapsolje", FIXTURE_POLICY)).toBe(true);
  });

  it("avviser ugyldig id selv under fixture-policy", () => {
    expect(idMeetsPolicy("Ugyldig ID", FIXTURE_POLICY)).toBe(false);
  });
});
