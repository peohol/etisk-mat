/**
 * Gjenbrukbar kjerne for ernærings-innhentingen (ADR 0073/0076): matcher en matvare, og skriver
 * snapshot-rad + ingrediens-mapping til fixturene. Brukes av både `acquire`-CLI-en og auto-innhentingen
 * (`acquire-gaps` i apps/worker). Leser acquired-selection.json FRISKT fra disk hver gang, slik at
 * flere ingredienser hentet i SAMME prosess ser hverandre (modul-innlastet ACQUIRED_SELECTION er ellers
 * utdatert mellom kall).
 *
 * Kun strukturerte fakta fra én godkjent kilde (Matvaretabellen); ingen fri crawling (ADR 0051).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { IngredientCategory } from "@etisk-mat/domain";
import { Snapshot } from "./rawSchema";
import { INGREDIENT_SELECTION, type IngredientSelection } from "./mapFood";
import { fetchSourceCodes, type ApiFood } from "./api";
import { bestAutoMatch, type FoodMatch } from "./matchFood";
import {
  buildAcquiredRow,
  findPipelineIngredient,
  findSelectionCollision,
  isDistinctVariantSegment,
  mergeSourceCodes,
  nameInOwnForm,
  proposeSelection,
  rowSourceIds,
  type PipelineIngredient,
} from "./acquireFood";

const DEFAULT_FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "fixtures");

export type NutritionAcquireStatus =
  "acquired" | "already_present" | "ambiguous" | "no_match" | "collision";

export interface NutritionAcquireResult {
  status: NutritionAcquireStatus;
  /** Avledet ingrediens-id ved acquired/already_present (f.eks. ing-mvt-potet). */
  ingredientId?: string;
  category?: IngredientCategory;
  foodId?: string;
  foodName?: string;
  /** Topp-kandidater når status er «ambiguous» (for review-rapporten). */
  candidates?: FoodMatch[];
  message: string;
}

export interface NutritionAcquireOptions {
  /** Live Matvaretabellen-katalog (hentet av kalleren). */
  foods: ApiFood[];
  /**
   * Utkastene i fil-pipelinen. De har samme navnerom som korpuset (slugen er unik i databasen), så en
   * vare som alt er et utkast, hentes ikke som en ny ingrediens. Påkrevd, så ingen kaller glemmer dem.
   */
  pipelineIngredients: readonly PipelineIngredient[];
  /** Navn å matche (når foodId ikke er gitt). */
  name?: string;
  /** Tilstanden oppskriften ber om («frossen», «tørket» …), så riktig variant velges. */
  condition?: string;
  /** Eksplisitt matvarekode (hopper over matchingen). */
  foodId?: string;
  /** Overstyr utledet kategori. */
  category?: IngredientCategory;
  /** Ikke skriv noe (rapporter bare hva som ville skjedd). */
  dryRun?: boolean;
  /** Fixtures-katalog (default: pakkens egen). */
  fixturesDir?: string;
  retrievedAt?: string;
  /** Injiserbar kildekode-henter (for test). Default: live `fetchSourceCodes`. */
  fetchSourceCodesFn?: () => Promise<ReadonlyMap<string, string>>;
}

/** Leser de auto-hentede mappingene FRISKT fra disk (for repeterte kall i samme prosess). */
function readAcquired(acquiredPath: string): IngredientSelection[] {
  return JSON.parse(readFileSync(acquiredPath, "utf8")) as IngredientSelection[];
}

export async function runNutritionAcquire(
  opts: NutritionAcquireOptions,
): Promise<NutritionAcquireResult> {
  const fixturesDir = opts.fixturesDir ?? DEFAULT_FIXTURES;
  const snapshotPath = join(fixturesDir, "matvaretabellen-test-snapshot.json");
  const acquiredPath = join(fixturesDir, "acquired-selection.json");
  const combined = [...INGREDIENT_SELECTION, ...readAcquired(acquiredPath)];
  const known = new Map(combined.map((s) => [s.foodId, s]));

  let food = opts.foodId ? opts.foods.find((f) => f.foodId === opts.foodId) : undefined;
  if (opts.foodId && !food) {
    return { status: "no_match", message: `Fant ikke matvarekode ${opts.foodId} i katalogen.` };
  }
  if (!food && opts.name) {
    const { best, confident, candidates } = bestAutoMatch(opts.foods, opts.name, {
      ...(opts.condition ? { condition: opts.condition } : {}),
    });
    if (!best) return { status: "no_match", message: `Ingen relevante treff for «${opts.name}».` };
    if (!confident) {
      return {
        status: "ambiguous",
        candidates,
        message: `Usikkert treff for «${opts.name}» – bør reviewes (kjør acquire --food-id <kode>).`,
      };
    }
    food = opts.foods.find((f) => f.foodId === best.foodId);
  }
  if (!food) return { status: "no_match", message: "Ingen matvare å hente." };

  if (known.has(food.foodId)) {
    const existing = known.get(food.foodId)!;
    return {
      status: "already_present",
      ingredientId: existing.ingredientId,
      category: existing.category,
      foodId: food.foodId,
      foodName: food.foodName,
      message: `Matvarekode ${food.foodId} er allerede i korpuset (${existing.ingredientId}).`,
    };
  }

  /** Beskriver ingrediensen som alt har id-en eller navnet, i korpuset eller blant utkastene. */
  const findCollision = (proposed: IngredientSelection): string | undefined => {
    const mapped = findSelectionCollision(proposed, combined);
    if (mapped) return `matvare ${mapped.foodId} → ${mapped.ingredientId}`;
    const draft = findPipelineIngredient(proposed.slug, opts.pipelineIngredients);
    return draft && `utkastet ${draft.id}`;
  };
  let selection = proposeSelection(food, {
    ...(opts.category ? { category: opts.category } : {}),
  });
  let collision = findCollision(selection);
  if (collision) {
    // Andre forsøk (ADR 0153, Fase A-funn #5): utvid basisnavnet med variant-segmentet
    // («Pepper, cayenne, rød» → «pepper-cayenne») så varianten kan hentes som egen ingrediens
    // i stedet for å avvises fordi den rene basisvaren allerede finnes. KUN når segmentet er et
    // ekte variant-/sortsnavn (Codex P2): tilstands-/opprinnelses-deskriptorer («importert»,
    // «rå», «norsk» …) gjør IKKE varen til en egen ingrediens – slike kollisjoner beholdes på
    // review-stien, så to Matvaretabellen-varianter av samme basisvare aldri blir to ingredienser.
    // Unntaket er tørkede urter og hermetikk: «Basilikum, tørket» blir «Tørket basilikum» (#887), og
    // «Mais, hermetisk» blir «Hermetisk mais» (#913), ved siden av råvaren.
    const variantSegment = food.foodName.split(",")[1]?.trim();
    const ownName = nameInOwnForm(food, selection.category);
    if (ownName !== undefined || isDistinctVariantSegment(variantSegment)) {
      const disambiguated = proposeSelection(food, {
        ...(opts.category ? { category: opts.category } : {}),
        ...(ownName !== undefined ? { canonicalName: ownName } : { disambiguate: true }),
      });
      const stillColliding = findCollision(disambiguated);
      if (disambiguated.slug !== selection.slug && !stillColliding) {
        selection = disambiguated;
        collision = undefined;
      }
    }
  }
  if (collision) {
    return {
      status: "collision",
      foodId: food.foodId,
      foodName: food.foodName,
      message:
        `Matvare ${food.foodId} gir ingrediens-id «${selection.ingredientId}»/slug «${selection.slug}» ` +
        `som allerede finnes (${collision}).`,
    };
  }

  const result: NutritionAcquireResult = {
    status: "acquired",
    ingredientId: selection.ingredientId,
    category: selection.category,
    foodId: food.foodId,
    foodName: food.foodName,
    message: `Ny ingrediens ${selection.ingredientId} («${selection.canonicalName}», ${selection.category}) fra matvare ${food.foodId}.`,
  };
  if (opts.dryRun) return result;

  const retrievedAt = opts.retrievedAt ?? process.env.RETRIEVED_AT ?? new Date().toISOString();
  const row = buildAcquiredRow(food, retrievedAt);
  const snapshot = Snapshot.parse(JSON.parse(readFileSync(snapshotPath, "utf8")));
  const newSourceIds = rowSourceIds(row).filter((id) => !(id in snapshot._meta.sourceCodes));
  if (newSourceIds.length > 0) {
    const descriptions = await (opts.fetchSourceCodesFn ?? fetchSourceCodes)();
    snapshot._meta.sourceCodes = mergeSourceCodes(snapshot._meta.sourceCodes, row, descriptions);
  }
  snapshot.rows.push(row);
  // Hold snapshot-nivåets `retrievedAt` i takt med den nyeste raden. Ellers ville import-provenansen
  // (provenance.ts bruker `_meta.retrievedAt` som run-ens startedAt/completedAt) påstå at importen ble
  // FULLFØRT før denne kilde-raden ble hentet – misvisende revisjonsmetadata (Codex P2).
  if (retrievedAt > snapshot._meta.retrievedAt) {
    snapshot._meta.retrievedAt = retrievedAt;
  }
  Snapshot.parse(snapshot); // revalider (inkl. maks-tak)
  writeFileSync(snapshotPath, `${JSON.stringify(snapshot, null, 2)}\n`, "utf8");

  const acquired = readAcquired(acquiredPath);
  acquired.push(selection);
  writeFileSync(acquiredPath, `${JSON.stringify(acquired, null, 2)}\n`, "utf8");
  return result;
}
