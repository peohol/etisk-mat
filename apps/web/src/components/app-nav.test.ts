import { describe, expect, it } from "vitest";
import {
  ADMIN_LABEL,
  ADMIN_NAV_ITEMS,
  badgeCountForHref,
  BASE_NAV,
  buildNav,
  EMPTY_ADMIN_TASK_COUNTS,
  leafActive,
  MY_PAGES_LABEL,
  type NavGroup,
} from "./app-nav";

function group(nav: ReturnType<typeof buildNav>, label: string): NavGroup {
  const found = nav.find((item): item is NavGroup => item.kind === "group" && item.label === label);
  if (!found) throw new Error(`Fant ikke «${label}»-gruppa i navet.`);
  return found;
}

describe("buildNav", () => {
  it("legger ikke Admin-gruppa inn for ikke-admins", () => {
    const nav = buildNav(false);
    // Grunnnavet returneres uendret (samme referanse) – ingen Admin noe sted.
    expect(nav).toBe(BASE_NAV);
    const hrefs = nav.flatMap((item) =>
      item.kind === "group" ? item.items.map((l) => l.href) : [item.href],
    );
    expect(hrefs.some((href) => href.startsWith("/admin"))).toBe(false);
  });

  it("gir admins en EGEN Admin-gruppe med admin-menyens punkter (ADR 0152)", () => {
    const admin = group(buildNav(true), ADMIN_LABEL);
    expect(admin.icon).toBe("gear");
    expect(admin.items.map((leaf) => leaf.href)).toEqual(ADMIN_NAV_ITEMS.map((item) => item.href));
    // Gruppa er aktiv på alle /admin-sider.
    expect(admin.match("/admin")).toBe(true);
    expect(admin.match("/admin/gaps")).toBe(true);
    expect(admin.match("/konto")).toBe(false);
  });

  it("«Mine sider» inneholder IKKE lenger Admin-punktet", () => {
    const myPages = group(buildNav(true), MY_PAGES_LABEL);
    expect(myPages.items.map((leaf) => leaf.href)).toEqual([
      "/konto",
      "/kalender",
      "/favoritter",
      "/brukervurderinger",
      "/allergener",
      "/handleliste",
    ]);
    expect(myPages.match("/admin")).toBe(false);
  });

  it("rører ikke grunnavets grupper (samme referanser)", () => {
    const adminNav = buildNav(true);
    for (const item of adminNav) {
      if (item.kind === "group" && item.label !== ADMIN_LABEL) {
        const base = BASE_NAV.find((b) => b.kind === "group" && b.label === item.label);
        expect(item).toBe(base);
      }
    }
  });
});

describe("badgeCountForHref", () => {
  const counts = { gaps: 7, questions: 2, images: 4, total: 13 };

  it("gir riktig tall for seksjonene med indikator", () => {
    expect(badgeCountForHref("/admin/gaps", counts)).toBe(7);
    expect(badgeCountForHref("/admin/sporsmal", counts)).toBe(2);
    expect(badgeCountForHref("/admin/bilder", counts)).toBe(4);
  });

  it("gir 0 for seksjoner uten indikator og ukjente stier", () => {
    expect(badgeCountForHref("/admin", counts)).toBe(0);
    expect(badgeCountForHref("/admin/sources", counts)).toBe(0);
    expect(badgeCountForHref("/finnes-ikke", counts)).toBe(0);
    expect(badgeCountForHref("/admin/gaps", EMPTY_ADMIN_TASK_COUNTS)).toBe(0);
  });
});

describe("leafActive", () => {
  it("treffer eksakt sti og undersider, men ikke søsken", () => {
    expect(leafActive("/admin", "/admin")).toBe(true);
    expect(leafActive("/admin/gaps", "/admin")).toBe(true);
    expect(leafActive("/administrasjon", "/admin")).toBe(false);
    expect(leafActive("/konto", "/admin")).toBe(false);
  });
});
