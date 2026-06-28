/**
 * Engangs-/dokumentasjonsskript (ADR 0100): BERIKER den eksisterende test-snapshoten med de VALGFRIE
 * næringsstoffene `health@1.2.0` bruker – tilsatt sukker (`Sukker`) og mikronæringsstoffer (Fe, Zn,
 * Ca, Mg, K, Folat, Vit B12, Vit D, Vit C, Vit E, Vit A (RAE), I, Se) – fra LOKALT nedlastede
 * Matvaretabellen-filer. Gjør INGEN nettverkskall; last filene ned én gang fra det godkjente API-et:
 *
 *   curl -o /tmp/foods.json   https://www.matvaretabellen.no/api/nb/foods.json
 *   curl -o /tmp/sources.json https://www.matvaretabellen.no/api/nb/sources.json
 *
 * Kjør så (valgfrie argumenter er stier; default /tmp/...):
 *
 *   ENRICHED_AT=2026-06-21T00:00:00.000Z \
 *     pnpm --filter @etisk-mat/matvaretabellen exec tsx src/scripts/enrichSnapshot.ts \
 *       /tmp/foods.json /tmp/sources.json
 *
 * For HVER eksisterende rad (samme matvarekoder): behold matvarekode og porsjonsdata, rebygg
 * `raw.constituents` med påkrevde makroer + de valgfrie som finnes, sett `retrievedAt` til
 * berikingstidspunktet (alt re-hentet), recompute snapshotHash, og oppdater `_meta.sourceCodes`.
 * Makroverdiene er uendret fra den opprinnelige importen (verifisert mot kilden).
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readJson } from "./json";
import { computeSnapshotHash } from "../snapshotHash";
import { buildSnapshotConstituents } from "../acquireFood";
import { RawFood, Snapshot, SnapshotRow } from "../rawSchema";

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
}
interface InputSourcesFile {
  sources: { sourceId: string; description: string }[];
}

function main(): void {
  const foodsPath = process.argv[2] ?? "/tmp/foods.json";
  const sourcesPath = process.argv[3] ?? "/tmp/sources.json";
  const enrichedAt = process.env.ENRICHED_AT ?? new Date().toISOString();

  const fixturePath = join(
    dirname(fileURLToPath(import.meta.url)),
    "..",
    "fixtures",
    "matvaretabellen-test-snapshot.json",
  );
  const existing = Snapshot.parse(readJson(fixturePath));
  const foodById = new Map(
    readJson<InputFoodsFile>(foodsPath).foods.map((f) => [f.foodId, f] as const),
  );
  const sourceDescById = new Map(
    readJson<InputSourcesFile>(sourcesPath).sources.map(
      (s) => [s.sourceId, s.description] as const,
    ),
  );

  const usedSourceIds = new Set<string>();
  const rows: SnapshotRow[] = existing.rows.map((row) => {
    const food = foodById.get(row.raw.foodId);
    if (food === undefined) throw new Error(`Fant ikke matvare ${row.raw.foodId} i ${foodsPath}.`);
    const constituents = buildSnapshotConstituents(food.constituents, food.foodId);
    const raw = RawFood.parse({
      foodId: food.foodId,
      foodName: food.foodName,
      foodGroupId: food.foodGroupId,
      energy: {
        sourceId: food.energy.sourceId,
        quantity: food.energy.quantity,
        unit: food.energy.unit,
      },
      calories: {
        sourceId: food.calories.sourceId,
        quantity: food.calories.quantity,
        unit: food.calories.unit,
      },
      constituents,
    });
    usedSourceIds.add(raw.energy.sourceId);
    usedSourceIds.add(raw.calories.sourceId);
    for (const c of raw.constituents) usedSourceIds.add(c.sourceId);
    return SnapshotRow.parse({
      retrievedAt: enrichedAt,
      snapshotHash: computeSnapshotHash(raw),
      raw,
      ...(row.portions ? { portions: row.portions } : {}),
    });
  });

  // _meta.sourceCodes: behold rekkefølge, bruk beskrivelse fra sources.json, fall tilbake på den
  // eksisterende beskrivelsen (eller en tydelig markør) hvis en kode ikke finnes i sources.json.
  const sourceCodes: Record<string, string> = {};
  for (const id of [...usedSourceIds].sort()) {
    sourceCodes[id] =
      sourceDescById.get(id) ?? existing._meta.sourceCodes[id] ?? "(ukjent kildekode)";
  }

  const snapshot = Snapshot.parse({
    _meta: {
      ...existing._meta,
      retrievedAt: enrichedAt,
      sourceCodes,
      note:
        existing._meta.note +
        " Beriket 2026-06-21 (ADR 0100) med tilsatt sukker + mikronæring via " +
        "src/scripts/enrichSnapshot.ts mot lokalt nedlastet foods.json (ingen runtime-avhengighet).",
    },
    rows,
  });

  writeFileSync(fixturePath, `${JSON.stringify(snapshot, null, 2)}\n`, "utf8");
  const optionalCount = rows.reduce((sum, r) => sum + r.raw.constituents.length, 0);
  console.log(
    `Beriket ${rows.length} rader (totalt ${optionalCount} konstituenter) → ${fixturePath}`,
  );
}

main();
