/**
 * Datainnhentingsagent for ernæring (ADR 0073): henter LIVE fra Matvaretabellens godkjente API og
 * utvider det kildebelagte korpuset med en ny ingrediens – slik at nye ingredienser faktisk får
 * næringsdata HENTET, i stedet for å stå som «mangler data».
 *
 *   pnpm --filter @etisk-mat/matvaretabellen acquire -- --name "Potet" [--food-id 06.003] \
 *     [--category grønnsak] [--dry-run]
 *
 * - Uten --food-id: matcher navnet mot katalogen. Trygt basisvare-treff hentes automatisk; usikre
 *   treff listes som kandidater (kjør på nytt med --food-id <kode>) – mappingen er kvalitetsgaten.
 * - Selve match-/skrive-logikken bor i `runNutritionAcquire` (delt med auto-innhentingen `acquire-gaps`).
 *
 * Kun strukturerte fakta fra én godkjent kilde; ingen fri crawling (ADR 0051).
 */
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Ingredient, IngredientCategory } from "@etisk-mat/domain";
import { fetchFoodsCatalogue } from "../api";
import { runNutritionAcquire } from "../acquireRunner";

const DRAFTS_DIR = fileURLToPath(
  new URL("../../../../data/pipeline/ingredients/", import.meta.url),
);

/** Utkastene i fil-pipelinen, så en ingrediens som alt finnes der, ikke hentes en gang til. */
const readPipelineIngredients = (): Ingredient[] =>
  readdirSync(DRAFTS_DIR)
    .filter((file) => file.endsWith(".json"))
    .map((file) => Ingredient.parse(JSON.parse(readFileSync(`${DRAFTS_DIR}${file}`, "utf8"))));

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

async function main(): Promise<number> {
  const name = arg("name");
  const foodId = arg("food-id");
  const categoryArg = arg("category");
  const dryRun = process.argv.includes("--dry-run");
  if (!name && !foodId) {
    console.error(
      'Bruk: acquire --name "<ingrediensnavn>" [--food-id <kode>] [--category <kat>] [--dry-run]',
    );
    return 1;
  }

  let category: IngredientCategory | undefined;
  if (categoryArg !== undefined) {
    const parsed = IngredientCategory.safeParse(categoryArg);
    if (!parsed.success) {
      console.error(
        `Ukjent kategori «${categoryArg}». Gyldige: ${IngredientCategory.options.join(", ")}.`,
      );
      return 1;
    }
    category = parsed.data;
  }

  const foods = await fetchFoodsCatalogue();
  console.log(`Hentet ${foods.length} matvarer fra Matvaretabellen.`);

  const result = await runNutritionAcquire({
    foods,
    pipelineIngredients: readPipelineIngredients(),
    ...(name !== undefined ? { name } : {}),
    ...(foodId !== undefined ? { foodId } : {}),
    ...(category !== undefined ? { category } : {}),
    dryRun,
  });

  switch (result.status) {
    case "no_match":
      console.error(result.message);
      return 1;
    case "ambiguous":
      console.error(
        `${result.message}\n` +
          (result.candidates ?? [])
            .map((c) => `  ${c.foodId}  ${c.foodName}  (score ${c.score.toFixed(0)})`)
            .join("\n"),
      );
      return 1;
    case "collision":
      console.error(result.message);
      return 1;
    case "already_present":
      console.log(`${result.message} Ingenting å gjøre.`);
      return 0;
    case "acquired":
      console.log(result.message);
      if (dryRun) {
        console.log("TØRRKJØRING – ingenting skrevet.");
        return 0;
      }
      console.log(
        "Skrev snapshot-rad + mapping. Husk å committe fixtures/. Web skårer oppskrifter live (ADR 0141–0143), så effekten slår inn ved neste visning – intet bundle-steg.",
      );
      return 0;
  }
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    console.error("Innhenting feilet:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
