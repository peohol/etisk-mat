/**
 * Eksporterer databasegrunnlaget for den uavhengige fasiten til `docs/scoring/fasit/grunnlag/`:
 * - `pris`: de gjeldende versjonerte prisradene (`ingredient_price_snapshots`, issue #628)
 * - `klima`: klimabevisene skåringen bruker (`ingredient_admin_evidence`, issue #635)
 * - `oppskrifter`: de publiserte oppskriftene med redaktørendringer lagt på (`recipes` og
 *   `recipe_overrides`, issue #649)
 * - `ingredienser`: datalån, Matvaretabellen-rader, godkjente «ikke aktuelt» og slettede ingredienser
 *   (`ingredient_data_borrows`, `ingredient_nutrition_snapshots`, `ingredient_gap_not_applicable` og
 *   `ingredient_admin_state`, issue #884)
 * - `velferd`: kildedyrene dyrevelferden regnes med (`ingredient_welfare_sources`), til simuleringen av «Mest for
 *   pengene»
 * Fasittesten legger pris, klima og ingrediensdata foran de committede filene, slik live-appen gjør, og sammenligner
 * fasitens linjer med oppskriftene. Én fil per slag, så de kan oppdateres hver for seg.
 *
 * KUN LESING mot databasen; skriver bare fila i repoet, og bare når innholdet er endret.
 *
 *   pnpm fasit:prisgrunnlag             # oppdater prisene
 *   pnpm fasit:klimagrunnlag            # oppdater klimabevisene
 *   pnpm fasit:oppskriftsgrunnlag       # oppdater oppskriftene
 *   pnpm fasit:ingrediensgrunnlag       # oppdater ingrediensdataene
 *   pnpm fasit:velferdsgrunnlag         # oppdater kildedyrene
 *   pnpm fasit:klimagrunnlag -- --sjekk # bare sjekk; avslutter med feil hvis fila er utdatert
 *   pnpm fasit:sjekk                    # sjekk alle
 *
 * Krever SUPABASE_URL og SUPABASE_SERVICE_ROLE_KEY i miljøet (logges aldri).
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  FasitClimateBasis,
  FasitPriceBasis,
  FasitRecipeBasis,
  FasitWelfareBasis,
  buildFasitClimateBasis,
  buildFasitPriceBasis,
  buildFasitWelfareBasis,
  deletedIngredientKeys,
  diffFasitClimateBasis,
  diffFasitPriceBasis,
  diffFasitRecipeBasis,
  diffFasitWelfareBasis,
  fasitSiteRecipes,
  relevantDbAdminEvidence,
  type FasitBasisDiff,
} from "@etisk-mat/domain";
import {
  FasitIngredientBasis,
  SnapshotUse,
  buildFasitIngredientBasis,
  diffFasitIngredientBasis,
} from "@etisk-mat/matvaretabellen";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createFixtureIdToUuidMapper } from "../import/idMapping";
import { createSupabaseServerClient } from "../supabase/client";
import { SupabaseIngredientAdminEvidenceRepository } from "../supabase/ingredientAdminEvidenceRepository";
import { SupabaseIngredientAdminStateRepository } from "../supabase/ingredientAdminStateRepository";
import { SupabaseIngredientDataBorrowRepository } from "../supabase/ingredientDataBorrowRepository";
import { listApprovedNotApplicableGaps } from "../supabase/ingredientGapNotApplicable";
import { SupabaseIngredientNutritionSnapshotRepository } from "../supabase/ingredientNutritionSnapshotRepository";
import { SupabaseIngredientPriceSnapshotRepository } from "../supabase/ingredientPriceSnapshotRepository";
import { SupabaseIngredientWelfareSourceRepository } from "../supabase/ingredientWelfareSourceRepository";
import { SupabaseRecipeOverrideRepository } from "../supabase/recipeOverrideRepository";
import { SupabaseRecipeRepository } from "../supabase/recipeRepository";

const FASIT_DIR = new URL("../../../../docs/scoring/fasit/", import.meta.url);
const BASIS_DIR = new URL("grunnlag/", FASIT_DIR);

/** Slugene som har fasit (filnavnet er slugen). */
function fasitSlugs(): Set<string> {
  return new Set(
    readdirSync(FASIT_DIR)
      .filter((name) => name.endsWith(".json"))
      .map((name) => name.slice(0, -".json".length)),
  );
}

interface LoadedBasis {
  /** Forskjellen mellom fila i repoet og databasen. */
  diff: FasitBasisDiff;
  /** Antall gjeldende rader i databasen. */
  count: number;
  /** Nytt innhold til fila. */
  build: (exportedAt: string) => unknown;
}

interface BasisKind {
  file: string;
  /** «Prisgrunnlaget», til meldingene. */
  name: string;
  command: string;
  /** `committed` er innholdet i fila, eller undefined når fila ikke finnes. */
  load: (client: SupabaseClient, committed: unknown) => Promise<LoadedBasis>;
}

const KINDS: Record<string, BasisKind> = {
  pris: {
    file: "prisrader.json",
    name: "Prisgrunnlaget",
    command: "pnpm fasit:prisgrunnlag",
    async load(client, committed) {
      const current =
        await SupabaseIngredientPriceSnapshotRepository.fromSupabaseClient(client).listCurrent();
      const before = committed === undefined ? [] : FasitPriceBasis.parse(committed).snapshots;
      return {
        diff: diffFasitPriceBasis(before, current),
        count: current.length,
        build: (exportedAt) =>
          buildFasitPriceBasis(
            current,
            exportedAt,
            "Gjeldende rader i ingredient_price_snapshots (DEV-databasen), eksportert med pnpm fasit:prisgrunnlag",
          ),
      };
    },
  },
  klima: {
    file: "klimabevis.json",
    name: "Klimagrunnlaget",
    command: "pnpm fasit:klimagrunnlag",
    async load(client, committed) {
      const current =
        await SupabaseIngredientAdminEvidenceRepository.fromSupabaseClient(client).list();
      const before = committed === undefined ? [] : FasitClimateBasis.parse(committed).evidence;
      return {
        diff: diffFasitClimateBasis(before, current),
        count: relevantDbAdminEvidence(current).length,
        build: (exportedAt) =>
          buildFasitClimateBasis(
            current,
            exportedAt,
            "Klimabevisene skåringen bruker fra ingredient_admin_evidence (DEV-databasen), eksportert med pnpm fasit:klimagrunnlag",
          ),
      };
    },
  },
  ingredienser: {
    file: "ingredienser.json",
    name: "Ingrediensgrunnlaget",
    command: "pnpm fasit:ingrediensgrunnlag",
    async load(client, committed) {
      const [dataBorrows, nutritionSnapshots, notApplicableGaps, adminStates] = await Promise.all([
        SupabaseIngredientDataBorrowRepository.fromSupabaseClient(client).list(),
        SupabaseIngredientNutritionSnapshotRepository.fromSupabaseClient(client).listCurrent(
          SnapshotUse.options,
        ),
        listApprovedNotApplicableGaps(client),
        SupabaseIngredientAdminStateRepository.fromSupabaseClient(client).list(),
      ]);
      const current = {
        dataBorrows,
        nutritionSnapshots,
        // Grunnlaget trenger bare hvilke hull som er lukket, ikke grunnen.
        notApplicableGaps: notApplicableGaps.map(({ ingredientId, dimension }) => ({
          ingredientId,
          dimension,
        })),
        deletedIngredientIds: [...deletedIngredientKeys(adminStates)],
      };
      return {
        diff: diffFasitIngredientBasis(
          committed === undefined ? undefined : FasitIngredientBasis.parse(committed),
          current,
        ),
        count: Object.values(current).reduce((sum, rows) => sum + rows.length, 0),
        build: (exportedAt) =>
          buildFasitIngredientBasis(
            current,
            exportedAt,
            "Datalån, gjeldende Matvaretabellen-rader, godkjente «ikke aktuelt» og slettede ingredienser (DEV-databasen), eksportert med pnpm fasit:ingrediensgrunnlag",
          ),
      };
    },
  },
  velferd: {
    file: "dyrevelferd.json",
    name: "Dyrevelferdsgrunnlaget",
    command: "pnpm fasit:velferdsgrunnlag",
    async load(client, committed) {
      const current =
        await SupabaseIngredientWelfareSourceRepository.fromSupabaseClient(client).list();
      const before =
        committed === undefined ? [] : FasitWelfareBasis.parse(committed).welfareSources;
      return {
        diff: diffFasitWelfareBasis(before, current),
        count: current.length,
        build: (exportedAt) =>
          buildFasitWelfareBasis(
            current,
            exportedAt,
            "Kildedyrene i ingredient_welfare_sources (DEV-databasen), eksportert med pnpm fasit:velferdsgrunnlag",
          ),
      };
    },
  },
  oppskrifter: {
    file: "oppskrifter.json",
    name: "Oppskriftsgrunnlaget",
    command: "pnpm fasit:oppskriftsgrunnlag",
    async load(client, committed) {
      const [recipes, overrides] = await Promise.all([
        SupabaseRecipeRepository.fromSupabaseClient(client).list(),
        SupabaseRecipeOverrideRepository.fromSupabaseClient(client).list(),
      ]);
      const current = fasitSiteRecipes(
        recipes,
        overrides,
        fasitSlugs(),
        createFixtureIdToUuidMapper(),
      );
      const before = committed === undefined ? [] : FasitRecipeBasis.parse(committed).recipes;
      return {
        diff: diffFasitRecipeBasis(before, current),
        count: current.length,
        build: (exportedAt) =>
          FasitRecipeBasis.parse({
            exportedAt,
            source:
              "Publiserte oppskrifter i recipes med redaktørendringene i recipe_overrides lagt på (DEV-databasen), eksportert med pnpm fasit:oppskriftsgrunnlag",
            recipes: current,
          }),
      };
    },
  },
};

function describeDiff(diff: FasitBasisDiff): string {
  return [
    diff.added.length > 0 ? `ny: ${diff.added.join(", ")}` : "",
    diff.changed.length > 0 ? `endret: ${diff.changed.join(", ")}` : "",
    diff.removed.length > 0 ? `fjernet: ${diff.removed.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("; ");
}

async function run(kind: BasisKind, client: SupabaseClient, checkOnly: boolean): Promise<void> {
  const path = fileURLToPath(new URL(kind.file, BASIS_DIR));
  const committed: unknown = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : undefined;
  const { diff, count, build } = await kind.load(client, committed);
  const changed = diff.added.length + diff.changed.length + diff.removed.length > 0;

  if (committed !== undefined && !changed) {
    console.log(`${kind.name} er gjeldende (${count} rader).`);
    return;
  }
  if (checkOnly) {
    console.error(`${kind.name} er utdatert (${describeDiff(diff)}). Kjør ${kind.command}.`);
    process.exitCode = 1;
    return;
  }
  writeFileSync(path, `${JSON.stringify(build(new Date().toISOString()), null, 2)}\n`);
  console.log(`Oppdaterte ${kind.name.toLowerCase()} (${describeDiff(diff)}). ${count} rader.`);
}

async function main(): Promise<void> {
  const requested = process.argv[2] ?? "";
  const kinds = requested === "alle" ? Object.values(KINDS) : [KINDS[requested]];
  if (kinds.some((kind) => kind === undefined)) {
    console.error(
      `Oppgi hvilket grunnlag som skal eksporteres: ${Object.keys(KINDS).join(", ")} eller alle.`,
    );
    process.exitCode = 1;
    return;
  }
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("Mangler SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY i miljøet. Ingenting er gjort.");
    process.exitCode = 1;
    return;
  }

  const client = createSupabaseServerClient({ url, serviceRoleKey: key });
  const checkOnly = process.argv.includes("--sjekk");
  for (const kind of kinds) await run(kind!, client, checkOnly);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
