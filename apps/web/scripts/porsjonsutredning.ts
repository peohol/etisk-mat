// Verktøyet bak utredningen av porsjonssystemet (docs/plans/porsjonssystem/). Leser bare committede filer.
//   pnpm porsjoner:utred uttrekk           beregnede tall per oppskrift → uttrekk.generated.json
//   pnpm porsjoner:utred simuler [fil]     simulering.md og revisjon.md fra vurderingen
//   pnpm porsjoner:utred sjekk <fil>       kontrollerer formatet på en vurdering (standard: vurdering.json)
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  committedCookedForm,
  committedRecipeView,
  committedSiteRecipes,
  committedSiteViews,
  corpus,
} from "../src/lib/committed-basis";
import { PortionAssessment } from "../src/lib/portion-assessment";
import { revisionTable, simulateDish, simulationReport } from "../src/lib/portion-simulation";
import { portionFacts, sourceExtracts, type PortionFacts } from "../src/lib/portion-study";

const DIR = fileURLToPath(new URL("../../../docs/plans/porsjonssystem/", import.meta.url));
const [command, file] = process.argv.slice(2).filter((arg) => arg !== "--");

function allFacts(): PortionFacts[] {
  const siteViews = new Map(committedSiteViews().map((view) => [view.id, view]));
  const extracts = sourceExtracts();
  return corpus
    .map((recipe) =>
      portionFacts(
        siteViews.get(recipe.id) ?? committedRecipeView(recipe),
        recipe,
        extracts.get(recipe.id),
        siteViews.has(recipe.id),
      ),
    )
    .sort((a, b) => Number(b.onSite) - Number(a.onSite) || a.title.localeCompare(b.title, "nb"));
}

function readAssessment(): PortionAssessment {
  const from = file
    ? path.resolve(process.env.INIT_CWD ?? process.cwd(), file)
    : `${DIR}vurdering.json`;
  return PortionAssessment.parse(JSON.parse(readFileSync(from, "utf8")));
}

if (command === "uttrekk") {
  writeFileSync(
    `${DIR}uttrekk.generated.json`,
    `${JSON.stringify({ recipes: allFacts() }, null, 2)}\n`,
  );
} else if (command === "sjekk") {
  const assessed = new Set(readAssessment().recipes.map(({ recipeId }) => recipeId));
  const missing = allFacts().filter(({ recipeId, onSite }) => onSite && !assessed.has(recipeId));
  console.log(`Formatet er riktig. ${assessed.size} oppskrifter er vurdert.`);
  if (missing.length > 0)
    console.log(`Mangler fra nettstedet: ${missing.map(({ title }) => title).join(", ")}.`);
} else if (command === "simuler") {
  const assessment = readAssessment();
  const recipes = new Map(committedSiteRecipes().map((recipe) => [recipe.id, recipe]));
  const dishes = assessment.recipes
    .flatMap((assessed) => {
      const recipe = recipes.get(assessed.recipeId);
      return recipe
        ? [simulateDish(recipe, assessed, assessment, committedRecipeView, committedCookedForm)]
        : [];
    })
    .sort((a, b) => a.title.localeCompare(b.title, "nb"));
  writeFileSync(
    `${DIR}simulering.md`,
    simulationReport(dishes, assessment.references, recipes, committedRecipeView),
  );
  writeFileSync(`${DIR}revisjon.md`, revisionTable(dishes));
} else {
  console.error("Bruk: pnpm porsjoner:utred uttrekk | sjekk [fil] | simuler [fil]");
  process.exitCode = 1;
}
