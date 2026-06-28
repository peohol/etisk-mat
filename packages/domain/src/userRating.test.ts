import { describe, expect, it } from "vitest";
import {
  UserRating,
  aggregateUserRatings,
  dedupeUserRatings,
  upsertUserRating,
  userRatingStats,
} from "./userRating";

function rating(
  overrides: Partial<UserRating> & Pick<UserRating, "id" | "userId" | "stars">,
): UserRating {
  return UserRating.parse({
    recipeId: "recipe-1",
    createdAt: "2026-06-01T00:00:00.000Z",
    updatedAt: "2026-06-01T00:00:00.000Z",
    ...overrides,
  });
}

describe("UserRating-skjema", () => {
  it("godtar 1–5 stjerner (heltall) og avviser utenfor", () => {
    expect(() => rating({ id: "r1", userId: "u1", stars: 1 })).not.toThrow();
    expect(() => rating({ id: "r2", userId: "u1", stars: 5 })).not.toThrow();
    expect(() => rating({ id: "r3", userId: "u1", stars: 0 })).toThrow();
    expect(() => rating({ id: "r4", userId: "u1", stars: 6 })).toThrow();
    expect(() => rating({ id: "r5", userId: "u1", stars: 3.5 })).toThrow();
  });
});

describe("upsertUserRating (én vurdering per bruker, ny erstatter gammel)", () => {
  it("erstatter brukerens forrige vurdering på samme oppskrift", () => {
    const first = rating({ id: "r1", userId: "u1", stars: 2 });
    const updated = rating({
      id: "r2",
      userId: "u1",
      stars: 5,
      updatedAt: "2026-06-02T00:00:00.000Z",
    });
    const result = upsertUserRating([first], updated);
    expect(result).toHaveLength(1);
    expect(result[0]!.stars).toBe(5);
  });

  it("rører ikke andre brukeres eller andre oppskrifters vurderinger", () => {
    const a = rating({ id: "r1", userId: "u1", stars: 3 });
    const b = rating({ id: "r2", userId: "u2", stars: 4 });
    const c = rating({ id: "r3", userId: "u1", stars: 2, recipeId: "recipe-2" });
    const updated = rating({ id: "r4", userId: "u1", stars: 5 });
    const result = upsertUserRating([a, b, c], updated);
    expect(result).toHaveLength(3);
    expect(result.find((r) => r.userId === "u2")!.stars).toBe(4);
    expect(result.find((r) => r.recipeId === "recipe-2")!.stars).toBe(2);
    expect(result.find((r) => r.userId === "u1" && r.recipeId === "recipe-1")!.stars).toBe(5);
  });
});

describe("aggregering teller én stemme per bruker", () => {
  it("bygger histogram [1★..5★] fra individuelle vurderinger", () => {
    const ratings = [
      rating({ id: "r1", userId: "u1", stars: 5 }),
      rating({ id: "r2", userId: "u2", stars: 4 }),
      rating({ id: "r3", userId: "u3", stars: 5 }),
    ];
    const agg = aggregateUserRatings("recipe-1", ratings);
    expect(agg.distribution).toEqual([0, 0, 0, 1, 2]);
  });

  it("deduplikerer per bruker (nyeste updatedAt vinner) – ingen dobbelttelling", () => {
    const ratings = [
      rating({ id: "r1", userId: "u1", stars: 1, updatedAt: "2026-06-01T00:00:00.000Z" }),
      rating({ id: "r2", userId: "u1", stars: 5, updatedAt: "2026-06-03T00:00:00.000Z" }),
    ];
    expect(dedupeUserRatings(ratings)).toHaveLength(1);
    const agg = aggregateUserRatings("recipe-1", ratings);
    // Kun den nyeste (5★) skal telle, ikke begge.
    expect(agg.distribution).toEqual([0, 0, 0, 0, 1]);
  });

  it("velger nyeste etter UTC-instant, ikke streng (ulik tidssone-offset)", () => {
    // +02:00 10:00 = 08:00Z (eldre) enn 09:30Z (nyere). Leksikografisk ville '10:00+02:00' vunnet.
    const earlierUtc = rating({
      id: "r1",
      userId: "u1",
      stars: 1,
      updatedAt: "2026-06-01T10:00:00+02:00",
    });
    const laterUtc = rating({
      id: "r2",
      userId: "u1",
      stars: 5,
      updatedAt: "2026-06-01T09:30:00Z",
    });
    const agg = aggregateUserRatings("recipe-1", [earlierUtc, laterUtc]);
    // Den nyeste i UTC (5★ @ 09:30Z) skal vinne, ikke 1★ @ 10:00+02:00.
    expect(agg.distribution).toEqual([0, 0, 0, 0, 1]);
  });

  it("filtrerer på oppskrift og utleder snitt/antall", () => {
    const ratings = [
      rating({ id: "r1", userId: "u1", stars: 4 }),
      rating({ id: "r2", userId: "u2", stars: 2 }),
      rating({ id: "r3", userId: "u3", stars: 5, recipeId: "recipe-2" }),
    ];
    const stats = userRatingStats("recipe-1", ratings);
    expect(stats.count).toBe(2);
    expect(stats.average).toBe(3);
  });

  it("smitter isExampleData når en bidragende vurdering er eksempeldata", () => {
    const agg = aggregateUserRatings("recipe-1", [
      rating({ id: "r1", userId: "u1", stars: 4, isExampleData: true }),
    ]);
    expect(agg.isExampleData).toBe(true);
  });
});
