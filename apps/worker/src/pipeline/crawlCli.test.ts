import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { handleCrawl } from "./crawlCli";

const SEEDS = [
  { title: "Cookbook:Guacamole", note: "a" },
  { title: "Cookbook:Hummus", note: "b" },
] as const;

function fakeFetch(): typeof fetch {
  return (async (input: string | URL) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url.endsWith("/robots.txt")) {
      // Realistisk: API-endepunktet er tillatt (Wikimedia tillater API-tilgang).
      return new Response("User-agent: *\nDisallow: /wiki/Special:", { status: 200 });
    }
    const requested = new URL(url).searchParams.get("titles") ?? "";
    return new Response(
      JSON.stringify({
        query: {
          pages: [
            {
              pageid: 1,
              title: requested,
              revisions: [
                { revid: 9, slots: { main: { content: `== Ingredients ==\n* en ingrediens (${requested})` } } },
              ],
            },
          ],
        },
      }),
      { status: 200 },
    );
  }) as unknown as typeof fetch;
}

let baseDir: string;
beforeEach(async () => {
  baseDir = await mkdtemp(path.join(tmpdir(), "crawl-cli-"));
});

describe("pipeline crawl (Wikibooks Cookbook, ADR 0086)", () => {
  it("skriver innboks-elementer for det kuraterte utvalget", async () => {
    const result = await handleCrawl(baseDir, {
      seeds: SEEDS,
      fetchImpl: fakeFetch(),
      sleepImpl: async () => {},
    });
    expect(result.ok).toBe(true);
    const inbox = (await readdir(path.join(baseDir, "inbox"))).sort();
    expect(inbox).toEqual(["wikibooks-guacamole.json", "wikibooks-hummus.json"]);

    const item = JSON.parse(
      await readFile(path.join(baseDir, "inbox", "wikibooks-guacamole.json"), "utf8"),
    ) as { sourceRecordId: string; sourceUrl: string; rawSourceContent: string };
    expect(item.sourceRecordId).toBe("src-wikibooks-cookbook");
    expect(item.sourceUrl).toBe("https://en.wikibooks.org/wiki/Cookbook:Guacamole");
    expect(item.rawSourceContent).toContain("Ingredients");
  });

  it("dry-run skriver ingenting OG gjør ingen nettverkskall (ren planlegging)", async () => {
    let fetchCalls = 0;
    const countingFetch = (async (...args: Parameters<typeof fetch>) => {
      fetchCalls += 1;
      return fakeFetch()(...args);
    }) as unknown as typeof fetch;
    const result = await handleCrawl(baseDir, {
      seeds: SEEDS,
      dryRun: true,
      fetchImpl: countingFetch,
      sleepImpl: async () => {},
    });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("DRY-RUN");
    expect(result.message).toContain("wikibooks-guacamole.json");
    expect(await readdir(path.join(baseDir, "inbox"))).toEqual([]);
    // Codex P2: dry-run skal ikke hente robots.txt eller sider.
    expect(fetchCalls).toBe(0);
  });

  it("henter ikke sider som allerede er køet (re-kjøring hopper over)", async () => {
    const opts = { seeds: SEEDS, fetchImpl: fakeFetch(), sleepImpl: async () => {} };
    await handleCrawl(baseDir, opts);
    const second = await handleCrawl(baseDir, opts);
    expect(second.ok).toBe(true);
    expect(second.message).toContain("allerede sett");
    // Fortsatt bare de to opprinnelige filene.
    expect((await readdir(path.join(baseDir, "inbox"))).length).toBe(2);
  });

  it("limit kapper antallet", async () => {
    const result = await handleCrawl(baseDir, {
      seeds: SEEDS,
      limit: 1,
      fetchImpl: fakeFetch(),
      sleepImpl: async () => {},
    });
    expect(result.ok).toBe(true);
    expect((await readdir(path.join(baseDir, "inbox"))).length).toBe(1);
  });
});
