// Verktøyet bak revisjonen av miljøskåringen (docs/scoring/miljorevisjon/). Endrer aldri appens tall.
//   pnpm miljo:utred simuler    simulering.md fra det frosne grunnlaget
//   pnpm miljo:utred grunnlag   fryser grunnlaget på nytt fra de committede filene (endrer alle resultatene)
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { extractBasis } from "../src/lib/environment-study/basis";
import {
  STUDY_DIR,
  readAgribalyseRows,
  readNorwegianClimate,
  readBasis,
  readPooreNemecekSpread,
  readReferenceDishes,
} from "../src/lib/environment-study/files";
import { studyReport } from "../src/lib/environment-study/report";

const [command] = process.argv.slice(2).filter((arg) => arg !== "--");

if (command === "grunnlag") {
  const commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();
  const ids = readReferenceDishes().flatMap(({ lines }) => lines.map((line) => line.ingredientId));
  const basis = extractBasis(commit, new Date().toISOString().slice(0, 10), ids);
  writeFileSync(`${STUDY_DIR}grunnlag.json`, `${JSON.stringify(basis)}\n`);
  console.log(`${basis.dishes.length} retter, ${basis.meals.length} måltider med tilbehør.`);
} else if (command === "simuler") {
  const report = studyReport(
    readBasis(),
    readReferenceDishes(),
    readPooreNemecekSpread(),
    readAgribalyseRows(),
    readNorwegianClimate(),
  );
  writeFileSync(`${STUDY_DIR}simulering.md`, report);
} else {
  throw new Error("Bruk: pnpm miljo:utred <simuler|grunnlag>");
}
