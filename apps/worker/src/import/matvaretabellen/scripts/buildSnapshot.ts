/**
 * Engangs-/dokumentasjonsskript som bygger test-snapshoten fra LOKALT nedlastede Matvaretabellen-
 * filer. Skriptet gjør INGEN nettverkskall – last filene ned én gang fra det godkjente API-et
 * (kun tillatt i denne PR-en; se docs/source-policy/reviews/matvaretabellen.md):
 *
 *   curl -o /tmp/foods.json   https://www.matvaretabellen.no/api/nb/foods.json
 *   curl -o /tmp/sources.json https://www.matvaretabellen.no/api/nb/sources.json
 *
 * Kjør så (valgfrie argumenter er stier til de nedlastede filene; default er /tmp/...):
 *
 *   RETRIEVED_AT=2026-06-08T00:00:00.000Z \
 *     pnpm --filter @etisk-mat/worker exec tsx \
 *       src/import/matvaretabellen/scripts/buildSnapshot.ts /tmp/foods.json /tmp/sources.json
 *
 * Resultatet skrives til ../fixtures/matvaretabellen-test-snapshot.json og valideres mot Snapshot.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { computeSnapshotHash } from "../snapshotHash";
import { MAPPED_CONSTITUENT_IDS } from "../nutrientMapping";
import {
  INGREDIENT_SELECTION,
  MATVARETABELLEN_FOODS_ENDPOINT,
  MATVARETABELLEN_LICENSE,
} from "../mapFood";
import { RawFood, Snapshot, type RawConstituent, type SnapshotRow } from "../rawSchema";

// --- Minimale typer for inndata-filene (bare feltene vi bruker) ---
interface InputMeasured {
  sourceId: string;
  quantity: number;
  unit: string;
}
interface InputConstituent {
  nutrientId: string;
  sourceId?: string;
  quantity?: number;
  unit?: string;
}
interface InputFood {
  foodId: string;
  foodName: string;
  foodGroupId: string;
  energy: InputMeasured;
  calories: InputMeasured;
  constituents: InputConstituent[];
}
interface InputFoodsFile {
  foods: InputFood[];
  locale: string;
}
interface InputSource {
  sourceId: string;
  description: string;
}
interface InputSourcesFile {
  sources: InputSource[];
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

function buildRawFood(food: InputFood): RawFood {
  const constituents: RawConstituent[] = MAPPED_CONSTITUENT_IDS.map((nutrientId) => {
    const match = food.constituents.find((c) => c.nutrientId === nutrientId);
    if (match === undefined || match.quantity === undefined || match.unit === undefined || match.sourceId === undefined) {
      throw new Error(`Matvare ${food.foodId} mangler en brukbar konstituent "${nutrientId}".`);
    }
    return { nutrientId, sourceId: match.sourceId, quantity: match.quantity, unit: match.unit };
  }).sort((a, b) => a.nutrientId.localeCompare(b.nutrientId));

  // Validerer samtidig at strukturen er som forventet.
  return RawFood.parse({
    foodId: food.foodId,
    foodName: food.foodName,
    foodGroupId: food.foodGroupId,
    energy: { sourceId: food.energy.sourceId, quantity: food.energy.quantity, unit: food.energy.unit },
    calories: { sourceId: food.calories.sourceId, quantity: food.calories.quantity, unit: food.calories.unit },
    constituents,
  });
}

function main(): void {
  const foodsPath = process.argv[2] ?? "/tmp/foods.json";
  const sourcesPath = process.argv[3] ?? "/tmp/sources.json";
  const retrievedAt = process.env.RETRIEVED_AT ?? new Date().toISOString();

  const foodsFile = readJson<InputFoodsFile>(foodsPath);
  const sourcesFile = readJson<InputSourcesFile>(sourcesPath);
  const foodById = new Map(foodsFile.foods.map((f) => [f.foodId, f] as const));
  const sourceDescById = new Map(sourcesFile.sources.map((s) => [s.sourceId, s.description] as const));

  const usedSourceIds = new Set<string>();
  const rows: SnapshotRow[] = INGREDIENT_SELECTION.map((selection) => {
    const food = foodById.get(selection.foodId);
    if (food === undefined) {
      throw new Error(`Fant ikke matvare ${selection.foodId} i ${foodsPath}.`);
    }
    const raw = buildRawFood(food);
    usedSourceIds.add(raw.energy.sourceId);
    usedSourceIds.add(raw.calories.sourceId);
    for (const c of raw.constituents) usedSourceIds.add(c.sourceId);
    return { retrievedAt, snapshotHash: computeSnapshotHash(raw), raw };
  });

  const sourceCodes: Record<string, string> = {};
  for (const id of [...usedSourceIds].sort()) {
    sourceCodes[id] = sourceDescById.get(id) ?? "(ukjent kildekode)";
  }

  const snapshot = Snapshot.parse({
    _meta: {
      description:
        "Kontrollert liten test-snapshot fra Matvaretabellen – en menneskelig godkjent kilde KUN " +
        "for nutrition. Ikke en fullimport og ikke hele tabellen; kun et lite, sporbart utvalg.",
      sourceRecordId: "src-matvaretabellen",
      endpoint: MATVARETABELLEN_FOODS_ENDPOINT,
      locale: foodsFile.locale,
      license: MATVARETABELLEN_LICENSE,
      attribution: "Matvaretabellen (Mattilsynet, Helsedirektoratet og Universitetet i Oslo)",
      retrievedAt,
      snapshotHashAlgorithm:
        "sha256 over kanonisk JSON (rekursivt alfabetisk sorterte objektnøkler; konstituenter " +
        "sortert på nutrientId) av hver rads `raw`-objekt, prefikset 'sha256:'. Reproduserbar via " +
        "computeSnapshotHash i snapshotHash.ts.",
      isFullImport: false,
      sourceCodes,
      note:
        "Generert av apps/worker/src/import/matvaretabellen/scripts/buildSnapshot.ts mot en lokalt " +
        "nedlastet foods.json (ingen live API-avhengighet i runtime). Se " +
        "docs/source-policy/reviews/matvaretabellen.md.",
    },
    rows,
  });

  const outPath = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "matvaretabellen-test-snapshot.json");
  writeFileSync(outPath, `${JSON.stringify(snapshot, null, 2)}\n`, "utf8");
  console.log(`Skrev ${rows.length} rader til ${outPath}`);
}

main();
