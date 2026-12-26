/**
 * Miljødata-innhentingsagent (ADR 0074): mapper en ingrediens til en Poore & Nemecek-produktkategori
 * og utvider det kildebelagte korpuset – slik at ingrediensen faktisk får HENTET miljødata (klima,
 * areal, forsuring, eutrofiering, knapphetsvektet vann), i stedet for å stå som «mangler data».
 *
 *   pnpm --filter @etisk-mat/impact acquire-environment -- --ingredient ing-mvt-lok \
 *     [--product "Onions & Leeks"] [--name "Løk"] [--category grønnsak] \
 *     [--label "Løk (Onions & Leeks)"] [--rationale "..."] [--dry-run]
 *
 * - Uten --product: foreslår en P&N-kategori ut fra navn/kategori (best-effort). P&N har grove
 *   kategorier, så forslaget er en kvalitetsgate som bør reviewes; ved tvil oppgi --product eksplisitt.
 * - Match-/skrive-logikken bor i `runEnvironmentAcquire` (delt med auto-innhentingen `acquire-gaps`).
 *   CLI-en gjør i tillegg kuratert/eksempel-sjekken (runneren vokter bare den auto-hentede fixturen).
 *
 * Kun strukturerte fakta fra én godkjent kilde (src-poore-nemecek-2018); ingen nettverk/crawling.
 */
import { IngredientCategory } from "@etisk-mat/domain";
import { EXAMPLE_POORE_NEMECEK_SELECTION, POORE_NEMECEK_SELECTION } from "../index";
import { POORE_NEMECEK_PRODUCT_NAMES } from "../pooreNemecek";
import { runEnvironmentAcquire } from "../acquireRunner";

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

function main(): number {
  const ingredientId = arg("ingredient");
  const dryRun = process.argv.includes("--dry-run");
  if (!ingredientId) {
    console.error(
      'Bruk: acquire-environment --ingredient <id> [--product "<P&N-kategori>"] [--name <navn>] [--category <kat>] [--label <tekst>] [--rationale <tekst>] [--dry-run]',
    );
    return 1;
  }

  // Kuratert/eksempel-mappinger ligger ikke i den auto-hentede fixturen runneren sjekker – vokt dem her.
  const curated = new Set([
    ...POORE_NEMECEK_SELECTION.map((s) => s.ingredientId),
    ...EXAMPLE_POORE_NEMECEK_SELECTION.map((s) => s.ingredientId),
  ]);
  if (curated.has(ingredientId)) {
    console.log(`${ingredientId} har allerede en kuratert P&N-miljømapping. Ingenting å gjøre.`);
    return 0;
  }

  const name = arg("name");
  const categoryArg = arg("category");
  let category: IngredientCategory | undefined;
  if (categoryArg !== undefined) {
    const parsed = IngredientCategory.safeParse(categoryArg);
    if (!parsed.success) {
      console.error(
        `Ukjent ingredienskategori «${categoryArg}». Gyldige: ${IngredientCategory.options.join(", ")}.`,
      );
      return 1;
    }
    category = parsed.data;
  }

  const product = arg("product");
  if (product !== undefined && !POORE_NEMECEK_PRODUCT_NAMES.includes(product)) {
    console.error(
      `Ukjent P&N-produktkategori «${product}». Gyldige kategorier:\n  ` +
        POORE_NEMECEK_PRODUCT_NAMES.join("\n  "),
    );
    return 1;
  }

  const result = runEnvironmentAcquire({
    ingredientId,
    ...(name !== undefined ? { name } : {}),
    ...(category !== undefined ? { category } : {}),
    ...(product !== undefined ? { product } : {}),
    ...(arg("label") !== undefined ? { label: arg("label")! } : {}),
    ...(arg("rationale") !== undefined ? { rationale: arg("rationale")! } : {}),
    dryRun,
  });

  switch (result.status) {
    case "already_present":
    case "covered_by_fallback":
      console.log(`${result.message} Ingenting å gjøre.`);
      return 0;
    case "no_suggestion":
      console.error(
        `Klarte ikke å foreslå en P&N-kategori for «${name ?? ingredientId}». Oppgi --product eksplisitt. Gyldige:\n  ` +
          POORE_NEMECEK_PRODUCT_NAMES.join("\n  "),
      );
      return 1;
    case "acquired":
      console.log(
        `Ny miljømapping: ${ingredientId} → «${result.product}» (5 bevis: klima, areal, forsuring, eutrofiering, vann).`,
      );
      if (dryRun) {
        console.log("TØRRKJØRING – ingenting skrevet.");
        return 0;
      }
      console.log(
        "Skrev mapping til fixtures/acquired-environment-selection.json. Husk å committe. Web skårer oppskrifter live (ADR 0141–0143), så effekten slår inn ved neste visning – intet bundle-steg.",
      );
      return 0;
  }
}

process.exitCode = main();
