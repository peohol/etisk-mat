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

// Realistisk Wikimedia-robots.txt: `/w/` (action-API-et) er NEKTET, men leser-stien `/wiki/` er
// tillatt (kun Special: e.l. er sperret). Crawleren henter via `/wiki/<tittel>?action=raw` (ADR 0087),
// så denne robots-fila skal slippe oss gjennom – nettopp poenget med omleggingen fra `/w/api.php`.
const ROBOTS_WIKIMEDIA =
  "User-agent: *\nAllow: /w/api.php?action=mobileview&\nDisallow: /w/\nDisallow: /wiki/Special:";

/** Fake fetch som ruter på URL: robots.txt + rå wikitekst (`?action=raw`) per tittel, med redirect/404. */
function fakeFetch(opts: {
  robots?: string;
  pages?: Record<string, { wikitext?: string; missing?: boolean; redirectTo?: string }>;
}): typeof fetch {
  return (async (input: string | URL) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url.endsWith("/robots.txt")) {
      return new Response(opts.robots ?? ROBOTS_WIKIMEDIA, { status: 200 });
    }
    const parsed = new URL(url);
    // Tittelen utledes fra leser-stien (/wiki/<tittel>), understrek → mellomrom.
    const title = decodeURIComponent(parsed.pathname.replace(/^\/wiki\//, "")).replace(/_/g, " ");
    const page = opts.pages?.[title];
    if (!page || page.missing) {
      return new Response("", { status: 404 });
    }
    if (page.redirectTo) {
      return new Response(`#REDIRECT [[${page.redirectTo}]]`, { status: 200 });
    }
    return new Response(page.wikitext ?? "* 1 stk", { status: 200 });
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
  it("henter via leser-stien selv når /w/ (API-et) er robots-nektet, og venter mellom kall", async () => {
    const sleep = vi.fn(async () => {});
    const result = await crawlWikibooksCookbook({
      sourceRecordId: "src-wikibooks-cookbook",
      seeds: SEEDS,
      // ROBOTS_WIKIMEDIA nekter /w/ (det gamle API-endepunktet) men tillater /wiki/ – vi skal likevel
      // hente, fordi vi nå går via leser-stien (?action=raw). Dette er kjernen i ADR 0087.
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
    expect(result.items[0]?.rawSourceContent).toBe("* 2 avocados");
    // Pause mellom de to kallene (ikke før det første).
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(sleep).toHaveBeenCalledWith(2);
  });

  it("respekterer robots.txt: en nektet /wiki/-sti hentes ikke", async () => {
    const result = await crawlWikibooksCookbook({
      sourceRecordId: "src-wikibooks-cookbook",
      seeds: SEEDS,
      fetchImpl: fakeFetch({
        robots: "User-agent: *\nDisallow: /wiki/Cookbook:",
        pages: { "Cookbook:Guacamole": { wikitext: "x" }, "Cookbook:Hummus": { wikitext: "y" } },
      }),
      sleepImpl: async () => {},
    });
    expect(result.items).toHaveLength(0);
    expect(result.skipped.every((s) => s.reason.includes("robots.txt"))).toBe(true);
  });

  it("følger #REDIRECT til kanonisk tittel og bruker den i URL + provenance", async () => {
    const result = await crawlWikibooksCookbook({
      sourceRecordId: "src-wikibooks-cookbook",
      seeds: [{ title: "Cookbook:Guacamole", note: "a" }],
      fetchImpl: fakeFetch({
        pages: {
          "Cookbook:Guacamole": { redirectTo: "Cookbook:Guacamole I" },
          "Cookbook:Guacamole I": { wikitext: "== Ingredients ==\n* 4 avocados" },
        },
      }),
      sleepImpl: async () => {},
    });
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.sourceTitle).toBe("Cookbook:Guacamole I");
    expect(result.items[0]?.sourceUrl).toBe("https://en.wikibooks.org/wiki/Cookbook:Guacamole_I");
  });

  it("hopper over sider som ikke finnes (HTTP 404, ingen oppdiktet oppskrift)", async () => {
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
        pages: { "Cookbook:Guacamole": { wikitext: "x" }, "Cookbook:Hummus": { wikitext: "y" } },
      }),
      sleepImpl: async () => {},
      minDelaySeconds: 1,
    });
    expect(result.delaySeconds).toBe(5);
  });
});
