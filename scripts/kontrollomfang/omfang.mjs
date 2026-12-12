// Risikobasert kontrollomfang (ADR 20261212-d125): avgjør ut fra HELE endringssettet hvilke
// kontroller CI skal kjøre, og om Vercel skal bygge. Ren Node uten avhengigheter, fordi den kjøres
// før `pnpm install` (CI) og i Vercels «Ignored Build Step».
//
// Pakkegrafen leses dynamisk fra workspace-pakkenes package.json. En pakke som leser filer UTENFOR
// sin egen mappe (f.eks. data/pipeline/) oppgir det i `"kontrollomfang": { "leser": [...] }`.
// Ved tvil velges bredere kontroll: ukjente filer gir full kontroll.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

/** Filer i repo-roten som styrer bygg, avhengigheter eller testoppsett for alle pakker. */
const ROTFILER_FULL = new Set([
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "tsconfig.base.json",
  "eslint.config.mjs",
  "vitest.config.ts",
  ".npmrc",
  ".nvmrc",
]);

/** Kataloger med verktøy/oppsett som gjelder hele repoet (inkludert denne klassifiseringen). */
const INFRA_PREFIKS = [".github/", "scripts/"];

/** Dokumentasjon og arbeidsmateriale uten driftseffekt. */
const DOK_PREFIKS = ["docs/", "design/", "sources/", ".claude/"];
const DOK_ROTFILER = new Set([
  ".editorconfig",
  ".env.example",
  ".gitignore",
  ".prettierignore",
  ".prettierrc.json",
]);

const DESIGN_FIL = /\.(css|svg|png|jpe?g|webp|gif|ico|woff2?)$/i;
const TESTFIL = /\.test\.(ts|tsx|mjs)$/;
const PG_TESTFIL = /\.pg\.test\.(ts|mjs)$/;
const KONFIG_JSON = /(^|\/)(package|tsconfig[^/]*)\.json$/;

/** Rekkefølgen er stigende risiko; PR-ens kategori er den høyeste blant filene. */
export const KATEGORIER = ["dokumentasjon", "design", "innhold", "funksjonell", "full"];

/** Leser workspace-pakkene og avhengighetsgrafen. `filer` = sporede filer (git ls-files). */
export function lesWorkspace(rot, filer) {
  const mønstre = readFileSync(path.join(rot, "pnpm-workspace.yaml"), "utf8")
    .split("\n")
    .map((linje) => linje.match(/^\s*-\s*["']?([^"'#]+?)\/\*["']?\s*$/)?.[1])
    .filter(Boolean);
  const kataloger = [
    ...new Set(
      filer
        .map((fil) => fil.match(/^([^/]+\/[^/]+)\/package\.json$/)?.[1])
        .filter((dir) => dir && mønstre.includes(dir.split("/")[0])),
    ),
  ].sort();

  const pakker = kataloger.map((dir) => {
    const pkg = JSON.parse(readFileSync(path.join(rot, dir, "package.json"), "utf8"));
    const egne = filer.filter((fil) => fil.startsWith(`${dir}/`));
    return {
      dir,
      navn: pkg.name,
      avhengigheter: Object.keys({
        ...pkg.dependencies,
        ...pkg.devDependencies,
        ...pkg.peerDependencies,
      }),
      leser: pkg.kontrollomfang?.leser ?? [],
      harTester: egne.some((fil) => TESTFIL.test(fil)),
      harPgTester: egne.some((fil) => PG_TESTFIL.test(fil)),
      harTypecheck: Boolean(pkg.scripts?.typecheck),
      // Pakken som rulles ut på Vercel (prosjektets rotmappe har vercel.json).
      vercel: egne.includes(`${dir}/vercel.json`),
    };
  });
  const navn = new Set(pakker.map((p) => p.navn));
  for (const pakke of pakker) pakke.avhengigheter = pakke.avhengigheter.filter((a) => navn.has(a));
  return { pakker };
}

function pakkeFor(fil, ws) {
  return ws.pakker.find((p) => fil.startsWith(`${p.dir}/`));
}

/** Pakken selv + alle som (transitivt) avhenger av den. */
function medAvhengige(dirs, ws) {
  const resultat = new Set(dirs);
  let endret = true;
  while (endret) {
    endret = false;
    for (const p of ws.pakker) {
      if (resultat.has(p.dir)) continue;
      if (p.avhengigheter.some((a) => resultat.has(ws.pakker.find((q) => q.navn === a)?.dir))) {
        resultat.add(p.dir);
        endret = true;
      }
    }
  }
  return resultat;
}

/** Pakken selv + alt den (transitivt) avhenger av. */
export function medAvhengigheter(dir, ws) {
  const resultat = new Set([dir]);
  const kø = [dir];
  while (kø.length > 0) {
    const neste = kø.pop();
    const pakke = ws.pakker.find((p) => p.dir === neste);
    for (const avh of pakke?.avhengigheter ?? []) {
      const avhDir = ws.pakker.find((p) => p.navn === avh)?.dir;
      if (avhDir && !resultat.has(avhDir)) {
        resultat.add(avhDir);
        kø.push(avhDir);
      }
    }
  }
  return resultat;
}

function leserFil(pakke, fil) {
  return pakke.leser.some((mønster) => mønster === "*" || fil.startsWith(mønster));
}

/**
 * Klassifiserer én fil: `type` er risikokategorien, `pakke` eier-pakken (om noen), `grunn` en
 * kort forklaring til oppsummeringen.
 */
export function klassifiserFil(fil, ws) {
  if (fil.startsWith("supabase/"))
    return { type: "full", database: true, grunn: "database/migrasjoner" };
  if (ROTFILER_FULL.has(fil)) return { type: "full", grunn: "felles bygg-/testoppsett" };
  if (INFRA_PREFIKS.some((p) => fil.startsWith(p))) return { type: "full", grunn: "CI og verktøy" };
  if (fil.startsWith("data/")) return { type: "innhold", grunn: "innhold i den kjørende appen" };

  const pakke = pakkeFor(fil, ws);
  if (pakke) {
    if (/(^|\/)README\.md$/.test(fil)) return { type: "dokumentasjon", grunn: "dokumentasjon" };
    if (DESIGN_FIL.test(fil)) return { type: "design", pakke, grunn: "stil/bilde" };
    if (fil.endsWith(".json") && !KONFIG_JSON.test(fil))
      return { type: "innhold", pakke, grunn: "data" };
    const bareTest = TESTFIL.test(fil) || fil.startsWith(`${pakke.dir}/e2e/`);
    return { type: "funksjonell", pakke, bareTest, grunn: bareTest ? "test" : "kode" };
  }

  if (
    DOK_PREFIKS.some((p) => fil.startsWith(p)) ||
    DOK_ROTFILER.has(fil) ||
    (!fil.includes("/") && fil.endsWith(".md"))
  ) {
    return { type: "dokumentasjon", grunn: "dokumentasjon" };
  }
  return { type: "full", grunn: "ukjent filtype – bred kontroll ved tvil" };
}

/**
 * Beregner kontrollomfanget for et endringssett.
 * Returnerer kategori, hvilke kontroller som kjøres (og for hvilke pakker), og begrunnelser.
 */
export function beregnOmfang(endredeFiler, ws, { tvingFull = false, grunn } = {}) {
  const filer = endredeFiler.map((fil) => ({ fil, ...klassifiserFil(fil, ws) }));
  const nivå = Math.max(0, ...filer.map((f) => KATEGORIER.indexOf(f.type)));
  const full = tvingFull || filer.length === 0 || nivå === KATEGORIER.indexOf("full");
  const alle = ws.pakker.map((p) => p.dir);

  const kodePakker = new Set(); // endret kode: lint + typecheck + test
  const typePakker = new Set(); // JSON-data som koden importerer: typecheck + test
  const testPakker = new Set(); // tester
  const byggPakker = new Set(); // endret kjøretidskode eller stil (ikke bare tester)
  for (const f of filer) {
    if (f.type === "funksjonell") {
      for (const dir of f.bareTest ? [f.pakke.dir] : medAvhengige([f.pakke.dir], ws))
        kodePakker.add(dir);
      if (!f.bareTest) byggPakker.add(f.pakke.dir);
    } else if (f.type === "innhold" && f.pakke) {
      // Data i en pakke (fixturer, genererte JSON) importeres av koden og typesjekkes derfor også.
      for (const dir of medAvhengige([f.pakke.dir], ws)) typePakker.add(dir);
    } else if (f.type === "design") {
      byggPakker.add(f.pakke.dir);
    }
    // Pakker som leser filer utenfor egen mappe (f.eks. data/pipeline/ eller hele repoet for ADR-sjekken).
    const lesere = ws.pakker.filter((p) => p !== f.pakke && leserFil(p, f.fil)).map((p) => p.dir);
    for (const dir of medAvhengige(lesere, ws)) testPakker.add(dir);
  }
  for (const dir of kodePakker) typePakker.add(dir);
  for (const dir of typePakker) testPakker.add(dir);

  const pakke = (dir) => ws.pakker.find((p) => p.dir === dir);
  const typecheck = full ? alle : [...typePakker].sort();
  const test = full ? alle : [...testPakker].sort();
  const web = ws.pakker.find((p) => p.vercel);
  const webBerørt = (dirs) =>
    web !== undefined && dirs.some((dir) => medAvhengigheter(web.dir, ws).has(dir));

  return {
    kategori: full ? "full" : KATEGORIER[nivå],
    full,
    lint: full || kodePakker.size > 0,
    typecheck: typecheck.filter((dir) => pakke(dir)?.harTypecheck),
    test: test.filter((dir) => pakke(dir)?.harTester),
    database: full || filer.some((f) => f.database) || test.some((dir) => pakke(dir)?.harPgTester),
    byggWeb: full || webBerørt([...byggPakker]),
    begrunnelse: grunn ?? oppsummerGrunner(filer),
  };
}

function oppsummerGrunner(filer) {
  const telling = new Map();
  for (const f of filer) {
    const nøkkel = `${f.type}: ${f.grunn}`;
    telling.set(nøkkel, (telling.get(nøkkel) ?? 0) + 1);
  }
  return [...telling].map(
    ([nøkkel, antall]) => `${nøkkel} (${antall} ${antall === 1 ? "fil" : "filer"})`,
  );
}

/**
 * Om endringene kan påvirke den kjørende web-appen (Vercel). Bygg ved tvil.
 * Kjøretidsfiler = web og pakkene den avhenger av (unntatt tester/README), filer web-appen leser
 * utenfor pakkene (`kontrollomfang.leser` i apps/web, samme som Next-tracingen), og felles byggoppsett.
 */
export function påvirkerWebDrift(endredeFiler, ws) {
  const web = ws.pakker.find((p) => p.vercel);
  if (!web) return true;
  const kjøretid = medAvhengigheter(web.dir, ws);
  const ikkeByggrelevant = new Set(["eslint.config.mjs", "vitest.config.ts"]);
  return endredeFiler.some((fil) => {
    const f = klassifiserFil(fil, ws);
    if (f.pakke) {
      return kjøretid.has(f.pakke.dir) && f.type !== "dokumentasjon" && !f.bareTest;
    }
    if (leserFil(web, fil)) return true;
    if (f.type === "dokumentasjon" || ikkeByggrelevant.has(fil) || fil.startsWith("supabase/"))
      return false;
    if (INFRA_PREFIKS.some((p) => fil.startsWith(p))) return false;
    return f.type === "full"; // rotoppsett (lockfil, tsconfig …) og ukjente filer bygges
  });
}

/** Endrede filer mellom to commits (git må ha begge). */
export function endredeFiler(rot, fra, til = "HEAD") {
  return execFileSync("git", ["diff", "--name-only", "--no-renames", fra, til], {
    cwd: rot,
    encoding: "utf8",
  })
    .split("\n")
    .filter(Boolean);
}

export function sporedeFiler(rot) {
  return execFileSync("git", ["ls-files"], {
    cwd: rot,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  })
    .split("\n")
    .filter(Boolean);
}
