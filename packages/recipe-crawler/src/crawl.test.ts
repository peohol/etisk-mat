import { describe, expect, it, vi } from "vitest";
import { normalizeSourceUrlKey } from "@etisk-mat/domain";
import { buildInboxItem, crawlWikibooksCookbook, inboxFileName, planCrawl } from "./crawl";
import { cookbookPageUrl } from "./seed";
import { DEFAULT_MIN_DELAY_SECONDS, type CookbookPage } from "./wikibooksApi";

const SEEDS = [
  { title: "Cookbook:Guacamole", note: "a" },
  { title: "Cookbook:Hummus", note: "b" },
] as const;

// Realistisk Wikimedia-robots.txt: `/w/` (action-API-et) er DISALLOW-et for generelle bots, mens
// leser-stien `/wiki/` er tillatt (kun Special: e.l. er sperret). Dette er hele poenget med ADR
// 0087: vi henter via `/wiki/<tittel>?action=raw`, ikke via `/w/api.php`.
const WIKIMEDIA_ROBOTS = [
  "User-agent: *",
  "Disallow: /w/",
  "Allow: /wiki/",
  "Disallow: /wiki/Special:",
].join("\n");

/** Trekker MediaWiki-tittelen ut av en leser-URL (`/wiki/<encoded>` → understrek tilbake til mellomrom). */
function titleFromReaderUrl(url: string): string {
  const path = new URL(url).pathname; // f.eks. /wiki/Cookbook:Guacamole
  const encoded = path.replace(/^\/wiki\//, "");
  return decodeURIComponent(encoded).replace(/_/g, " ");
}

/**
 * Fake fetch som ruter på leser-URL (ADR 0087): robots.txt + `?action=raw`-svar per tittel.
 * - `{ wikitext }` ⇒ 200 med wikiteksten.
 * - `{ redirectTo }` ⇒ 200 med `#REDIRECT [[redirectTo]]` (manuell redirect-følging testes).
 * - `{ missing: true }` ⇒ 404 (siden finnes ikke).
 */
function fakeFetch(opts: {
  robots?: string;
  pages?: Record<string, { wikitext?: string; redirectTo?: string; missing?: boolean }>;
}): typeof fetch {
  return (async (input: string | URL) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url.endsWith("/robots.txt")) {
      return new Response(opts.robots ?? WIKIMEDIA_ROBOTS, { status: 200 });
    }
    const title = titleFromReaderUrl(url);
    const page = opts.pages?.[title];
    if (page?.missing || page === undefined) {
      return new Response("Not found", { status: 404 });
    }
    if (page.redirectTo !== undefined) {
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
  it("henter via leser-stien og bygger innboks-elementer SELV med Disallow: /w/, og venter mellom kall", async () => {
    const sleep = vi.fn(async () => {});
    // Robots har `Disallow: /w/` (action-API-et nektet) – men leser-stien `/wiki/…?action=raw` er
    // tillatt, så crawleren skal likevel hente sidene. Dette er kjernen i ADR 0087.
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
    expect(result.items.map((i) => i.sourceTitle)).toEqual([
      "Cookbook:Guacamole",
      "Cookbook:Hummus",
    ]);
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
        pages: {
          "Cookbook:Guacamole": { wikitext: "* 2 avocados" },
          "Cookbook:Hummus": { wikitext: "* 1 can chickpeas" },
        },
      }),
      sleepImpl: async () => {},
    });
    expect(result.items).toHaveLength(0);
    expect(result.skipped.every((s) => s.reason.includes("robots.txt"))).toBe(true);
  });

  it("følger #REDIRECT til den kanoniske tittelen og bruker den i url + tittel", async () => {
    const sleep = vi.fn(async () => {});
    const result = await crawlWikibooksCookbook({
      sourceRecordId: "src-wikibooks-cookbook",
      seeds: [{ title: "Cookbook:Guacamole", note: "a" }],
      fetchImpl: fakeFetch({
        pages: {
          // Frøtittelen er en redirect til den kanoniske sida.
          "Cookbook:Guacamole": { redirectTo: "Cookbook:Guacamole I" },
          "Cookbook:Guacamole I": { wikitext: "== Ingredients ==\n* 2 avocados" },
        },
      }),
      sleepImpl: sleep,
    });
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toEqual({
      sourceRecordId: "src-wikibooks-cookbook",
      sourceUrl: "https://en.wikibooks.org/wiki/Cookbook:Guacamole_I",
      sourceTitle: "Cookbook:Guacamole I",
      rawSourceContent: "== Ingredients ==\n* 2 avocados",
    });
    // Samme pause som mellom to frø, også når siden peker videre.
    expect(sleep.mock.calls).toEqual([[DEFAULT_MIN_DELAY_SECONDS]]);
  });

  it("hopper over et frø som redirecter til en allerede-sett kanonisk side (post-redirect dedup)", async () => {
    // «Scrambled Eggs» (frø) redirecter til «Basic Scrambled Eggs», som allerede ligger i korpuset.
    // planCrawl ser bare frø-URL-en, så dette må fanges etter redirect-oppløsningen.
    const seenCanonicalKey = normalizeSourceUrlKey(
      cookbookPageUrl("Cookbook:Basic Scrambled Eggs"),
    );
    const result = await crawlWikibooksCookbook({
      sourceRecordId: "src-wikibooks-cookbook",
      seeds: [{ title: "Cookbook:Scrambled Eggs", note: "redirect" }],
      seenUrlKeys: new Set([seenCanonicalKey]),
      fetchImpl: fakeFetch({
        pages: {
          "Cookbook:Scrambled Eggs": { redirectTo: "Cookbook:Basic Scrambled Eggs" },
          "Cookbook:Basic Scrambled Eggs": { wikitext: "== Ingredients ==\n* 3 eggs" },
        },
      }),
      sleepImpl: async () => {},
    });
    expect(result.items).toHaveLength(0);
    expect(result.skipped.some((s) => s.reason.includes("kanonisk"))).toBe(true);
  });

  it("dedupliserer to frø som redirecter til SAMME kanoniske side i én kjøring", async () => {
    const result = await crawlWikibooksCookbook({
      sourceRecordId: "src-wikibooks-cookbook",
      seeds: [
        { title: "Cookbook:Guacamole", note: "redirect a" },
        { title: "Cookbook:Guac", note: "redirect b" },
      ],
      fetchImpl: fakeFetch({
        pages: {
          "Cookbook:Guacamole": { redirectTo: "Cookbook:Guacamole I" },
          "Cookbook:Guac": { redirectTo: "Cookbook:Guacamole I" },
          "Cookbook:Guacamole I": { wikitext: "== Ingredients ==\n* 2 avocados" },
        },
      }),
      sleepImpl: async () => {},
    });
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.sourceTitle).toBe("Cookbook:Guacamole I");
  });

  it("limit teller faktiske innboks-elementer, ikke redirect-duplikater (Codex P2)", async () => {
    // limit: 1 + et første frø som redirecter til en allerede-sett side skal IKKE sulte det andre,
    // gyldige frøet – vi skal fortsatt få 1 element (fra frø B).
    const seenCanonicalKey = normalizeSourceUrlKey(
      cookbookPageUrl("Cookbook:Basic Scrambled Eggs"),
    );
    const result = await crawlWikibooksCookbook({
      sourceRecordId: "src-wikibooks-cookbook",
      seeds: [
        { title: "Cookbook:Scrambled Eggs", note: "redirect-dup" },
        { title: "Cookbook:Guacamole I", note: "gyldig" },
      ],
      seenUrlKeys: new Set([seenCanonicalKey]),
      limit: 1,
      fetchImpl: fakeFetch({
        pages: {
          "Cookbook:Scrambled Eggs": { redirectTo: "Cookbook:Basic Scrambled Eggs" },
          "Cookbook:Basic Scrambled Eggs": { wikitext: "== Ingredients ==\n* 3 eggs" },
          "Cookbook:Guacamole I": { wikitext: "== Ingredients ==\n* 2 avocados" },
        },
      }),
      sleepImpl: async () => {},
    });
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.sourceTitle).toBe("Cookbook:Guacamole I");
  });

  it("hopper over sider som ikke finnes (404 ⇒ ingen oppdiktet oppskrift)", async () => {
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
        pages: {
          "Cookbook:Guacamole": { wikitext: "* 2 avocados" },
          "Cookbook:Hummus": { wikitext: "* 1 can chickpeas" },
        },
      }),
      sleepImpl: async () => {},
      minDelaySeconds: 1,
    });
    expect(result.delaySeconds).toBe(5);
  });

  describe("når kilden midlertidig avviser oss", () => {
    /** Svarer med `refusals` i tur og orden på sidekallene, deretter med siden. */
    function refusingFetch(refusals: Response[], robots?: string): typeof fetch {
      const page = fakeFetch({
        robots,
        pages: { "Cookbook:Hummus": { wikitext: "* 1 can chickpeas" } },
      });
      return (async (input: string | URL) =>
        String(input).endsWith("/robots.txt")
          ? page(input)
          : (refusals.shift() ?? page(input))) as unknown as typeof fetch;
    }
    const crawl = (
      refusals: Response[],
      sleepImpl: (seconds: number) => Promise<void>,
      robots?: string,
    ) =>
      crawlWikibooksCookbook({
        sourceRecordId: "src-wikibooks-cookbook",
        seeds: [SEEDS[1]],
        fetchImpl: refusingFetch(refusals, robots),
        minDelaySeconds: 1,
        sleepImpl,
      });
    const refusal = (retryAfter?: string) =>
      new Response("Too many requests", {
        status: 429,
        headers: retryAfter === undefined ? {} : { "Retry-After": retryAfter },
      });

    it("venter så lenge kilden ber om, og prøver igjen", async () => {
      const sleep = vi.fn(async () => {});
      const result = await crawl([refusal("7")], sleep);
      expect(result.items).toHaveLength(1);
      expect(sleep.mock.calls).toEqual([[7]]);
    });

    it("venter aldri kortere enn robots crawl-delay", async () => {
      const sleep = vi.fn(async () => {});
      await crawl([refusal("1")], sleep, "User-agent: *\nAllow: /\nCrawl-delay: 5");
      expect(sleep.mock.calls).toEqual([[5]]);
    });

    it("venter et minutt når kilden ikke sier hvor lenge", async () => {
      const sleep = vi.fn(async () => {});
      await crawl([refusal()], sleep);
      expect(sleep.mock.calls).toEqual([[60]]);
    });

    it("venter lenger for hver avvisning, og får siden til slutt", async () => {
      const sleep = vi.fn(async () => {});
      const result = await crawl([refusal(), refusal(), refusal()], sleep);
      expect(result.items).toHaveLength(1);
      expect(sleep.mock.calls).toEqual([[60], [120], [120]]);
    });

    it("gir seg etter tre nye forsøk", async () => {
      const sleep = vi.fn(async () => {});
      await expect(
        crawl(
          Array.from({ length: 4 }, () => refusal("10")),
          sleep,
        ),
      ).rejects.toThrow("429");
      expect(sleep.mock.calls).toEqual([[10], [20], [40]]);
    });

    it("venter ikke når kilden vil ha en lang pause", async () => {
      const sleep = vi.fn(async () => {});
      await expect(crawl([refusal("3600")], sleep)).rejects.toThrow("429");
      expect(sleep).not.toHaveBeenCalled();
    });
  });
});
