// `pnpm kontroll`: kjører lokalt det samme kontrollutvalget som CI vil velge for endringene dine
// (committet og ucommittet, mot origin/main). Bygg og databasejobb overlates til CI; databasetestene
// kjøres likevel lokalt når DATABASE_URL er satt. ADR 20261212-d125.

import { execFileSync, spawnSync } from "node:child_process";
import { beregnOmfang, endredeFiler, lesWorkspace, sporedeFiler } from "./omfang.mjs";

const rot = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
const git = (...args) =>
  execFileSync("git", args, { cwd: rot, encoding: "utf8" }).split("\n").filter(Boolean);
const base = git("merge-base", process.env.KONTROLLOMFANG_BASE ?? "origin/main", "HEAD")[0];
const filer = [
  ...new Set([
    ...endredeFiler(rot, base, "HEAD"),
    ...git("diff", "--name-only", "HEAD"),
    ...git("ls-files", "--others", "--exclude-standard"),
  ]),
];

if (filer.length === 0) {
  console.log("Ingen endringer mot origin/main – ingenting å kontrollere.");
  process.exit(0);
}
const omfang = beregnOmfang(filer, lesWorkspace(rot, sporedeFiler(rot)));
console.log(`Kontrollomfang: ${omfang.kategori} (${filer.length} endrede filer)`);

const steg = [];
if (omfang.lint) steg.push(["pnpm", ["lint"]]);
if (omfang.full) steg.push(["pnpm", ["typecheck"]]);
else if (omfang.typecheck.length)
  steg.push([
    "pnpm",
    ["-r", "--if-present", ...omfang.typecheck.flatMap((d) => ["--filter", `./${d}`]), "typecheck"],
  ]);
if (omfang.full) steg.push(["pnpm", ["test"]]);
else if (omfang.test.length)
  steg.push(["pnpm", ["vitest", "run", ...omfang.test.map((d) => `${d}/`)]]);
// Postgres-testene deler tabeller og må kjøres serielt; de vanlige stegene kjøres derfor uten
// DATABASE_URL (da hopper *.pg.test.ts over seg selv), og databasetestene i et eget, serielt steg.
const { DATABASE_URL, ...utenDatabase } = process.env;
const database =
  omfang.database && DATABASE_URL ? [["pnpm", ["test:supabase-import"], process.env]] : [];

let feil = 0;
for (const [kommando, args, env = utenDatabase] of [...steg, ...database]) {
  console.log(`\n$ ${kommando} ${args.join(" ")}`);
  feil += spawnSync(kommando, args, { cwd: rot, stdio: "inherit", env }).status === 0 ? 0 : 1;
}
if (omfang.byggWeb) console.log("\nBygg av web-appen tas i CI.");
if (omfang.database && !DATABASE_URL)
  console.log("Databasejobben (migrasjoner + Postgres-tester) tas i CI.");
process.exit(feil > 0 ? 1 : 0);
