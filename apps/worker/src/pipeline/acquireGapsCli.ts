import { readFile } from "node:fs/promises";
import path from "node:path";
import { ExtractedRecipe, Recipe, type IngredientCategory } from "@etisk-mat/domain";
import { validateOrThrow } from "@etisk-mat/validation";
import {
  fetchFoodsCatalogue,
  parseIngredientName,
  runNutritionAcquire,
  type ApiFood,
} from "@etisk-mat/matvaretabellen";
import {
  deduceBiodiversityEvidenceByIngredientId,
  NON_NORWEGIAN_DAIRY_IDS,
  pipelineEnvironmentEvidenceByIngredientId,
  pipelineWelfareEvidenceByIngredientId,
  pooreNemecekProductByIngredientId,
  runBiodiversityAcquire,
  runEnvironmentAcquire,
  runWelfareAcquire,
} from "@etisk-mat/impact";
import { loadCandidate } from "./fileStores";
import { recipeCanonicalizationReferences } from "./steps";

/**
 * `pnpm pipeline acquire-gaps --candidate <id> [--dry-run]` (ADR 0076): auto-innhenting av nye
 * ingredienser FØR kanonisering.
 *
 * Kjøres på status `deduped`. For hver ingrediensreferanse renses et navn fra kildelinjen, matches
 * mot det live Matvaretabellen-katalogen, og entydige nye basisvarer hentes inn på tvers av
 * dimensjonene (ernæring live + miljø P&N + biodiversitet; meieri → melkeku-velferd). AGRIBALYSE-
 * økotoksisitet forblir manuell. Best-effort og skadefritt: alt som ikke trygt kan hentes faller
 * gjennom til kanoniseringen og manuell review.
 */

export interface AcquireGapsResult {
  message: string;
  ok: boolean;
}

export interface AcquireGapsOptions {
  dryRun?: boolean;
  /** Injiserbar katalog (test); default: live `fetchFoodsCatalogue`. */
  foods?: ApiFood[];
  /** Fixtures-overstyringer (test). */
  nutritionFixturesDir?: string;
  impactFixturesDir?: string;
  /** Allerede miljø-/biodiversitets-/velferds-mappede ids (default: index-kartene). */
  alreadyMappedEnv?: ReadonlySet<string>;
  alreadyMappedBio?: ReadonlySet<string>;
  alreadyMappedWelfare?: ReadonlySet<string>;
  nonNorwegianDairy?: ReadonlySet<string>;
  /** Eksisterende P&N-produkt per ingrediens-id (default: index-kartet) – for bio-topp-opp. */
  envProductById?: ReadonlyMap<string, string>;
}

interface GapRow {
  recipeIngredientId: string;
  parsedName?: string;
  outcome: "acquired" | "topped_up" | "already_complete" | "review" | "no_name";
  ingredientId?: string;
  dimensions: string[];
  detail: string;
}

function workPath(baseDir: string, candidateId: string, file: string): string {
  return path.join(baseDir, "work", candidateId, file);
}

export async function handleAcquireGaps(
  candidateId: string,
  baseDir: string,
  opts: AcquireGapsOptions = {},
): Promise<AcquireGapsResult> {
  const candidate = await loadCandidate(baseDir, candidateId);
  if (candidate.status !== "deduped") {
    return {
      ok: false,
      message: `Kandidaten har status «${candidate.status}», men acquire-gaps kjøres på «deduped» (før kanonisering).`,
    };
  }

  const recipe = validateOrThrow(
    Recipe,
    JSON.parse(await readFile(workPath(baseDir, candidateId, "recipe.json"), "utf8")),
    "Recipe",
  );
  const extract = validateOrThrow(
    ExtractedRecipe,
    JSON.parse(await readFile(workPath(baseDir, candidateId, "extract.json"), "utf8")),
    "ExtractedRecipe",
  );
  const references = recipeCanonicalizationReferences(recipe, extract);

  const foods = opts.foods ?? (await fetchFoodsCatalogue());
  const envMapped = opts.alreadyMappedEnv ?? new Set(pipelineEnvironmentEvidenceByIngredientId.keys());
  // Biodiversitet er KURATERT i BIO_ROWS (ikke bare den auto-hentede fixturen), så vakta må
  // inkludere de kuraterte id-ene – ellers skriver vi et duplikat som bryter ALL_BIO_ROWS-
  // invarianten ved neste innlasting (Codex/code-review: kritisk).
  const bioMapped = opts.alreadyMappedBio ?? new Set(deduceBiodiversityEvidenceByIngredientId.keys());
  const welfareMapped =
    opts.alreadyMappedWelfare ?? new Set(pipelineWelfareEvidenceByIngredientId.keys());
  const envProductById = opts.envProductById ?? pooreNemecekProductByIngredientId;
  const denylist = opts.nonNorwegianDairy ?? NON_NORWEGIAN_DAIRY_IDS;
  const dryRun = opts.dryRun ?? false;

  const rows: GapRow[] = [];
  for (const ref of references) {
    const sourceLine = ref.sourceLines[0];
    const parsedName = sourceLine ? parseIngredientName(sourceLine) : undefined;
    if (!parsedName) {
      rows.push({
        recipeIngredientId: ref.recipeIngredientId,
        outcome: "no_name",
        dimensions: [],
        detail: `Klarte ikke å rense et navn fra «${sourceLine ?? ""}» – overlates til kanonisering/review.`,
      });
      continue;
    }

    const nutrition = await runNutritionAcquire({
      foods,
      name: parsedName,
      dryRun,
      ...(opts.nutritionFixturesDir ? { fixturesDir: opts.nutritionFixturesDir } : {}),
    });

    if (nutrition.status === "ambiguous" || nutrition.status === "no_match" || nutrition.status === "collision") {
      rows.push({
        recipeIngredientId: ref.recipeIngredientId,
        parsedName,
        outcome: "review",
        dimensions: [],
        detail: nutrition.message,
      });
      continue;
    }

    // status acquired | already_present: vi har en ing-mvt-* med kategori – top opp miljø/velferd.
    const ingredientId = nutrition.ingredientId!;
    const category = nutrition.category;
    const dimensions: string[] = [];
    if (nutrition.status === "acquired") dimensions.push("ernæring");

    // Miljø: P&N + biodiversitet (med mindre allerede dekket). P&N-produktet er det sterkeste
    // signalet for biodiversitets-tieren, så vi tråder det videre.
    // Grunnlag for biodiversitets-tieren: et ALLEREDE kjent P&N-produkt (kuratert/auto-hentet).
    // Avgjørende når miljø er dekket men biodiversitet mangler (top-up): uten dette ville bio falt
    // tilbake på kategori og kunne feil-tiere et produkt som egentlig skal til review (Codex P2).
    let envProduct = envProductById.get(ingredientId);
    if (!envMapped.has(ingredientId)) {
      const env = runEnvironmentAcquire({
        ingredientId,
        name: parsedName,
        ...(category ? { category } : {}),
        dryRun,
        ...(opts.impactFixturesDir ? { fixturesDir: opts.impactFixturesDir } : {}),
      });
      // Både «acquired» og «already_present» returnerer produktet – la et ferskt treff overstyre.
      envProduct = env.product ?? envProduct;
      if (env.status === "acquired") dimensions.push(`miljø (P&N: ${env.product})`);
    }
    if (!bioMapped.has(ingredientId)) {
      const bio = runBiodiversityAcquire({
        ingredientId,
        name: parsedName,
        ...(category ? { category } : {}),
        ...(envProduct ? { product: envProduct } : {}),
        dryRun,
        ...(opts.impactFixturesDir ? { fixturesDir: opts.impactFixturesDir } : {}),
      });
      if (bio.status === "acquired") dimensions.push(`biodiversitet (${bio.risk})`);
    }

    // Dyrevelferd: kun norsk meieri (melkeku-rubrikk).
    if (
      category === ("meieri" satisfies IngredientCategory) &&
      !denylist.has(ingredientId) &&
      !welfareMapped.has(ingredientId)
    ) {
      const welfare = runWelfareAcquire({
        ingredientId,
        dryRun,
        ...(opts.impactFixturesDir ? { fixturesDir: opts.impactFixturesDir } : {}),
      });
      if (welfare.status === "acquired") dimensions.push("dyrevelferd (melkeku)");
    }

    const acquiredSomething = dimensions.length > 0;
    rows.push({
      recipeIngredientId: ref.recipeIngredientId,
      parsedName,
      outcome:
        nutrition.status === "acquired"
          ? "acquired"
          : acquiredSomething
            ? "topped_up"
            : "already_complete",
      ingredientId,
      dimensions,
      detail:
        nutrition.status === "acquired"
          ? `«${parsedName}» → ${ingredientId} (${dimensions.join(", ")})`
          : acquiredSomething
            ? `${ingredientId} fantes; toppet opp: ${dimensions.join(", ")}`
            : `${ingredientId} har allerede full dekning.`,
    });
  }

  const acquired = rows.filter((r) => r.outcome === "acquired" || r.outcome === "topped_up");
  const review = rows.filter((r) => r.outcome === "review" || r.outcome === "no_name");
  const lines = rows.map((r) => {
    const tag =
      r.outcome === "acquired"
        ? "HENTET   "
        : r.outcome === "topped_up"
          ? "TOPPET OPP"
          : r.outcome === "already_complete"
            ? "OK       "
            : "REVIEW   ";
    return `  [${tag}] ${r.recipeIngredientId}: ${r.detail}`;
  });
  const ecotoxNote = acquired.length
    ? `\n  Merk: AGRIBALYSE-økotoksisitet hentes ikke automatisk (manuell verifikasjon) – kjør verify-skriptet ved behov.`
    : "";
  const header = dryRun
    ? `TØRRKJØRING – ${acquired.length} ingrediens(er) ville blitt hentet/toppet opp, ${review.length} til review:`
    : `Auto-innhenting ferdig: ${acquired.length} ingrediens(er) hentet/toppet opp, ${review.length} til review.`;
  const next = review.length
    ? `\n  ${review.length} ingrediens(er) går til kanonisering/manuell review (tvetydige eller ukjente).`
    : "";
  return {
    ok: true,
    message: `${header}\n${lines.join("\n")}${ecotoxNote}${next}\n  Neste: kjør «submit --step canonicalize» (matcher nå de innhentede ingrediensene).`,
  };
}
