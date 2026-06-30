/**
 * Dyrevelferds-innhentingsagent (ADR 0075/0138): knytter en animalsk ingrediens til riktig
 * KILDEDYR, slik at ingrediensen får HENTET dyrevelferd (wq_*-delskårer) fra den dyrespesifikke
 * rubrikken i stedet for å stå uten velferdsvurdering.
 *
 *   pnpm --filter @etisk-mat/impact acquire-welfare -- --ingredient ing-mvt-X \
 *     --animal <melkeku|verpehøne|oppdrettslaks|sau|lam|geit> [--dry-run]
 *
 * - Velferd er rubrikk-drevet (ikke et datasett): kildedyret velger hvilken rubrikk som avbilder
 *   norske, kildebelagte velferdsfakta → wq_* (Animalia + regelverk; fisk via Fiskehelserapporten).
 *   Tallene er deterministiske (prinsipp 9); mappingen velger bare rubrikk.
 * - Mappingen skrives til fixtures/acquired-welfare-sources.json (committes). Ingen nettverk.
 * - `--species dairy_cattle` beholdes som bakoverkompatibelt alias for `--animal melkeku`.
 */
import { WelfareSourceAnimal } from "@etisk-mat/domain";
import { NON_NORWEGIAN_DAIRY_IDS, pipelineWelfareEvidenceByIngredientId } from "../index";
import { runWelfareAcquire } from "../acquireRunner";

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

/** Bakoverkompatibel oversettelse fra det gamle `--species`-flagget til kildedyr-vokabularet. */
const SPECIES_ALIAS: Record<string, WelfareSourceAnimal> = { dairy_cattle: "melkeku" };

function main(): number {
  const ingredientId = arg("ingredient");
  const animalArg = arg("animal") ?? (arg("species") ? SPECIES_ALIAS[arg("species")!] : undefined);
  const dryRun = process.argv.includes("--dry-run");
  if (!ingredientId) {
    console.error(
      "Bruk: acquire-welfare --ingredient <id> --animal <melkeku|verpehøne|oppdrettslaks|sau|lam|geit> [--dry-run]",
    );
    return 1;
  }
  const parsedAnimal = WelfareSourceAnimal.safeParse(animalArg);
  if (!parsedAnimal.success) {
    console.error(
      `Ukjent/manglende kildedyr «${animalArg ?? ""}». Gyldige: ${WelfareSourceAnimal.options.join(", ")} ` +
        "(gris/slaktekylling har ennå ingen rubrikk → forblir «Ikke vurdert», ADR 0135).",
    );
    return 1;
  }
  const sourceAnimal = parsedAnimal.data;

  // Norsk-spesifikk vakt for melkeku-rubrikken: kjente ikke-norske meierivarer (f.eks. italiensk
  // parmesan) bygger på norske velferdsfakta som ikke gjelder – avvis (heller hull enn feil provenans).
  if (sourceAnimal === "melkeku" && NON_NORWEGIAN_DAIRY_IDS.has(ingredientId)) {
    console.error(
      `${ingredientId} er en kjent ikke-norsk meierivare. Melkeku-rubrikken bygger på norske ` +
        "velferdsfakta og gjelder ikke – avvist (heller hull enn feil provenans).",
    );
    return 1;
  }
  if (pipelineWelfareEvidenceByIngredientId.has(ingredientId)) {
    console.log(`${ingredientId} har allerede en kildedyr-mapping. Ingenting å gjøre.`);
    return 0;
  }

  const result = runWelfareAcquire({ ingredientId, sourceAnimal, dryRun });
  if (result.status === "already_present") {
    console.log(`${result.message} Ingenting å gjøre.`);
    return 0;
  }
  console.log(`Ny kildedyr-mapping: ${result.message} (5 wq_*-delskårer)`);
  if (dryRun) {
    console.log("TØRRKJØRING – ingenting skrevet.");
    return 0;
  }
  console.log(
    "Skrev mapping til fixtures/acquired-welfare-sources.json. Husk å committe. Web skårer oppskrifter " +
      "live (ADR 0141–0143), så effekten slår inn ved neste visning – intet bundle-steg.",
  );
  return 0;
}

process.exitCode = main();
