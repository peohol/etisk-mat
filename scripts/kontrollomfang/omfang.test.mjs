import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { beregnOmfang, lesWorkspace, påvirkerWebDrift, sporedeFiler } from "./omfang.mjs";

const rot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/** Liten syntetisk workspace: web ← agent-api ← repository ← domain, worker ← domain. */
const pakke = (dir, navn, avhengigheter, ekstra = {}) => ({
  dir,
  navn,
  avhengigheter,
  leser: [],
  harTester: true,
  harPgTester: false,
  harTypecheck: true,
  vercel: false,
  ...ekstra,
});
const ws = {
  pakker: [
    pakke("packages/domain", "@x/domain", []),
    pakke("packages/repository", "@x/repository", ["@x/domain"], {
      harPgTester: true,
      leser: ["data/pipeline/"],
    }),
    pakke("packages/agent-api", "@x/agent-api", ["@x/repository"]),
    pakke("packages/adr", "@x/adr", [], { leser: ["*"] }),
    pakke("apps/web", "@x/web", ["@x/agent-api", "@x/domain"], {
      vercel: true,
      leser: ["data/pipeline/"],
    }),
    pakke("apps/worker", "@x/worker", ["@x/domain"]),
  ],
};

describe("beregnOmfang", () => {
  it("dokumentasjon: bare ADR-sjekken, ingen apptester, bygg eller database", () => {
    const o = beregnOmfang(["docs/adr/x.md", "TODO.md", "packages/domain/README.md"], ws);
    expect(o).toMatchObject({
      kategori: "dokumentasjon",
      lint: false,
      typecheck: [],
      database: false,
      byggWeb: false,
    });
    expect(o.test).toEqual(["packages/adr"]);
  });

  it("design: bygger web-appen uten funksjons- eller databasetester", () => {
    const o = beregnOmfang(["apps/web/src/app/globals.css"], ws);
    expect(o).toMatchObject({
      kategori: "design",
      lint: false,
      typecheck: [],
      database: false,
      byggWeb: true,
    });
    expect(o.test).toEqual(["packages/adr"]);
  });

  it("kode i web: lint, typecheck og test av web, bygg, ingen database", () => {
    const o = beregnOmfang(["apps/web/src/app/page.tsx"], ws);
    expect(o).toMatchObject({
      kategori: "funksjonell",
      lint: true,
      typecheck: ["apps/web"],
      database: false,
      byggWeb: true,
    });
  });

  it("felleskode tester alt som avhenger av den, inkludert databasen", () => {
    const o = beregnOmfang(["packages/domain/src/recipe.ts"], ws);
    expect(o.typecheck).toEqual([
      "apps/web",
      "apps/worker",
      "packages/agent-api",
      "packages/domain",
      "packages/repository",
    ]);
    expect(o).toMatchObject({ database: true, byggWeb: true });
  });

  it("vurderer hele PR-en: høyeste risiko blant filene avgjør", () => {
    const o = beregnOmfang(
      ["docs/a.md", "apps/web/src/app/globals.css", "apps/worker/src/x.ts"],
      ws,
    );
    expect(o.kategori).toBe("funksjonell");
    expect(o.typecheck).toEqual(["apps/worker"]);
    expect(o.byggWeb).toBe(true);
  });

  it("bare testfiler: pakken selv, ikke avhengige, ingen bygg", () => {
    const o = beregnOmfang(["packages/domain/src/recipe.test.ts"], ws);
    expect(o.typecheck).toEqual(["packages/domain"]);
    expect(o.byggWeb).toBe(false);
  });

  it("innhold i data/pipeline: tester pakkene som leser det, uten lint og typecheck", () => {
    const o = beregnOmfang(["data/pipeline/recipes/a.json"], ws);
    expect(o).toMatchObject({
      kategori: "innhold",
      lint: false,
      typecheck: [],
      database: true,
      byggWeb: false,
    });
    expect(o.test).toEqual([
      "apps/web",
      "packages/adr",
      "packages/agent-api",
      "packages/repository",
    ]);
  });

  it("data i en pakke typesjekker og tester pakken og de som avhenger av den, uten lint", () => {
    const o = beregnOmfang(["packages/domain/src/fixtures/a.json"], ws);
    expect(o).toMatchObject({ kategori: "innhold", lint: false, byggWeb: false });
    expect(o.test).toContain("apps/worker");
    expect(o.typecheck).toContain("apps/worker");
  });

  it("database, CI-oppsett, rotoppsett og ukjente filer gir full kontroll", () => {
    for (const fil of [
      "supabase/migrations/1.sql",
      ".github/workflows/ci.yml",
      "pnpm-lock.yaml",
      "noe-nytt.txt",
    ]) {
      const o = beregnOmfang([fil], ws);
      expect(o, fil).toMatchObject({
        kategori: "full",
        full: true,
        lint: true,
        database: true,
        byggWeb: true,
      });
      expect(o.test).toHaveLength(ws.pakker.length);
    }
  });

  it("tvunget full kontroll (natt) og tomt endringssett er fullt", () => {
    expect(beregnOmfang(["docs/a.md"], ws, { tvingFull: true }).full).toBe(true);
    expect(beregnOmfang([], ws).full).toBe(true);
  });
});

describe("påvirkerWebDrift (Vercel)", () => {
  it("hopper over endringer uten driftseffekt", () => {
    expect(
      påvirkerWebDrift(
        ["docs/a.md", "TODO.md", "supabase/migrations/1.sql", ".github/workflows/ci.yml"],
        ws,
      ),
    ).toBe(false);
    expect(
      påvirkerWebDrift(["apps/worker/src/x.ts", "apps/web/src/a.test.ts", "eslint.config.mjs"], ws),
    ).toBe(false);
  });

  it("bygger når appen, det den avhenger av, innholdet den leser eller byggoppsettet endres", () => {
    for (const fil of [
      "apps/web/src/app/page.tsx",
      "packages/repository/src/x.ts",
      "data/pipeline/recipes/a.json",
      "pnpm-lock.yaml",
      "ukjent.txt",
    ]) {
      expect(påvirkerWebDrift(["docs/a.md", fil], ws), fil).toBe(true);
    }
  });
});

describe("workspace i repoet", () => {
  const ekte = lesWorkspace(rot, sporedeFiler(rot));

  it("finner pakkene og nøyaktig én utrullet app", () => {
    expect(ekte.pakker.length).toBeGreaterThan(10);
    expect(ekte.pakker.filter((p) => p.vercel).map((p) => p.dir)).toEqual(["apps/web"]);
  });

  it("fasittestene (#603) kjører når fasiten, beregningen, mengdedata, priser eller klimabevis endres", () => {
    for (const fil of [
      "docs/scoring/fasit/tzatziki.json",
      "docs/scoring/fasit/grunnlag/klimabevis.json",
      "packages/scoring/src/mass.ts",
      "packages/domain/src/units.ts",
      "packages/matvaretabellen/src/fixtures/matvaretabellen-test-snapshot.json",
      "packages/density/src/fixtures/fao-infoods-density.json",
      "packages/public-data/src/kassalapp/fixtures/kassalapp-price-selection.json",
      "data/pipeline/recipes/recipe-tzatziki.json",
    ]) {
      expect(beregnOmfang([fil], ekte).test, fil).toContain("apps/web");
    }
  });

  it("web-appens `leser` dekker det Next sporer inn i utrullingen", () => {
    const web = ekte.pakker.find((p) => p.vercel);
    const nextConfig = readFileSync(path.join(rot, web.dir, "next.config.mjs"), "utf8");
    const sporet = [...nextConfig.matchAll(/"\.\.\/\.\.\/([^"*]+)\*\*"/g)].map((m) => m[1]);
    expect(sporet.length).toBeGreaterThan(0);
    for (const sti of sporet) expect(web.leser).toContain(sti);
  });
});
