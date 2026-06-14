/**
 * Dyrevelferds-innhentingsagent (ADR 0075): mapper en animalsk ingrediens til en velferdsrubrikk og
 * utvider det kildebelagte korpuset – slik at ingrediensen faktisk får HENTET dyrevelferdsdata
 * (wq_*-delskårer), i stedet for å stå uten velferdsvurdering.
 *
 *   pnpm --filter @etisk-mat/impact acquire-welfare -- --ingredient ing-mvt-X \
 *     [--species dairy_cattle] [--dry-run]
 *
 * - Velferd er rubrikk-drevet (ikke et datasett): rubrikken `welfare-rubric-cattle@0.1.0` avbilder
 *   norske, kildebelagte velferdsfakta (Animalia + regelverk) til wq_*. Foreløpig finnes kun melkeku-
 *   rubrikken her; fisk/verpehøns har egne rubrikker, og gris/slaktekylling får egne senere.
 * - Mappingen skrives til fixtures/acquired-welfare-selection.json (committes). Ingen nettverk.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  cattleWelfareEvidenceByIngredientId,
  CattleWelfareSelectionSchema,
  NON_NORWEGIAN_DAIRY_IDS,
} from "../index";

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

const ACQUIRED_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "fixtures",
  "acquired-welfare-selection.json",
);

const SUPPORTED_SPECIES = ["dairy_cattle"];

function main(): number {
  const ingredientId = arg("ingredient");
  const species = arg("species") ?? "dairy_cattle";
  const dryRun = process.argv.includes("--dry-run");
  if (!ingredientId) {
    console.error("Bruk: acquire-welfare --ingredient <id> [--species dairy_cattle] [--dry-run]");
    return 1;
  }
  if (!SUPPORTED_SPECIES.includes(species)) {
    console.error(
      `Ukjent/ikke-støttet art «${species}». Støttet nå: ${SUPPORTED_SPECIES.join(", ")} ` +
        "(fisk/verpehøns har egne rubrikker; gris/slaktekylling krever ny rubrikk).",
    );
    return 1;
  }
  if (NON_NORWEGIAN_DAIRY_IDS.has(ingredientId)) {
    console.error(
      `${ingredientId} er en kjent ikke-norsk meierivare (f.eks. italiensk parmesan). Melkeku-rubrikken ` +
        "bygger på norske velferdsfakta og gjelder ikke – avvist (heller hull enn feil provenans).",
    );
    return 1;
  }
  if (cattleWelfareEvidenceByIngredientId.has(ingredientId)) {
    console.log(`${ingredientId} har allerede melkeku-velferd. Ingenting å gjøre.`);
    return 0;
  }

  console.log(`Ny melkeku-velferdsmapping: ${ingredientId} → welfare-rubric-cattle@0.1.0 (5 wq_*-delskårer).`);
  if (dryRun) {
    console.log("TØRRKJØRING – ingenting skrevet.");
    return 0;
  }

  const acquired: { ingredientId: string }[] = JSON.parse(readFileSync(ACQUIRED_PATH, "utf8"));
  acquired.push({ ingredientId });
  CattleWelfareSelectionSchema.array().parse(acquired); // revalider
  writeFileSync(ACQUIRED_PATH, `${JSON.stringify(acquired, null, 2)}\n`, "utf8");
  console.log(
    "Skrev mapping til fixtures/acquired-welfare-selection.json. Husk å committe. Kjør " +
      "«pnpm --filter @etisk-mat/web sync:recipes» hvis en publisert oppskrift berøres.",
  );
  return 0;
}

process.exitCode = main();
