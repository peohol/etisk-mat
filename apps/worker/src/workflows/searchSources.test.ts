import { describe, expect, it } from "vitest";
import { createStubModelClient } from "@etisk-mat/agents";
import type { SourceAllowlistEntry } from "@etisk-mat/domain";
import { searchSources } from "./searchSources";

const TS = "2026-06-09T00:00:00.000Z";
const fixedNow = () => new Date(TS);
let counter = 0;
const seqId = () => `id-${(counter += 1)}`;

const allowlist: SourceAllowlistEntry[] = [
  { domain: "matvaretabellen.no", dimensions: ["nutrition"] },
];

const input = { query: "næringsdata for gulrot", allowlist };

describe("searchSources (frakoblet)", () => {
  it("validerer søkeresultat og håndhever allowlisten deterministisk", async () => {
    const client = createStubModelClient(() =>
      JSON.stringify({
        query: input.query,
        candidates: [
          {
            url: "https://www.matvaretabellen.no/gulrot",
            title: "Gulrot",
            dimension: "nutrition",
            rationale: "Offisiell norsk næringsdatabase.",
            confidence: 0.8,
          },
          {
            url: "https://tilfeldig-blogg.example/gulrot",
            title: "Bloggoppskrift",
            dimension: "nutrition",
            rationale: "Tilfeldig nettside.",
            confidence: 0.5,
          },
        ],
      }),
    );

    const result = await searchSources(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.runType).toBe("source_import");
    expect(result.run.status).toBe("succeeded");
    expect(result.run.promptVersion?.promptKey).toBe("source-search");
    // Allowlist-dommen slipper kun det godkjente domenet gjennom.
    expect(result.allowlist?.approved).toHaveLength(1);
    expect(result.allowlist?.approved[0]?.url).toContain("matvaretabellen.no");
    expect(result.allowlist?.rejected).toHaveLength(1);
    expect(result.allowlist?.rejected[0]?.reason).toContain("ikke på allowlisten");
  });

  it("ugyldig kandidat (dårlig URL) → needs_review uten allowlist-dom", async () => {
    const client = createStubModelClient(() =>
      JSON.stringify({
        query: input.query,
        candidates: [
          {
            url: "ikke-en-url",
            title: "X",
            dimension: "nutrition",
            rationale: "Y",
            confidence: 0.5,
          },
        ],
      }),
    );
    const result = await searchSources(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("needs_review");
    expect(result.data).toBeUndefined();
    expect(result.allowlist).toBeUndefined();
  });

  it("modellfeil → failed uten data", async () => {
    const client = createStubModelClient(() => {
      throw new Error("leverandør utilgjengelig");
    });
    const result = await searchSources(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("failed");
    expect(result.data).toBeUndefined();
  });
});
