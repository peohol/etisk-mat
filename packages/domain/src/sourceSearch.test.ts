import { describe, expect, it } from "vitest";
import {
  enforceSourceAllowlist,
  SourceCandidate,
  SourceSearchResult,
  type SourceAllowlistEntry,
} from "./sourceSearch";

const candidate = (url: string, dimension: SourceCandidate["dimension"]): SourceCandidate => ({
  url,
  title: "Kandidat",
  dimension,
  rationale: "Relevant for søket.",
  confidence: 0.6,
});

const allowlist: SourceAllowlistEntry[] = [
  { domain: "matvaretabellen.no", dimensions: ["nutrition"] },
  { domain: "wikibooks.org" }, // alle dimensjoner
];

describe("SourceSearchResult", () => {
  it("fyller default tom kandidatliste", () => {
    const parsed = SourceSearchResult.parse({ query: "gulrot næring" });
    expect(parsed.candidates).toEqual([]);
  });

  it("avviser kandidat uten gyldig URL", () => {
    const result = SourceCandidate.safeParse({
      url: "ikke-en-url",
      title: "X",
      dimension: "nutrition",
      rationale: "Y",
      confidence: 0.5,
    });
    expect(result.success).toBe(false);
  });
});

describe("enforceSourceAllowlist", () => {
  it("godkjenner kandidat på allowlistet domene og dimensjon", () => {
    const v = enforceSourceAllowlist(
      [candidate("https://www.matvaretabellen.no/gulrot", "nutrition")],
      allowlist,
    );
    expect(v.approved).toHaveLength(1);
    expect(v.rejected).toHaveLength(0);
  });

  it("godtar subdomener av et allowlistet domene", () => {
    const v = enforceSourceAllowlist(
      [candidate("https://data.matvaretabellen.no/x", "nutrition")],
      allowlist,
    );
    expect(v.approved).toHaveLength(1);
  });

  it("avviser domene utenfor allowlisten (ingen fri crawling)", () => {
    const v = enforceSourceAllowlist(
      [candidate("https://tilfeldig-blogg.example/oppskrift", "recipe")],
      allowlist,
    );
    expect(v.approved).toHaveLength(0);
    expect(v.rejected[0]?.reason).toContain("ikke på allowlisten");
  });

  it("avviser allowlistet domene for feil dimensjon", () => {
    const v = enforceSourceAllowlist(
      [candidate("https://matvaretabellen.no/x", "animal_welfare")],
      allowlist,
    );
    expect(v.approved).toHaveLength(0);
    expect(v.rejected[0]?.reason).toContain("ikke godkjent for dimensjonen");
  });

  it("godkjenner når en av flere overlappende oppføringer tillater dimensjonen (rekkefølge-uavhengig)", () => {
    const overlapping: SourceAllowlistEntry[] = [
      { domain: "matvaretabellen.no", dimensions: ["nutrition"] },
      { domain: "data.matvaretabellen.no", dimensions: ["price"] },
    ];
    const v = enforceSourceAllowlist(
      [candidate("https://data.matvaretabellen.no/priser", "price")],
      overlapping,
    );
    expect(v.approved).toHaveLength(1);
    expect(v.rejected).toHaveLength(0);
  });

  it("godtar alle dimensjoner når oppføringen ikke begrenser dem", () => {
    const v = enforceSourceAllowlist(
      [candidate("https://en.wikibooks.org/wiki/Cookbook", "recipe")],
      allowlist,
    );
    expect(v.approved).toHaveLength(1);
  });
});
