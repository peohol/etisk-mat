import { describe, expect, it, vi } from "vitest";
import { normalizeSourceUrlKey } from "@etisk-mat/domain";
import {
  buildInboxItem,
  crawlWikibooksCookbook,
  inboxFileName,
  planCrawl,
} from "./crawl";
import { cookbookPageUrl } from "./seed";
import type { CookbookPage } from "./wikibooksApi";

const SEEDS = [
  { title: "Cookbook:Guacamole", note: "a" },
  { title: "Cookbook:Hummus", note: "b" },
] as const;

// Realistisk robots.txt: API-endepunktet (/w/api.php) og innholdssidene er tillatt; kun Special:
// e.l. er sperret. (Wikimedia tillater API-tilgang.)
const ROBOTS_ALLOW_ALL = "User-agent: *\nDisallow: /wiki/Special:";

/** Fake fetch som ruter på URL: robots.txt + API-svar per tittel. */
function fakeFetch(opts: {
  robots?: string;
  pages?: Record<string, { title?: string; missing?: boolean; wikitext?: string }>;
}): typeof fetch {
  return (async (input: string | URL) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url.endsWith("/robots.txt")) {
      return new Response(opts.robots ?? ROBOTS_ALLOW_ALL, { status: 200 });
    }
    const parsed = new URL(url);
    const requested = parsed.searchParams.get("titles") ?? "";
    const page = opts.pages?.[requested];
    if (page?.missing || page === undefined) {
      return new Response(
        JSON.stringify({ query: { pages: [{ title: requested, missing: true }] } }),
        { status: 200 },
      );
    }
    return new Response(
      JSON.stringify({
        query: {
          pages: [
            {
              pageid: 123,
              title: page.title ?? requested,
              revisions: [{ revid: 99, slots: { main: { content: page.wikitext ?? "* 1 stk" } } }],
            },
          ],
        },
      }),
      { status: 200 },
    );
  }) as unknown as typeof fetch;
}

describe("planCrawl (ren planlegger)", () => {
  it("hopper over allerede sette URL-er og kapper til limit", () => {
    const seenKey = normalizeSourceUrlKey(cookbookPageUrl("Cookbook:Guacamole"));
    const plan = planCrawl({ seeds: SEEDS, seenUrlKeys: new Set([seenKey]) });
    expect(plan.toFetch.map((e) => e.seed.title)).toEqual(["Cookbook:Hummus"]);
    expect(plan.skipped[0]?.reason).toContain("allerede sett");

    const capped = planCrawl({ seeds: SEEDS, limit: 1 });
    expect(capped.toFetch).toHaveLength(1);
    expect(capped.skipped.some((s) => s.reason.includes("grensen"))).toBe(true);
  });
});

describe("buildInboxItem + inboxFileName (rene byggere)", () => {
  it("bygger et gyldig innboks-element fra en hentet side", () => {
    const page: CookbookPage = {
      requestedTitle: "Cookbook:Guacamole",
      title: "Cookbook:Guacamole",
      pageId: 1,
      revisionId: 2,
      wikitext: "== Ingredients ==\n* 2 avocados",
      url: cookbookPageUrl("Cookbook:Guacamole"),
    };
    const item = buildInboxItem("src-wikibooks-cookbook", page);
    expect(item).toEqual({
      sourceRecordId: "src-wikibooks-cookbook",
      sourceUrl: "https://en.wikibooks.org/wiki/Cookbook:Guacamole",
      sourceTitle: "Cookbook:Guacamole",
      rawSourceContent: "== Ingredients ==\n* 2 avocados",
    });
  });

  it("lager trygt, deterministisk filnavn", () => {
    expect(inboxFileName("Cookbook:Tomato Soup")).toBe("wikibooks-tomato-soup.json");
    expect(inboxFileName("Cookbook:Basic Vinaigrette")).toBe("wikibooks-basic-vinaigrette.json");
  });
});

describe("crawlWikibooksCookbook (nettverk via injisert fetch)", () => {
  it("henter sidene, bygger innboks-elementer og venter mellom kall", async () => {
    const sleep = vi.fn(async () => {});
    const result = await crawlWikibooksCookbook({
      sourceRecordId: "src-wikibooks-cookbook",
      seeds: SEEDS,
      fetchImpl: fakeFetch({
        pages: {
          "Cookbook:Guacamole": { wikitext: "* 2 avocados" },
          "Cookbook:Hummus": { wikitext: "* 1 can chickpeas" },
        },
      }),
      sleepImpl: sleep,
      minDelaySeconds: 2,
    });
    expect(result.items.map((i) => i.sourceTitle)).toEqual(["Cookbook:Guacamole", "Cookbook:Hummus"]);
    // Pause mellom de to kallene (ikke før det første).
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(sleep).toHaveBeenCalledWith(2);
  });

  it("respekterer robots.txt: nektede stier hentes ikke", async () => {
    const result = await crawlWikibooksCookbook({
      sourceRecordId: "src-wikibooks-cookbook",
      seeds: SEEDS,
      fetchImpl: fakeFetch({
        robots: "User-agent: *\nDisallow: /wiki/Cookbook:",
        pages: { "Cookbook:Guacamole": {}, "Cookbook:Hummus": {} },
      }),
      sleepImpl: async () => {},
    });
    expect(result.items).toHaveLength(0);
    expect(result.skipped.every((s) => s.reason.includes("robots.txt"))).toBe(true);
  });

  it("respekterer robots.txt for API-endepunktet vi faktisk henter fra (Codex P1)", async () => {
    // robots tillater leser-stien /wiki/, men sperrer /w/ (API-et). Da skal vi IKKE hente via API-et
    // og late som vi respekterte robots.
    const result = await crawlWikibooksCookbook({
      sourceRecordId: "src-wikibooks-cookbook",
      seeds: SEEDS,
      fetchImpl: fakeFetch({
        robots: "User-agent: *\nDisallow: /w/\nAllow: /wiki/",
        pages: { "Cookbook:Guacamole": {}, "Cookbook:Hummus": {} },
      }),
      sleepImpl: async () => {},
    });
    expect(result.items).toHaveLength(0);
    expect(result.skipped.every((s) => s.reason.includes("API-endepunktet"))).toBe(true);
  });

  it("hopper over sider som ikke finnes (ingen oppdiktet oppskrift)", async () => {
    const result = await crawlWikibooksCookbook({
      sourceRecordId: "src-wikibooks-cookbook",
      seeds: SEEDS,
      fetchImpl: fakeFetch({
        pages: {
          "Cookbook:Guacamole": { wikitext: "* 2 avocados" },
          "Cookbook:Hummus": { missing: true },
        },
      }),
      sleepImpl: async () => {},
    });
    expect(result.items.map((i) => i.sourceTitle)).toEqual(["Cookbook:Guacamole"]);
    expect(result.skipped.some((s) => s.reason.includes("finnes ikke"))).toBe(true);
  });

  it("bruker robots crawl-delay når den er større enn minstegrensen", async () => {
    const result = await crawlWikibooksCookbook({
      sourceRecordId: "src-wikibooks-cookbook",
      seeds: SEEDS,
      fetchImpl: fakeFetch({
        robots: "User-agent: *\nAllow: /\nCrawl-delay: 5",
        pages: { "Cookbook:Guacamole": {}, "Cookbook:Hummus": {} },
      }),
      sleepImpl: async () => {},
      minDelaySeconds: 1,
    });
    expect(result.delaySeconds).toBe(5);
  });
});
