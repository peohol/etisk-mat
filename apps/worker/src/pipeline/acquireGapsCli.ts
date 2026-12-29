import { readFile } from "node:fs/promises";
import path from "node:path";
import { ExtractedRecipe, Recipe } from "@etisk-mat/domain";
import { validateOrThrow } from "@etisk-mat/validation";
import {
  fetchFoodsCatalogue,
  findPipelineIngredient,
  parseIngredientName,
  portionWeightsOf,
  resolvePortionMassFacts,
  runNutritionAcquire,
  slugify,
  type ApiFood,
} from "@etisk-mat/matvaretabellen";
import {
  deduceBiodiversityEvidenceByIngredientId,
  NON_NORWEGIAN_DAIRY_IDS,
  pipelineWelfareEvidenceByIngredientId,
  pooreNemecekProductByIngredientId,
  runBiodiversityAcquire,
  runEnvironmentAcquire,
} from "@etisk-mat/impact";
import {
  kassalappPriceEvidenceByIngredientId,
  runPriceAcquire,
  type KassalappIngredientMapping,
  type PriceAcquireResult,
} from "@etisk-mat/public-data";
import { listIngredientDrafts, loadCandidate } from "./fileStores";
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
 *
 * PRIS (Kassalapp, ADR 0090) hentes i tillegg som et BEST-EFFORT-steg per ingrediens: når en
 * ingrediens er hentet/finnes OG har en kuratert vare, forsøker vi en fersk butikkpris (NOK/kg) og legger
 * den til radens dimensjoner. Uten kuratert vare står prisen som et synlig hull til en agent velger vare
 * (fill_gap). Pris er IKKE en del av fullstendighets-gaten (ADR 0089) og BLOKKERER ALDRI: mangler nøkkel/egress, finnes ingen produkt-treff, eller feiler nettverket, hopper vi skadefritt over (kort
 * notat) – aldri til `needsReview` og aldri endret `outcome`. Vi fabrikkerer aldri priser.
 */

/**
 * Animalske ingredienskategorier der dyrevelferd er relevant og kildedyret må være kjent (ADR 0138).
 * Meieri/kjøtt/fisk kan komme fra ulike dyr, så uten kjent kildedyr kan velferd ikke auto-innhentes
 * deterministisk – ingrediensen flagges for klassifisering i stedet for å gjette.
 */
export const ANIMAL_WELFARE_CATEGORIES: ReadonlySet<string> = new Set([
  "meieri",
  "kjøtt",
  "fisk_skalldyr",
]);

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

  // --- Pris (Kassalapp, ADR 0090) – BEST-EFFORT, blokkerer aldri ---
  /**
   * Slå pris av/på. Default: på når en nøkkel finnes (token-arg eller KASSALAPP_API_TOKEN), ellers av.
   * Settes `false` eksplisitt for å hoppe over pris helt (degraderer grasiøst uten nøkkel uansett).
   */
  priceEnabled?: boolean;
  /** Eksplisitt Kassalapp-nøkkel (test/live). Default: leses fra miljøet (KASSALAPP_API_TOKEN). */
  kassalappToken?: string;
  /** Injiserbar fetch for Kassalapp (test). Default: global fetch (live). */
  kassalappFetch?: typeof fetch;
  /** Overstyr Kassalapp-API-basen (test). */
  kassalappBase?: string;
  /** Fixtures-katalog for prislista (test). Default: public-data-pakkens egen. */
  priceFixturesDir?: string;
  /** Kuraterte varer (pinnet strekkode) per ingrediens (test). Default: `KASSALAPP_INGREDIENT_MAP`. */
  priceMapping?: readonly KassalappIngredientMapping[];
  /** Allerede prisede ingrediens-id-er (default: det committede prissnapshotet) – hopp over disse. */
  alreadyPricedIds?: ReadonlySet<string>;
}

interface GapRow {
  recipeIngredientId: string;
  parsedName?: string;
  outcome:
    | "acquired"
    | "topped_up"
    | "partial"
    | "already_complete"
    | "already_draft"
    | "review"
    | "no_name";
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

/**
 * Henter tetthet/gram-per-stykk for prisomregningen fra den matchede matvarens porsjonsdata (samme
 * kilde og logikk som masselaget, ADR 0060). Lar volum-/stykkvarer (melk, olje, egg) prises i tillegg
 * til rene vektvarer. Best-effort: finner vi ingen entydige porsjonsmål, returneres et tomt objekt og
 * prisrunneren hopper trygt over slike varer i stedet for å gjette.
 */
function priceMassContext(
  foods: ApiFood[],
  foodId: string | undefined,
): { densityGramPerMl?: number; gramPerPiece?: number } {
  if (foodId === undefined) return {};
  const food = foods.find((f) => f.foodId === foodId);
  if (!food) return {};
  // Prisen trenger bare tetthet og standardvekt per hele stykk, ikke vekten av deler eller størrelser.
  const { densityGramPerMl, gramPerPiece } = portionWeightsOf(
    resolvePortionMassFacts(food.portions),
  );
  return {
    ...(densityGramPerMl !== undefined ? { densityGramPerMl } : {}),
    ...(gramPerPiece !== undefined ? { gramPerPiece } : {}),
  };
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

  // Utkastene er også ingredienser: finnes varen der, skal den ikke hentes en gang til med samme navn.
  const drafts = await listIngredientDrafts(baseDir);
  const foods = opts.foods ?? (await fetchFoodsCatalogue());
  // P&N-SPESIFIKK vakt (ikke det aggregerte miljøkartet): en ingrediens kan ha økotoks/biodiversitet
  // uten P&N-mapping, og da skal P&N-innhentingen fortsatt kjøre (ellers rapporteres miljø som dekket
  // selv om P&N-dimensjonen mangler, Codex P2). Biodiversitet og velferd har sine egne vakter under.
  const envMapped = opts.alreadyMappedEnv ?? new Set(pooreNemecekProductByIngredientId.keys());
  // Biodiversitet er KURATERT i BIO_ROWS (ikke bare den auto-hentede fixturen), så vakta må
  // inkludere de kuraterte id-ene – ellers skriver vi et duplikat som bryter ALL_BIO_ROWS-
  // invarianten ved neste innlasting (Codex/code-review: kritisk).
  const bioMapped =
    opts.alreadyMappedBio ?? new Set(deduceBiodiversityEvidenceByIngredientId.keys());
  const welfareMapped =
    opts.alreadyMappedWelfare ?? new Set(pipelineWelfareEvidenceByIngredientId.keys());
  const nonNorwegianDairy = opts.nonNorwegianDairy ?? NON_NORWEGIAN_DAIRY_IDS;
  const envProductById = opts.envProductById ?? pooreNemecekProductByIngredientId;
  const dryRun = opts.dryRun ?? false;

  // Pris (Kassalapp, ADR 0090) – BEST-EFFORT. Av når ingen nøkkel finnes (token-arg eller miljøet),
  // ellers på med mindre `priceEnabled: false`. Uten nøkkel gjør runneren uansett ingen kall.
  const kassalappToken = opts.kassalappToken ?? process.env.KASSALAPP_API_TOKEN?.trim();
  const hasToken = kassalappToken !== undefined && kassalappToken.length > 0;
  const priceEnabled = opts.priceEnabled ?? hasToken;
  // Allerede prisede ingredienser (det committede snapshotet) hoppes over – ingen duplikat-henting.
  const alreadyPriced =
    opts.alreadyPricedIds ?? new Set(kassalappPriceEvidenceByIngredientId.keys());

  const rows: GapRow[] = [];
  /** Kort, ikke-blokkerende notat per ingrediens når pris ble hoppet over (best-effort). */
  const priceSkips: string[] = [];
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

    // Tilstanden på oppskriftslinja («frossen», «tørket») avgjør hvilken variant som hentes (#674).
    const condition = recipe.ingredients.find(
      (line) => line.ingredientId === ref.recipeIngredientId && line.condition !== undefined,
    )?.condition;

    // En linje med egen tilstand kan være en annen vare (tørket urt), så den vurderes mot katalogen.
    const draft = condition
      ? undefined
      : (drafts.find(({ id }) => id === ref.recipeIngredientId) ??
        findPipelineIngredient(slugify(parsedName), drafts));
    if (draft) {
      rows.push({
        recipeIngredientId: ref.recipeIngredientId,
        parsedName,
        outcome: "already_draft",
        ingredientId: draft.id,
        dimensions: [],
        needsReview: [],
        detail: `finnes som utkastet ${draft.id} («${draft.canonicalName}») – datahull fylles i agentkøen`,
      });
      continue;
    }

    const nutrition = await runNutritionAcquire({
      foods,
      pipelineIngredients: drafts,
      name: parsedName,
      ...(condition ? { condition } : {}),
      dryRun,
      ...(opts.nutritionFixturesDir ? { fixturesDir: opts.nutritionFixturesDir } : {}),
    });

    if (
      nutrition.status === "ambiguous" ||
      nutrition.status === "no_match" ||
      nutrition.status === "collision"
    ) {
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
    // Kategorien styrer skåringen, så en ny vare uten kjent kategori må vurderes (#674).
    if (nutrition.status === "acquired" && category === "annet") needsReview.push("kategori");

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

    // Dyrevelferd følger KILDEDYRET (ADR 0136), og velferd auto-innhentes når kildedyret er kjent og
    // rubrikk-dekt (ADR 0138): da har ingrediensen allerede velferdsbevis (welfareMapped) og trenger
    // INGEN review. Er ingrediensen animalsk (meieri/kjøtt/fisk) men UTEN kjent kildedyr, kan vi ikke
    // gjette dyret deterministisk (meieri kan være ku/geit/sau; kjøtt storfe/sau/lam/kylling/gris) –
    // den flagges for kildedyr-klassifisering (agent, ADR 0138) eller admin (`missing_welfare`), aldri
    // påført en feil verdi (ADR 0135). Kjente ikke-norske varer (denylisten) er allerede avklart.
    if (
      category !== undefined &&
      ANIMAL_WELFARE_CATEGORIES.has(category) &&
      !welfareMapped.has(ingredientId) &&
      !nonNorwegianDairy.has(ingredientId)
    ) {
      needsReview.push("dyrevelferd (kildedyr ukjent → klassifiser kildedyr)");
    }

    // Pris (Kassalapp, ADR 0090) – BEST-EFFORT, helt utenfor outcome/needsReview (ADR 0089).
    // Forsøk en fersk butikkpris (NOK/kg) for ingrediensen og legg den til dimensjonene ved treff.
    // Volum-/stykkvarer trenger tetthet/gram-per-stykk: utled dem fra den matchede matvarens
    // porsjonsdata (samme kilde som masselaget), så f.eks. melk/olje også kan prises. Enhver mangel/
    // feil gir et stille hopp med et kort notat – ALDRI en blokk, ALDRI needsReview/outcome-endring.
    if (priceEnabled && !alreadyPriced.has(ingredientId)) {
      const massCtx = priceMassContext(foods, nutrition.foodId);
      let priceResult: PriceAcquireResult;
      try {
        priceResult = await runPriceAcquire({
          ingredientId,
          ...(massCtx.densityGramPerMl !== undefined
            ? { densityGramPerMl: massCtx.densityGramPerMl }
            : {}),
          ...(massCtx.gramPerPiece !== undefined ? { gramPerPiece: massCtx.gramPerPiece } : {}),
          ...(kassalappToken ? { apiToken: kassalappToken } : {}),
          ...(opts.kassalappFetch ? { fetchImpl: opts.kassalappFetch } : {}),
          ...(opts.kassalappBase ? { base: opts.kassalappBase } : {}),
          dryRun,
          ...(opts.priceFixturesDir ? { fixturesDir: opts.priceFixturesDir } : {}),
          ...(opts.priceMapping ? { mapping: opts.priceMapping } : {}),
        });
      } catch (error) {
        // runPriceAcquire skal aldri kaste; defensiv – pris forblir best-effort og blokkerer aldri.
        priceResult = {
          status: "error",
          ingredientId,
          message: `Pris kunne ikke hentes for ${ingredientId}: ${error instanceof Error ? error.message : String(error)} (best-effort hopp).`,
        };
      }
      if (priceResult.status === "acquired") {
        dimensions.push(`pris (${priceResult.nokPerKg} kr/kg)`);
      } else if (priceResult.status !== "already_present" && priceResult.status !== "denied") {
        // Ingen kuratert vare/treff/nøkkel, eller feil: ikke-blokkerende notat (ikke needsReview).
        // `denied` (vann o.l., ADR 0139) er en BEVISST utelatelse, ikke en feil – ingen notat/støy.
        priceSkips.push(`${ingredientId}: ${priceResult.message}`);
      }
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
    const reviewSuffix =
      needsReview.length > 0 ? ` — til manuell vurdering: ${needsReview.join(", ")}` : "";
    const base =
      nutrition.status === "acquired"
        ? `«${parsedName}» → ${ingredientId} fra «${nutrition.foodName}»${category ? ` [${category}]` : ""}${dimensions.length ? ` (${dimensions.join(", ")})` : ""}`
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
              : r.outcome === "already_draft"
                ? "UTKAST   "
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
  // Pris (Kassalapp) er BEST-EFFORT og blokkerer ALDRI (ADR 0089/0090): hopp rapporteres bare som et
  // kort, ikke-blokkerende notat – det teller ikke som «trenger manuell vurdering».
  const priceNote = !priceEnabled
    ? `\n  Pris (Kassalapp): hoppet over (ingen API-nøkkel / deaktivert) – best-effort, blokkerer ikke.`
    : priceSkips.length > 0
      ? `\n  Pris (Kassalapp) ikke hentet for ${priceSkips.length} ingrediens(er) (best-effort, blokkerer ikke):\n    ${priceSkips.join("\n    ")}`
      : "";
  return {
    ok: true,
    message: `${header}\n${lines.join("\n")}${ecotoxNote}${next}${priceNote}\n  Neste: kjør «submit --step canonicalize» (matcher nå de innhentede ingrediensene).`,
  };
}
