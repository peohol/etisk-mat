import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { pendingReviewIssues, ReviewIssue, ReviewResolution } from "@etisk-mat/domain";
import { handleRegisterDeviations } from "./registerDeviationsCli";

const TS = "2026-12-28T00:00:00.000Z";
const NOW = "2026-12-28T06:00:00.000Z";
const ID = "kikertgryte";
const HALF = "If you used dry chickpeas,  use the cooking water and broth half and half.";
const DEVIATION = {
  candidateId: ID,
  linePosition: 0,
  sourceText: HALF,
  explanation: "Bare halvparten av væsken skal være kraft når kikertene er tørket.",
};

let baseDir: string;
const file = (rel: string) => path.join(baseDir, rel);
const write = async (rel: string, value: unknown) => {
  await mkdir(path.dirname(file(rel)), { recursive: true });
  await writeFile(file(rel), typeof value === "string" ? value : JSON.stringify(value));
};
const issues = async (id = ID) =>
  (JSON.parse(await readFile(file(`issues/${id}.json`), "utf8")) as { issues: ReviewIssue[] })
    .issues;
const register = (input: unknown, dryRun = false) =>
  handleRegisterDeviations(baseDir, input, { dryRun, now: () => new Date(NOW) });

const OTHER = ReviewIssue.parse({
  id: `issue-${ID}-missing_price`,
  kind: "missing_price",
  severity: "warning",
  subjectType: "recipe_candidate",
  candidateId: ID,
  explanation: "Mangler pris.",
  detectedAt: TS,
});

beforeEach(async () => {
  baseDir = await mkdtemp(path.join(tmpdir(), "register-deviations-"));
  await write(`candidates/${ID}.json`, {
    id: ID,
    status: "needs_review",
    sourceRecordId: "src-test",
    sourceUrl: "https://example.org/kikertgryte",
    fingerprint: "f",
    discoveredAt: TS,
    statusChangedAt: TS,
  });
  await write(`work/${ID}/recipe.json`, {
    id: "recipe-kikertgryte",
    title: "Kikertgryte",
    slug: "kikertgryte",
    servings: 4,
    ingredients: [
      {
        ingredientId: "ing-kraft",
        displayQuantity: 474,
        displayUnit: "ml",
        canonicalQuantity: 474,
        canonicalUnit: "ml",
        sourceLines: ["2 cups of vegetable broth"],
      },
    ],
    steps: ["Kok alt."],
    source: { id: "srcmeta-1", sourceType: "manual_entry", title: "Kilde", retrievedAt: TS },
    createdAt: TS,
    updatedAt: TS,
  });
  await write(`work/${ID}/source.txt`, `Notes\n${HALF.replace("  ", " ")}\n`);
  await write(`issues/${ID}.json`, { candidateId: ID, issues: [OTHER] });
});
afterEach(() => rm(baseDir, { recursive: true, force: true }));

describe("handleRegisterDeviations (#881)", () => {
  it("legger avviket til med kildens ord, og lar de andre problemene stå", async () => {
    expect(await register([DEVIATION])).toMatchObject({ ok: true });
    expect(await issues()).toMatchObject([
      { id: OTHER.id },
      {
        id: `issue-${ID}-source_deviation-line0`,
        severity: "blocker",
        subjectType: "recipe_line",
        ingredientId: "ing-kraft",
        status: "open",
        detectedAt: NOW,
        context: {
          sourceText: HALF.replace("  ", " "),
          sourceLines: ["2 cups of vegetable broth"],
        },
      },
    ]);
  });

  it.each([
    ["et sitat som ikke står i kilden", { sourceText: "use only broth" }, "står ikke ordrett"],
    ["en linje som ikke finnes", { linePosition: 7 }, "ingen linje 7"],
    ["en ukjent kandidat", { candidateId: "ukjent" }, "finnes ikke"],
    ["et ukjent felt", { displayQuantity: 237 }, "displayQuantity"],
  ])("skriver ingenting når ett avvik har %s", async (_name, change, message) => {
    const result = await register([DEVIATION, { ...DEVIATION, ...change }]);
    expect(result.ok).toBe(false);
    expect(result.message).toContain(message);
    expect(await issues()).toEqual([OTHER]);
  });

  it("samme avvik kan ikke registreres to ganger mens det er åpent", async () => {
    expect(await register([DEVIATION, DEVIATION])).toMatchObject({ ok: false });
    await register([DEVIATION]);
    expect(await register([DEVIATION])).toMatchObject({ ok: false });
  });

  it("et nytt avvik på en linje som er rettet før, må avgjøres på nytt", async () => {
    await register([DEVIATION]);
    const [other, first] = await issues();
    await write(`issues/${ID}.json`, {
      candidateId: ID,
      issues: [other, { ...first!, status: "resolved", detectedAt: TS }],
    });
    const old = ReviewResolution.parse({
      id: "res-1",
      issueId: first!.id,
      action: "correct_from_source",
      structuredPayload: { note: "gammel" },
      createdAt: "2026-12-28T03:00:00.000Z",
      updatedAt: "2026-12-28T03:00:00.000Z",
    });
    await register([DEVIATION]);
    const again = (await issues()).filter((issue) => issue.id === first!.id);
    expect(again).toHaveLength(1);
    expect(pendingReviewIssues(again, [old])).toHaveLength(1);
  });

  it("skriver ingenting ved tørrkjøring", async () => {
    expect((await register([DEVIATION], true)).message).toContain("TØRRKJØRING");
    expect(await issues()).toEqual([OTHER]);
  });
});
