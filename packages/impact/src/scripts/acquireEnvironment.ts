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
 * - Verdiene leses fra det verifiserte snapshotet (poore-nemecek-retail-weight.json) – ingen nye tall
 *   transkriberes her. Mappingen skrives til fixtures/acquired-environment-selection.json (committes).
 *
 * Kun strukturerte fakta fra én godkjent kilde (src-poore-nemecek-2018); ingen nettverk/crawling.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { IngredientCategory } from "@etisk-mat/domain";
import {
  ACQUIRED_POORE_NEMECEK_SELECTION,
  EXAMPLE_POORE_NEMECEK_SELECTION,
  POORE_NEMECEK_SELECTION,
} from "../index";
import {
  buildPooreNemecekEvidence,
  POORE_NEMECEK_PRODUCT_NAMES,
  PooreNemecekSelectionSchema,
  suggestPooreNemecekProduct,
  type PooreNemecekSelection,
} from "../pooreNemecek";

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

const ACQUIRED_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "fixtures",
  "acquired-environment-selection.json",
);

function main(): number {
  const ingredientId = arg("ingredient");
  const dryRun = process.argv.includes("--dry-run");
  if (!ingredientId) {
    console.error('Bruk: acquire-environment --ingredient <id> [--product "<P&N-kategori>"] [--name <navn>] [--category <kat>] [--label <tekst>] [--rationale <tekst>] [--dry-run]');
    return 1;
  }

  const mapped = new Set([
    ...POORE_NEMECEK_SELECTION.map((s) => s.ingredientId),
    ...EXAMPLE_POORE_NEMECEK_SELECTION.map((s) => s.ingredientId),
    ...ACQUIRED_POORE_NEMECEK_SELECTION.map((s) => s.ingredientId),
  ]);
  if (mapped.has(ingredientId)) {
    console.log(`${ingredientId} har allerede en P&N-miljømapping. Ingenting å gjøre.`);
    return 0;
  }

  const name = arg("name") ?? ingredientId;
  const categoryArg = arg("category");
  let ingredientCategory: IngredientCategory | undefined;
  if (categoryArg !== undefined) {
    const parsed = IngredientCategory.safeParse(categoryArg);
    if (!parsed.success) {
      console.error(`Ukjent ingredienskategori «${categoryArg}». Gyldige: ${IngredientCategory.options.join(", ")}.`);
      return 1;
    }
    ingredientCategory = parsed.data;
  }

  let product = arg("product");
  if (product !== undefined && !POORE_NEMECEK_PRODUCT_NAMES.includes(product)) {
    console.error(
      `Ukjent P&N-produktkategori «${product}». Gyldige kategorier:\n  ` +
        POORE_NEMECEK_PRODUCT_NAMES.join("\n  "),
    );
    return 1;
  }
  if (product === undefined) {
    product = suggestPooreNemecekProduct(name, ingredientCategory);
    if (product === undefined) {
      console.error(
        `Klarte ikke å foreslå en P&N-kategori for «${name}». Oppgi --product eksplisitt. Gyldige:\n  ` +
          POORE_NEMECEK_PRODUCT_NAMES.join("\n  "),
      );
      return 1;
    }
    console.log(`Foreslått P&N-kategori for «${name}»: «${product}» (bør reviewes).`);
  }

  const selection: PooreNemecekSelection = {
    ingredientId,
    product,
    label: arg("label") ?? `${name} (${product})`,
    rationale:
      arg("rationale") ??
      `Auto-mappet til P&N-produktkategori «${product}» (globalt snitt). Grov kategori – bør reviewes.`,
  };

  // Validér at mappingen faktisk bygger gyldige bevis (kaster ved ukjent kategori).
  const evidence = buildPooreNemecekEvidence(selection);
  console.log(
    `Ny miljømapping: ${ingredientId} → «${product}» (${evidence.length} bevis: klima, areal, forsuring, eutrofiering, vann).`,
  );
  if (dryRun) {
    console.log("TØRRKJØRING – ingenting skrevet.");
    return 0;
  }

  const acquired: PooreNemecekSelection[] = JSON.parse(readFileSync(ACQUIRED_PATH, "utf8"));
  acquired.push(selection);
  PooreNemecekSelectionSchema.array().parse(acquired); // revalider
  writeFileSync(ACQUIRED_PATH, `${JSON.stringify(acquired, null, 2)}\n`, "utf8");
  console.log(
    `Skrev mapping til fixtures/acquired-environment-selection.json. Husk å committe. Kjør «pnpm --filter @etisk-mat/web sync:recipes» hvis en publisert oppskrift berøres.`,
  );
  return 0;
}

process.exitCode = main();
