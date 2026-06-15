import { describe, expect, it } from "vitest";
import { crawlDelaySeconds, isPathAllowed, parseRobotsTxt } from "./robots";

describe("robots.txt-parser (ADR 0086)", () => {
  it("tom Disallow betyr «tillat alt»", () => {
    const robots = parseRobotsTxt("User-agent: *\nDisallow:");
    expect(isPathAllowed(robots, "EtiskMatBot/0.1", "/wiki/Cookbook:Guacamole")).toBe(true);
  });

  it("disallow blokkerer matchende prefiks", () => {
    const robots = parseRobotsTxt("User-agent: *\nDisallow: /wiki/Special:");
    expect(isPathAllowed(robots, "EtiskMatBot/0.1", "/wiki/Special:Random")).toBe(false);
    expect(isPathAllowed(robots, "EtiskMatBot/0.1", "/wiki/Cookbook:Hummus")).toBe(true);
  });

  it("lengste regel vinner, Allow overstyrer Disallow ved lik/lengre match", () => {
    const robots = parseRobotsTxt(
      ["User-agent: *", "Disallow: /wiki/", "Allow: /wiki/Cookbook:"].join("\n"),
    );
    expect(isPathAllowed(robots, "EtiskMatBot/0.1", "/wiki/Cookbook:Guacamole")).toBe(true);
    expect(isPathAllowed(robots, "EtiskMatBot/0.1", "/wiki/Special:Export")).toBe(false);
  });

  it("mest spesifikke User-agent-gruppe vinner over *", () => {
    const robots = parseRobotsTxt(
      [
        "User-agent: *",
        "Disallow: /wiki/Cookbook:",
        "",
        "User-agent: EtiskMatBot",
        "Disallow:",
      ].join("\n"),
    );
    // Vår bot har sin egen, mer spesifikke gruppe (tillat alt).
    expect(isPathAllowed(robots, "EtiskMatBot/0.1", "/wiki/Cookbook:Guacamole")).toBe(true);
    // En annen bot faller på *-gruppa.
    expect(isPathAllowed(robots, "RandomBot", "/wiki/Cookbook:Guacamole")).toBe(false);
  });

  it("flere User-agent-linjer deler ett regelsett", () => {
    const robots = parseRobotsTxt(
      ["User-agent: A", "User-agent: B", "Disallow: /x", "Crawl-delay: 3"].join("\n"),
    );
    expect(isPathAllowed(robots, "A", "/x/y")).toBe(false);
    expect(isPathAllowed(robots, "B", "/x/y")).toBe(false);
    expect(crawlDelaySeconds(robots, "A")).toBe(3);
  });

  it("kommentarer og ukjente direktiver ignoreres trygt", () => {
    const robots = parseRobotsTxt(
      ["# kommentar", "User-agent: *", "Sitemap: https://x/y.xml", "Disallow: /w/"].join("\n"),
    );
    expect(isPathAllowed(robots, "EtiskMatBot", "/w/api.php")).toBe(false);
    expect(isPathAllowed(robots, "EtiskMatBot", "/wiki/Cookbook:Hummus")).toBe(true);
  });

  it("$-anker matcher slutt på sti", () => {
    const robots = parseRobotsTxt("User-agent: *\nDisallow: /*.pdf$");
    expect(isPathAllowed(robots, "EtiskMatBot", "/files/a.pdf")).toBe(false);
    expect(isPathAllowed(robots, "EtiskMatBot", "/files/a.pdf?x=1")).toBe(true);
  });
});
