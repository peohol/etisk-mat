import { describe, expect, it } from "vitest";
import { SkepticReview } from "./skepticReview";

describe("SkepticReview", () => {
  it("godtar 'pass' uten funn og fyller defaults", () => {
    const parsed = SkepticReview.parse({ status: "pass" });
    expect(parsed.criticalFindings).toEqual([]);
    expect(parsed.publishBlockers).toEqual([]);
  });

  it("avviser 'pass' med kritisk funn", () => {
    const result = SkepticReview.safeParse({
      status: "pass",
      criticalFindings: [{ category: "kildevalg", detail: "Mangler primærkilde." }],
    });
    expect(result.success).toBe(false);
  });

  it("avviser 'fail' uten kritisk funn eller publiseringsblokker", () => {
    const result = SkepticReview.safeParse({
      status: "fail",
      noncriticalFindings: [{ category: "oversettelse", detail: "Liten språklig glipp." }],
    });
    expect(result.success).toBe(false);
  });

  it("krever status 'fail' når det finnes publiseringsblokkere", () => {
    const warn = SkepticReview.safeParse({
      status: "pass_with_warnings",
      publishBlockers: ["Uavklart lisens for kilden."],
    });
    expect(warn.success).toBe(false);

    const fail = SkepticReview.safeParse({
      status: "fail",
      publishBlockers: ["Uavklart lisens for kilden."],
    });
    expect(fail.success).toBe(true);
  });

  it("godtar 'pass_with_warnings' med ikke-kritiske funn", () => {
    const parsed = SkepticReview.parse({
      status: "pass_with_warnings",
      noncriticalFindings: [
        { category: "skjult_usikkerhet", detail: "Confidence virker noe høy." },
      ],
      requiredActions: ["Senk confidence til dekningen tilsier."],
    });
    expect(parsed.requiredActions).toHaveLength(1);
  });
});
