import { readFile } from "node:fs/promises";
import path from "node:path";
import { ExtractedRecipe, Recipe } from "@etisk-mat/domain";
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
  pipelineWelfareEvidenceByIngredientId,
  pooreNemecekProductByIngredientId,
  pooreNemecekProductCategory,
  runBiodiversityAcquire,
  runEnvironmentAcquire,
  suggestPooreNemecekProduct,
} from "@etisk-mat/impact";
import { loadCandidate } from "./fileStores";
import { recipeCanonicalizationReferences } from "./steps";

/**
 * `pnpm pipeline acquire-gaps --candidate <id> [--dry-run]` (ADR 0076): auto-innhenting av nye
 * ingredienser FØR kanonisering.
 *
 * Kjøres på status `deduped`. For hver ingrediensreferanse renses et navn fra kildelinjen, matches
 * mot det live Matvaretabellen-katalogen, og entydige nye basisvarer hentes inn på tvers av
 * dimensjonene (ernæring live + miljø P&N + biodiversitet). AGRIBALYSE-økotoksisitet og dyrevelferd
 * (norsk-spesifikk rubrikk) hentes IKKE automatisk – meieri og manglende dimensjoner flagges for
 * manuell vurdering. Best-effort og skadefritt: alt som ikke trygt kan hentes faller gjennom til
 * kanoniseringen og manuell review.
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
  /** Kjente ikke-norske meierivarer (default: index-settet) – disse er allerede avklart, ikke review. */
  nonNorwegianDairy?: ReadonlySet<string>;
  /** Eksisterende P&N-produkt per ingrediens-id (default: index-kartet) – for bio-topp-opp. */
  envProductById?: ReadonlyMap<string, string>;
}

interface GapRow {
  recipeIngredientId: string;
  parsedName?: string;
  outcome: "acquired" | "topped_up" | "partial" | "already_complete" | "review" | "no_name";
  ingredientId?: string;
  dimensions: string[];
  /** Dimensjoner som IKKE kunne hentes trygt og må vurderes manuelt (no_suggestion / velferd). */
  needsReview: string[];
  detail: string;
}

function workPath(baseDir: string, candidateId: string, file: string): string {
  return path.join(baseDir, "work", candidateId, file);
}

/**
 * Norsk søkenavn utledet av ingrediens-id-en/sluggen fra standardiseringen, f.eks.
 * «ing-rodvinseddik» → «rodvinseddik», «ing-mvt-hvitlok» → «hvitlok». Matvaretabellen-katalogen er
 * NORSK, så vi matcher mot det norske navnet – ikke den engelske kildelinjen (som aldri traff, ADR
 * 0086-oppfølging). ASCII-sluggen treffer aksentuerte katalognavn via diakritikk-folding i matcheren.
 */
function ingredientNameFromId(id: string): string {
  return id
    .replace(/^ing-(mvt-)?/, "")
    .replace(/-/g, " ")
    .trim();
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
  // P&N-SPESIFIKK vakt (ikke det aggregerte miljøkartet): en ingrediens kan ha økotoks/biodiversitet
  // uten P&N-mapping, og da skal P&N-innhentingen fortsatt kjøre (ellers rapporteres miljø som dekket
  // selv om P&N-dimensjonen mangler, Codex P2). Biodiversitet og velferd har sine egne vakter under.
  const envMapped = opts.alreadyMappedEnv ?? new Set(pooreNemecekProductByIngredientId.keys());
  // Biodiversitet er KURATERT i BIO_ROWS (ikke bare den auto-hentede fixturen), så vakta må
  // inkludere de kuraterte id-ene – ellers skriver vi et duplikat som bryter ALL_BIO_ROWS-
  // invarianten ved neste innlasting (Codex/code-review: kritisk).
  const bioMapped = opts.alreadyMappedBio ?? new Set(deduceBiodiversityEvidenceByIngredientId.keys());
  const welfareMapped =
    opts.alreadyMappedWelfare ?? new Set(pipelineWelfareEvidenceByIngredientId.keys());
  const nonNorwegianDairy = opts.nonNorwegianDairy ?? NON_NORWEGIAN_DAIRY_IDS;
  const envProductById = opts.envProductById ?? pooreNemecekProductByIngredientId;
  const dryRun = opts.dryRun ?? false;

  const rows: GapRow[] = [];
  for (const ref of references) {
    // Primært: det NORSKE navnet fra ingrediens-sluggen (standardiseringen). Reserve: rens den
    // engelske kildelinjen (sjelden nyttig mot den norske katalogen, men bedre enn ingenting).
    const slugName = ingredientNameFromId(ref.recipeIngredientId);
    const sourceLine = ref.sourceLines[0];
    const parsedName =
      slugName.length > 0 ? slugName : sourceLine ? parseIngredientName(sourceLine) : undefined;
    if (!parsedName) {
      rows.push({
        recipeIngredientId: ref.recipeIngredientId,
        outcome: "no_name",
        dimensions: [],
        needsReview: [],
        detail: `Klarte ikke å utlede et navn fra «${ref.recipeIngredientId}» – overlates til kanonisering/review.`,
      });
      continue;
    }

    // Raffiner kategorien fra P&N-produktet: matvaregruppe 06 (grønt/frukt/belg) gir bare «annet»,
    // men produktet (f.eks. «Root Vegetables») peker på «grønnsak». Brukes KUN som reserve når
    // matvaregruppe-utledningen gir «annet» (ADR 0076). Forhåndsberegnet fra navnet.
    const suggestedProduct = suggestPooreNemecekProduct(parsedName);
    const categoryFallback = suggestedProduct ? pooreNemecekProductCategory(suggestedProduct) : undefined;

    const nutrition = await runNutritionAcquire({
      foods,
      name: parsedName,
      ...(categoryFallback ? { categoryFallback } : {}),
      dryRun,
      ...(opts.nutritionFixturesDir ? { fixturesDir: opts.nutritionFixturesDir } : {}),
    });

    if (nutrition.status === "ambiguous" || nutrition.status === "no_match" || nutrition.status === "collision") {
      rows.push({
        recipeIngredientId: ref.recipeIngredientId,
        parsedName,
        outcome: "review",
        dimensions: [],
        needsReview: [],
        detail: nutrition.message,
      });
      continue;
    }

    // status acquired | already_present: vi har en ing-mvt-* med kategori – top opp miljø/biodiversitet.
    const ingredientId = nutrition.ingredientId!;
    const category = nutrition.category;
    const dimensions: string[] = [];
    const needsReview: string[] = [];
    if (nutrition.status === "acquired") dimensions.push("ernæring");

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
      else if (env.status === "no_suggestion") needsReview.push("miljø");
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
      // no_suggestion → bevisst utelatt/usikkert produkt: til manuell vurdering, ikke silent hopp (Codex P2).
      else if (bio.status === "no_suggestion") needsReview.push("biodiversitet");
    }

    // Dyrevelferd hentes IKKE automatisk: melkeku-rubrikken er NORSK-spesifikk (Animalia/regelverk),
    // og katalog-matchingen kan ikke bekrefte opphav (f.eks. importert ost). Flagg meieri for manuell
    // vurdering i stedet for å påføre norsk velferdsprovenans på antagelse (Codex P2 / provenans-prinsippet).
    // Kjente ikke-norske meierivarer (denylisten) er allerede avklart (ingen melkeku-rubrikk) – ikke review.
    if (
      category === "meieri" &&
      !welfareMapped.has(ingredientId) &&
      !nonNorwegianDairy.has(ingredientId)
    ) {
      needsReview.push("dyrevelferd (bekreft norsk opphav → acquire-welfare)");
    }

    // needsReview > 0 betyr ALLTID manuell oppfølging – også når ingenting ble hentet denne kjøringen
    // (f.eks. en eksisterende ingrediens med dokumenterte hull). Ellers ville den feilaktig blitt «OK»
    // og ikke telt med (Codex P2).
    const acquiredSomething = dimensions.length > 0;
    const outcome: GapRow["outcome"] =
      needsReview.length > 0
        ? "partial"
        : nutrition.status === "acquired"
          ? "acquired"
          : acquiredSomething
            ? "topped_up"
            : "already_complete";
    const reviewSuffix = needsReview.length > 0 ? ` — til manuell vurdering: ${needsReview.join(", ")}` : "";
    const base =
      nutrition.status === "acquired"
        ? `«${parsedName}» → ${ingredientId}${category ? ` [${category}]` : ""}${dimensions.length ? ` (${dimensions.join(", ")})` : ""}`
        : acquiredSomething
          ? `${ingredientId} fantes; toppet opp: ${dimensions.join(", ")}`
          : needsReview.length > 0
            ? `${ingredientId} fantes`
            : `${ingredientId} har allerede full dekning`;
    rows.push({
      recipeIngredientId: ref.recipeIngredientId,
      parsedName,
      outcome,
      ingredientId,
      dimensions,
      needsReview,
      detail: base + reviewSuffix,
    });
  }

  const acquired = rows.filter((r) => r.outcome === "acquired" || r.outcome === "topped_up");
  const partial = rows.filter((r) => r.outcome === "partial");
  const review = rows.filter((r) => r.outcome === "review" || r.outcome === "no_name");
  const gotData = acquired.length + partial.length; // hentet minst én dimensjon
  const lines = rows.map((r) => {
    const tag =
      r.outcome === "acquired"
        ? "HENTET   "
        : r.outcome === "topped_up"
          ? "TOPPET OPP"
          : r.outcome === "partial"
            ? "DELVIS   "
            : r.outcome === "already_complete"
              ? "OK       "
              : "REVIEW   ";
    return `  [${tag}] ${r.recipeIngredientId}: ${r.detail}`;
  });
  const ecotoxNote = gotData
    ? `\n  Merk: AGRIBALYSE-økotoksisitet hentes ikke automatisk (manuell verifikasjon) – kjør verify-skriptet ved behov.`
    : "";
  const header = dryRun
    ? `TØRRKJØRING – ${acquired.length} fullt hentet, ${partial.length} delvis (mangler dimensjon), ${review.length} til review:`
    : `Auto-innhenting ferdig: ${acquired.length} fullt hentet, ${partial.length} delvis, ${review.length} til review.`;
  const attention = partial.length + review.length;
  const next = attention
    ? `\n  ${attention} ingrediens(er) trenger manuell vurdering (delvis dekning eller tvetydig/ukjent treff).`
    : "";
  return {
    ok: true,
    message: `${header}\n${lines.join("\n")}${ecotoxNote}${next}\n  Neste: kjør «submit --step canonicalize» (matcher nå de innhentede ingrediensene).`,
  };
}
