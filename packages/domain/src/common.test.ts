import { describe, expect, it } from "vitest";
import { Id, Uuid, isFixtureId, isUuid } from "./common";

const UUID = "550e8400-e29b-41d4-a716-446655440000";

describe("ID-strategi", () => {
  it("Uuid godtar en gyldig UUID og avviser lesbar fixture-id", () => {
    expect(Uuid.safeParse(UUID).success).toBe(true);
    expect(Uuid.safeParse("ing-rapsolje").success).toBe(false);
  });

  it("Id (bred) godtar både UUID og lesbar fixture-id (bakoverkompatibel)", () => {
    expect(Id.safeParse(UUID).success).toBe(true);
    expect(Id.safeParse("ing-rapsolje").success).toBe(true);
  });

  it("isUuid skiller UUID fra fixture-id", () => {
    expect(isUuid(UUID)).toBe(true);
    expect(isUuid("ing-rapsolje")).toBe(false);
  });

  it("isFixtureId gjenkjenner lesbare id-er, men ikke UUID-er eller ugyldige strenger", () => {
    expect(isFixtureId("recipe-eggerore-gulrot")).toBe(true);
    expect(isFixtureId("src-rec-1")).toBe(true);
    expect(isFixtureId(UUID)).toBe(false);
    expect(isFixtureId("Ugyldig ID")).toBe(false);
  });
});
