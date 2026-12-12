// Kontrollomfang for GitHub Actions (ADR 20261212-d125). Skriver utdata til $GITHUB_OUTPUT og en
// lesbar oversikt til $GITHUB_STEP_SUMMARY: hva som kjøres, og hvorfor resten er utelatt.
//
//   node scripts/kontrollomfang/ci.mjs            # PR: hele PR-ens endringer (HEAD^1 = main ved flettetidspunktet)
//   KONTROLLOMFANG=full node scripts/...           # tvungen full kontroll (natt, manuell kjøring, push)

import { appendFileSync } from "node:fs";
import { beregnOmfang, endredeFiler, lesWorkspace, sporedeFiler } from "./omfang.mjs";

const rot = process.cwd();
const ws = lesWorkspace(rot, sporedeFiler(rot));
const tvingFull = process.env.KONTROLLOMFANG === "full";
const filer = tvingFull ? [] : endredeFiler(rot, process.env.KONTROLLOMFANG_BASE ?? "HEAD^1");
const omfang = beregnOmfang(filer, ws, {
  tvingFull,
  grunn: tvingFull ? ["full regresjonstest (planlagt, manuell eller tvungen kjøring)"] : undefined,
});

// Pakkekataloger brukes som argumenter i skallet; avvis alt som ikke er et enkelt katalognavn.
const trygg = (dirs) => dirs.filter((dir) => /^[a-z0-9._-]+\/[a-z0-9._-]+$/i.test(dir));
const typecheck = trygg(omfang.typecheck);
const test = trygg(omfang.test);

const utdata = {
  kategori: omfang.kategori,
  full: omfang.full,
  lint: omfang.lint,
  typecheck: omfang.full ? "alle" : typecheck.map((dir) => `--filter ./${dir}`).join(" "),
  test: omfang.full ? "alle" : test.map((dir) => `${dir}/`).join(" "),
  database: omfang.database,
  bygg_web: omfang.byggWeb,
};

const ja = (verdi, hva) => (verdi ? `✅ ${hva}` : "➖ utelatt");
const liste = (dirs) => (omfang.full ? "alle pakker" : dirs.length ? dirs.join(", ") : "");
const oversikt = [
  `## Kontrollomfang: ${omfang.kategori}`,
  "",
  `Vurdert ut fra ${tvingFull ? "tvungen full kontroll" : `${filer.length} endrede filer i hele PR-en`}:`,
  ...omfang.begrunnelse.map((linje) => `- ${linje}`),
  "",
  "| Kontroll | Kjøres |",
  "| --- | --- |",
  `| Lint | ${ja(omfang.lint, "hele repoet")} |`,
  `| Typecheck | ${ja(omfang.full || typecheck.length > 0, liste(typecheck))} |`,
  `| Tester | ${ja(omfang.full || test.length > 0, liste(test))} |`,
  `| Database (migrasjoner + Postgres-tester) | ${ja(omfang.database, "ja")} |`,
  `| Bygg av web-appen | ${ja(omfang.byggWeb, "ja")} |`,
  ...(omfang.full
    ? []
    : [
        "",
        "Utelatte kontroller er ikke berørt: ingen endret kode i pakkene eller i det de avhenger av, " +
          "og ingen endrede filer de leser. Full regresjonstest kjøres hver natt på main.",
      ]),
].join("\n");

console.log(oversikt);
if (process.env.GITHUB_OUTPUT) {
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    Object.entries(utdata)
      .map(([k, v]) => `${k}=${v}\n`)
      .join(""),
  );
}
if (process.env.GITHUB_STEP_SUMMARY)
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${oversikt}\n`);
