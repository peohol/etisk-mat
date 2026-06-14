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
 * - Skriver en ny snapshot-rad (RawFood + porsjoner + hash) til fixtures/matvaretabellen-test-snapshot.json
 *   og en mapping til fixtures/acquired-selection.json. Begge committes. Scoringen forblir offline.
 *
 * Kun strukturerte fakta fra én godkjent kilde; ingen fri crawling (ADR 0051).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { IngredientCategory } from "@etisk-mat/domain";
import { Snapshot } from "../rawSchema";
import { INGREDIENT_SELECTION, ACQUIRED_SELECTION, type IngredientSelection } from "../mapFood";
import { fetchFoodsCatalogue, fetchSourceCodes } from "../api";
import { bestAutoMatch } from "../matchFood";
import {
  buildAcquiredRow,
  findSelectionCollision,
  mergeSourceCodes,
  proposeSelection,
  rowSourceIds,
} from "../acquireFood";

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures");
const SNAPSHOT_PATH = join(FIXTURES, "matvaretabellen-test-snapshot.json");
const ACQUIRED_PATH = join(FIXTURES, "acquired-selection.json");

async function main(): Promise<number> {
  const name = arg("name");
  const foodIdArg = arg("food-id");
  const categoryArg = arg("category");
  const dryRun = process.argv.includes("--dry-run");
  if (!name && !foodIdArg) {
    console.error('Bruk: acquire --name "<ingrediensnavn>" [--food-id <kode>] [--category <kat>] [--dry-run]');
    return 1;
  }

  // Valider --category mot domeneenumet FØR vi skriver – ellers ville en ugyldig kategori havne i
  // acquired-selection.json og knekke pakken ved neste innlasting (Zod-parse i mapFood.ts).
  let category: IngredientSelection["category"] | undefined;
  if (categoryArg !== undefined) {
    const parsed = IngredientCategory.safeParse(categoryArg);
    if (!parsed.success) {
      console.error(`Ukjent kategori «${categoryArg}». Gyldige: ${IngredientCategory.options.join(", ")}.`);
      return 1;
    }
    category = parsed.data;
  }

  const combinedSelections = [...INGREDIENT_SELECTION, ...ACQUIRED_SELECTION];
  const known = new Map(combinedSelections.map((s) => [s.foodId, s]));
  const foods = await fetchFoodsCatalogue();
  console.log(`Hentet ${foods.length} matvarer fra Matvaretabellen.`);

  let food = foodIdArg ? foods.find((f) => f.foodId === foodIdArg) : undefined;
  if (foodIdArg && !food) {
    console.error(`Fant ikke matvarekode ${foodIdArg} i katalogen.`);
    return 1;
  }
  if (!food && name) {
    const { best, confident, candidates } = bestAutoMatch(foods, name);
    if (!best) {
      console.error(`Ingen relevante treff for «${name}».`);
      return 1;
    }
    if (!confident) {
      console.error(
        `Usikkert treff for «${name}» – mappingen bør reviewes. Kandidater:\n` +
          candidates.map((c) => `  ${c.foodId}  ${c.foodName}  (score ${c.score.toFixed(0)})`).join("\n") +
          `\nKjør på nytt med --food-id <kode> for den riktige.`,
      );
      return 1;
    }
    food = foods.find((f) => f.foodId === best.foodId);
    console.log(`Auto-matchet «${name}» → ${best.foodId} «${best.foodName}» (score ${best.score.toFixed(0)}).`);
  }
  if (!food) return 1;

  if (known.has(food.foodId)) {
    console.log(`Matvarekode ${food.foodId} er allerede i korpuset (${known.get(food.foodId)?.ingredientId}). Ingenting å gjøre.`);
    return 0;
  }

  const retrievedAt = process.env.RETRIEVED_AT ?? new Date().toISOString();
  const row = buildAcquiredRow(food, retrievedAt);
  const selection: IngredientSelection = proposeSelection(food, { category });

  // Avvis kollisjon på avledet ingredient-id/slug (en annen variant av samme basisvare) – ellers
  // ville to Ingredient fått samme primær-id (Codex P2). foodId-duplikat er allerede håndtert over.
  const collision = findSelectionCollision(selection, combinedSelections);
  if (collision) {
    console.error(
      `Matvare ${food.foodId} («${food.foodName}») gir ingrediens-id «${selection.ingredientId}» / slug ` +
        `«${selection.slug}» som allerede finnes (matvare ${collision.foodId} → ${collision.ingredientId}). ` +
        "Ulike Matvaretabellen-varianter av samme basisvare skal ikke dupliseres – hopp over denne, " +
        "eller utvid den eksisterende mappingen manuelt.",
    );
    return 1;
  }

  console.log(
    `Ny ingrediens: ${selection.ingredientId} («${selection.canonicalName}», kategori ${selection.category}) ` +
      `fra matvare ${food.foodId}; ${row.portions?.length ?? 0} porsjonsmål.`,
  );
  if (dryRun) {
    console.log("TØRRKJØRING – ingenting skrevet.");
    return 0;
  }

  const snapshot = Snapshot.parse(JSON.parse(readFileSync(SNAPSHOT_PATH, "utf8")));

  // Fyll _meta.sourceCodes for radens kildekoder. Henter sources.json KUN hvis raden introduserer
  // en ny kode (ellers ville beskrivelsen mangle i provenansen – Codex P2).
  const newSourceIds = rowSourceIds(row).filter((id) => !(id in snapshot._meta.sourceCodes));
  if (newSourceIds.length > 0) {
    console.log(`Henter kildekode-beskrivelser for ny(e) kode(r): ${newSourceIds.join(", ")}.`);
    const descriptions = await fetchSourceCodes();
    snapshot._meta.sourceCodes = mergeSourceCodes(snapshot._meta.sourceCodes, row, descriptions);
  }

  snapshot.rows.push(row);
  Snapshot.parse(snapshot); // revalider (inkl. maks-tak)
  writeFileSync(SNAPSHOT_PATH, `${JSON.stringify(snapshot, null, 2)}\n`, "utf8");

  const acquired: IngredientSelection[] = JSON.parse(readFileSync(ACQUIRED_PATH, "utf8"));
  acquired.push(selection);
  writeFileSync(ACQUIRED_PATH, `${JSON.stringify(acquired, null, 2)}\n`, "utf8");

  console.log(
    `Skrev snapshot-rad + mapping. Husk å committe fixtures/. Kjør «pnpm --filter @etisk-mat/web sync:recipes» hvis en publisert oppskrift berøres.`,
  );
  return 0;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    console.error("Innhenting feilet:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
