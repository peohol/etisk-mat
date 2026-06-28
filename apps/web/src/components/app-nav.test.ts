import { describe, expect, it } from "vitest";
import { BASE_NAV, MY_PAGES_LABEL, buildNav, leafActive, type NavGroup } from "./app-nav";

function myPages(nav: ReturnType<typeof buildNav>): NavGroup {
  const group = nav.find(
    (item): item is NavGroup => item.kind === "group" && item.label === MY_PAGES_LABEL,
  );
  if (!group) throw new Error("Fant ikke «Mine sider»-gruppa i navet.");
  return group;
}

describe("buildNav", () => {
  it("legger ikke Admin-lenken inn for ikke-admins", () => {
    const nav = buildNav(false);
    // Grunnnavet returneres uendret (samme referanse) – ingen Admin noe sted.
    expect(nav).toBe(BASE_NAV);
    const hrefs = nav.flatMap((item) =>
      item.kind === "group" ? item.items.map((l) => l.href) : [item.href],
    );
    expect(hrefs).not.toContain("/admin");
  });

  it("henger «Admin» (tannhjul) først under «Mine sider» (nærmest menyknappen) for admins", () => {
    const group = myPages(buildNav(true));
    expect(group.items[0]).toEqual({ href: "/admin", label: "Admin", icon: "gear" });
    // De øvrige punktene står urørt etter Admin, i samme rekkefølge.
    expect(group.items.slice(1).map((l) => l.href)).toEqual([
      "/konto",
      "/favoritter",
      "/brukervurderinger",
      "/allergener",
      "/handleliste",
    ]);
  });

  it("merker «Mine sider» som aktiv på /admin-sider kun for admins", () => {
    expect(myPages(buildNav(true)).match("/admin")).toBe(true);
    expect(myPages(buildNav(true)).match("/admin/oppskrifter")).toBe(true);
    expect(myPages(buildNav(false)).match("/admin")).toBe(false);
  });

  it("beholder den opprinnelige match-logikken for «Mine sider»", () => {
    // Admin-varianten skal fortsatt matche de vanlige undersidene, ikke bare /admin.
    expect(myPages(buildNav(true)).match("/konto")).toBe(true);
    expect(myPages(buildNav(true)).match("/favoritter")).toBe(true);
    expect(myPages(buildNav(true)).match("/oppskrifter")).toBe(false);
  });

  it("rører ikke de andre gruppene", () => {
    const adminNav = buildNav(true);
    for (const item of adminNav) {
      if (item.kind === "group" && item.label !== MY_PAGES_LABEL) {
        const base = BASE_NAV.find((b) => b.kind === "group" && b.label === item.label);
        expect(item).toBe(base);
      }
    }
  });
});

describe("leafActive", () => {
  it("treffer eksakt sti og undersider, men ikke søsken", () => {
    expect(leafActive("/admin", "/admin")).toBe(true);
    expect(leafActive("/admin/pipeline", "/admin")).toBe(true);
    expect(leafActive("/administrasjon", "/admin")).toBe(false);
    expect(leafActive("/konto", "/admin")).toBe(false);
  });
});
