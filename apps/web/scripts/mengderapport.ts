// Rapport over praktiske mengder i alle publiserte oppskrifter (#998). Kjøres med `pnpm mengder:rapport`.
//   pnpm mengder:rapport                  oppsummering
//   pnpm mengder:rapport auberginepanne   alle linjene i én oppskrift
//   pnpm mengder:rapport --ut rapport.md  hele rapporten til fil
import { writeFileSync } from "node:fs";
import path from "node:path";
import { quantityReport, type ReportLine } from "../src/lib/quantity-report";
import { recipeViews } from "../src/lib/recipe-data.fixtures";

const args = process.argv.slice(2).filter((arg) => arg !== "--");
const outIndex = args.indexOf("--ut");
const outFile = outIndex >= 0 ? args.splice(outIndex, 2)[1] : undefined;
const [filter] = args;
const views = recipeViews.filter(
  ({ title }) => filter === undefined || title.toLowerCase().includes(filter.toLowerCase()),
);
const { lines, recipes, texts } = quantityReport(views);

const percent = (value: number | undefined) =>
  value === undefined
    ? "ukjent"
    : `${value > 0 ? "+" : ""}${(value * 100).toFixed(1).replace(".", ",")} %`;
const table = (head: readonly string[], rows: readonly (readonly string[])[]) =>
  [
    head,
    head.map(() => "---"),
    ...rows.map((row) => row.map((cell) => cell.replaceAll("|", "\\|"))),
  ]
    .map((row) => `| ${row.join(" | ")} |`)
    .join("\n");
const lineRow = (line: ReportLine) => [
  line.recipe,
  String(line.servings),
  line.name,
  line.original,
  line.theoretical,
  line.shown,
  percent(line.deviation),
  line.reason,
  line.flags.join(", "),
];
const LINE_HEAD = [
  "Oppskrift",
  "Porsjoner",
  "Ingrediens",
  "Original",
  "Nøyaktig",
  "Vises",
  "Avvik",
  "Grunn",
  "Merknad",
];

const flags = new Map<string, number>();
for (const line of lines)
  for (const flag of line.flags) flags.set(flag, (flags.get(flag) ?? 0) + 1);
const known = (measure: "mass" | "energy") =>
  recipes.flatMap((recipe) => (recipe[measure] === undefined ? [] : [recipe[measure]]));
const summary = (values: number[]) =>
  `snitt ${percent(values.reduce((sum, value) => sum + value, 0) / (values.length || 1))}, største ${percent(
    values.reduce((most, value) => (Math.abs(value) > Math.abs(most) ? value : most), 0),
  )}, over 8 %: ${values.filter((value) => Math.abs(value) > 0.08).length} av ${values.length}`;

const parts = [
  "# Praktiske mengder",
  `${views.length} oppskrifter, ${lines.length} linjer.`,
  [...flags]
    .sort((a, b) => b[1] - a[1])
    .map(([flag, count]) => `- ${flag}: ${count}`)
    .join("\n"),
  `Hele retten, vekt: ${summary(known("mass"))}`,
  `Hele retten, energi: ${summary(known("energy"))}`,
  "## Retter der helheten avviker over 8 %",
  table(
    ["Oppskrift", "Porsjoner", "Vekt", "Energi"],
    recipes
      .filter(({ mass = 0, energy = 0 }) => Math.max(Math.abs(mass), Math.abs(energy)) > 0.08)
      .map(({ recipe, servings, mass, energy }) => [
        recipe,
        String(servings),
        percent(mass),
        percent(energy),
      ]),
  ),
  "## Bør ses på",
  table(
    LINE_HEAD,
    lines
      .filter(({ flags: found }) =>
        found.some((flag) => flag !== "ikke klassifisert" && flag !== "mangler vekt"),
      )
      .map(lineRow),
  ),
  "## Tall i notater og steg",
  table(
    ["Oppskrift", "Tall", "Svar", "Tekst", "Ved 6 porsjoner"],
    texts.map(({ recipe, amount, role, text, at6 }) => [recipe, amount, role, text, at6]),
  ),
];
if (filter !== undefined || outFile !== undefined)
  parts.push("## Alle linjene", table(LINE_HEAD, lines.map(lineRow)));

const markdown = `${parts.join("\n\n")}\n`;
if (outFile === undefined) console.log(markdown);
else writeFileSync(path.resolve(process.env.INIT_CWD ?? process.cwd(), outFile), markdown);
