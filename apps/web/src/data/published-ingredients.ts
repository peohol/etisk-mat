// Ingrediens-katalogen = ingrediensene som faktisk brukes i de PUBLISERTE oppskriftene
// (ADR 0070/0071/0143). Bygges fra den committede `recipeIngredientIds`-indeksen (de distinkte
// ingrediens-id-ene brukt i publiserte oppskrifter) og slås opp i Matvaretabellen-korpuset (+ ev.
// pipeline-utkast), slik at "Ingredienser"-modulen, "Hva kan jeg lage"-kurven og søket ALLTID er i
// perfekt samsvar med oppskriftene: ingen testingredienser som ikke finnes i en publisert oppskrift.
// Indeksen oppdateres med `pnpm --filter @etisk-mat/web sync:reference` når en ny ingrediens tas i bruk.
//
// Lettvekts-avhengigheter med vilje (kun korpus-data + den committede referansedataen, ingen skåring),
// slik at søkesiden og favoritt-laget kan dele katalogen uten å dra inn skåringskoden.
//
// ADR 0143 (Steg 2 – del D): oppskrifts-bundlet er pensjonert. Grunnlaget er en SYNKRON modul-konstant
// (`publishedIngredients`); den bygges fra den committede, PROD-TRYGGE referansedataen `recipeIngredientIds` (de distinkte ingrediens-id-ene brukt i de
// publiserte oppskriftene) i stedet for fra oppskriftene selv – så katalogen forblir synkron uten å lese
// oppskrifter ved modul-init. «Brukes i»-listen på ingredienssiden er derimot live
// (`recipesUsingIngredient(await publishedRecipeViews())`).

import type {
  Ingredient,
  IngredientCategory,
  IngredientDisplayOverride,
  IngredientReviewDecision,
} from "@etisk-mat/domain";
import {
  applyIngredientDisplayOverride,
  indexIngredientDisplayOverrides,
  IngredientCategory as IngredientCategoryEnum,
} from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { loadPipelineReference } from "@/data/published-recipes";
import { SEED_BORROW_EXPANSION, type BorrowExpansion } from "@/data/ingredient-data-borrow";
import {
  loadActiveBorrowExpansion,
  loadBorrowExpansionStrict,
} from "@/lib/supabase/ingredient-data-borrow";
import {
  loadActiveDisplayOverrides,
  loadIngredientDisplayOverridesStrict,
} from "@/lib/supabase/ingredient-display-override";
import { loadDeletedIngredientKeys } from "@/lib/supabase/ingredient-admin-state";
import {
  loadIngredientReviewDecisions,
  loadIngredientReviewDecisionsStrict,
} from "@/lib/supabase/ingredient-review";

/** Matvaretabellen-korpuset (id → ingrediens) – kildebelagte ingredienser med næringsdata. */
const corpusIngredientById = new Map<string, Ingredient>(
  matvaretabellenImport.ingredients.map((ingredient) => [ingredient.id, ingredient]),
);

/** Visningsrekkefølge for kategorier = domene-enumets rekkefølge (delt av alle ingrediensvisninger). */
export const INGREDIENT_CATEGORY_ORDER: readonly IngredientCategory[] =
  IngredientCategoryEnum.options;

function categoryRank(category: IngredientCategory): number {
  const index = INGREDIENT_CATEGORY_ORDER.indexOf(category);
  return index === -1 ? INGREDIENT_CATEGORY_ORDER.length : index;
}

/**
 * Distinkte ingredienser i de publiserte oppskriftene, sortert på kategori (domene-rekkefølge) og
 * deretter navn. Bygges fra den committede `recipeIngredientIds`-indeksen (de distinkte ingrediens-id-ene
 * brukt i de publiserte oppskriftene); hver id slås opp i Matvaretabellen-korpuset, ellers i de
 * publiserte utkast-ingrediensene fra pipelinen (ingredienser uten Matvaretabellen-motpart, f.eks.
 * «vann»). Ider som ikke kan slås opp utelates her, men fanges av `published-ingredients.test.ts` slik at
 * en publisert oppskrift aldri kan referere en ingrediens katalogen ikke kjenner.
 */
/** Eksportert for test: bygger katalogen med en gitt datalån-utvidelse (seed eller DB∪seed). */
export function buildPublishedIngredients(borrowExpansion: BorrowExpansion): Ingredient[] {
  const byId = new Map<string, Ingredient>();
  addResolvedIngredients(byId, loadPipelineReference().recipeIngredientIds, borrowExpansion);
  // Inkluder utlånere fra datalån (ADR 0130/0131) i katalogen, så «lånt fra X»-lenken på ingredienssiden
  // ALLTID har en gyldig side (sporbarhet) – selv om utlåneren ikke brukes direkte i en oppskrift.
  for (const lenderId of borrowExpansion.lenderIds) {
    if (byId.has(lenderId)) continue;
    const lender = corpusIngredientById.get(lenderId);
    if (lender) byId.set(lenderId, lender);
  }
  return [...byId.values()].sort(compareIngredientsForCatalogue);
}

/**
 * Slår opp ingrediens-id-er i Matvaretabellen-korpuset, ellers i pipeline-utkastene, og legger dem som
 * mangler i `byId` med lånt tetthet (ADR 0130/0131: limesaft, kajenne… får riktig gram, konsistent med
 * oppskriftsskåringen). Ider som ikke kan slås opp hoppes over.
 */
function addResolvedIngredients(
  byId: Map<string, Ingredient>,
  ingredientIds: Iterable<string>,
  borrowExpansion: BorrowExpansion,
  allowDraft: (draftId: string) => boolean = () => true,
  ingredientDrafts: readonly Ingredient[] = loadPipelineReference().ingredientDrafts,
): void {
  const draftById = new Map(ingredientDrafts.map((draft) => [draft.id, draft]));
  for (const ingredientId of ingredientIds) {
    if (byId.has(ingredientId)) continue;
    const resolved =
      corpusIngredientById.get(ingredientId) ??
      (allowDraft(ingredientId) ? draftById.get(ingredientId) : undefined);
    if (resolved) byId.set(ingredientId, borrowExpansion.applyBorrowedDensity(resolved));
  }
}

/**
 * Katalogen UTVIDET med ingrediensene i oppskrifter på vei gjennom pipelinen: til vurdering
 * (needs_review) eller holdt tilbake av manglende ingrediensdata (blocked_on_ingredients). Uten de siste
 * ville hullet som holder oppskriften tilbake, aldri blitt en oppgave. Ren funksjon (testbar uten Supabase).
 * Brukes til å måle hull, så agentene kan skaffe data for en ny ingrediens (f.eks. mozzarella i caprese)
 * FØR oppskriften publiseres, i stedet for at den publiseres uten tall.
 *
 * Korpus-ingredienser tas alltid med. Et pipeline-utkast tas bare med når det er godkjent som NY
 * ingrediens (`approvedNewDraftIds`): et uavgjort utkast kan senere slås sammen med en eksisterende
 * ingrediens, og da ville fyllingene blitt foreldreløse eller gitt avvikende data.
 */
export interface ReviewableIngredientSource {
  /** Ingrediens-id-ene i oppskriftene som er på vei gjennom pipelinen. */
  ingredientIds: readonly string[];
  /** Pipeline-utkastene (ingredienser uten Matvaretabellen-motpart). */
  ingredientDrafts: readonly Ingredient[];
}

/**
 * Oversetter en ingrediens-id til den ingrediensen gjelder etter kontrollerte sammenslåinger (ADR 0180).
 * Filene pekes om først i neste kjøring, så fram til da må nettappen gjøre det selv.
 */
export function resolveMergedIngredients(
  decisions: readonly IngredientReviewDecision[],
): (ingredientId: string) => string {
  const targetById = new Map(
    decisions.flatMap((decision) =>
      decision.decision === "matched_existing" && decision.matchedIngredientId
        ? [[decision.ingredientId, decision.matchedIngredientId] as const]
        : [],
    ),
  );
  return (ingredientId) => targetById.get(ingredientId) ?? ingredientId;
}

/** Oppskriftene på vei gjennom pipelinen, fra fil-køen. */
function pipelineReviewableSource(): ReviewableIngredientSource {
  const reference = loadPipelineReference();
  return {
    ingredientIds: reference.pendingIngredientIds,
    ingredientDrafts: reference.ingredientDrafts,
  };
}

export function withReviewableRecipeIngredients(
  catalogue: readonly Ingredient[],
  borrowExpansion: BorrowExpansion,
  approvedNewDraftIds: ReadonlySet<string>,
  deletedKeys: ReadonlySet<string> = new Set(),
  source: ReviewableIngredientSource = pipelineReviewableSource(),
): Ingredient[] {
  const byId = new Map(catalogue.map((ingredient) => [ingredient.id, ingredient]));
  const before = byId.size;
  addResolvedIngredients(
    byId,
    source.ingredientIds,
    borrowExpansion,
    (id) => approvedNewDraftIds.has(id),
    source.ingredientDrafts,
  );
  if (byId.size === before) return catalogue as Ingredient[];
  return excludeDeletedIngredients([...byId.values()], deletedKeys).sort(
    compareIngredientsForCatalogue,
  );
}

/** Katalog-sortering: kategori (domene-rekkefølge), deretter navn (norsk). Delt så en re-sortering
 * etter et visningsoverlegg (endret navn/kategori) bruker nøyaktig samme rekkefølge. */
function compareIngredientsForCatalogue(a: Ingredient, b: Ingredient): number {
  const byCategory = categoryRank(a.category) - categoryRank(b.category);
  return byCategory !== 0 ? byCategory : a.canonicalName.localeCompare(b.canonicalName, "nb");
}

/**
 * Legger admin-redigerte visningsnavn/kategorier (ADR 0152) OPPÅ en katalog-liste og re-sorterer, så
 * listen forblir kategori-ordnet også når et overlegg flyttet en ingrediens til en annen kategori.
 * No-op (returnerer samme liste) når det ikke finnes overlegg – den raske stien.
 */
export function applyDisplayOverridesToCatalogue(
  ingredients: readonly Ingredient[],
  overrides: ReadonlyMap<string, IngredientDisplayOverride>,
): Ingredient[] {
  if (overrides.size === 0) return ingredients as Ingredient[];
  return ingredients
    .map((ingredient) => applyIngredientDisplayOverride(ingredient, overrides.get(ingredient.id)))
    .sort(compareIngredientsForCatalogue);
}

/**
 * Ingrediens-katalogen for web-appen (kun ingredienser brukt i publiserte oppskrifter + datalån-
 * utlånere). STATISK seed-variant uten redaktørens navn, kategori og slettinger: bare grunnlag for de
 * per-forespørsel-variantene under og for tester. Sider bruker `loadPublishedIngredients()` (ingrediensene
 * i publiserte oppskrifter) eller `loadIngredientCatalogue()` (hele katalogen), se #608.
 */
export const publishedIngredients: Ingredient[] = buildPublishedIngredients(SEED_BORROW_EXPANSION);

/** Slår opp en katalog-ingrediens på slug (synkron, seed). */
export function publishedIngredientBySlug(slug: string): Ingredient | undefined {
  return publishedIngredients.find((ingredient) => ingredient.slug === slug);
}

// Per-forespørsel katalog (DB∪seed), memoisert på datalån-signaturen (rute-trygt, jf. recipe-data 4b).
const publishedIngredientsCache = new Map<string, Ingredient[]>();
const PUBLISHED_INGREDIENTS_CACHE_MAX = 8;

/**
 * Fjerner ingredienser admin har slettet (ADR 0167) fra en katalog-liste. Ren funksjon (testbar uten
 * Supabase). No-op (returnerer samme liste) når ingen er slettet – den raske stien.
 */
export function excludeDeletedIngredients(
  ingredients: readonly Ingredient[],
  deletedKeys: ReadonlySet<string>,
): Ingredient[] {
  if (deletedKeys.size === 0) return ingredients as Ingredient[];
  return ingredients.filter((ingredient) => !deletedKeys.has(ingredient.id));
}

/** Det databasen sier om hvilke ingredienser katalogen har, og kategorien deres. */
export interface CatalogueBasis {
  borrowExpansion: BorrowExpansion;
  decisions: readonly IngredientReviewDecision[];
  overrides: ReadonlyMap<string, IngredientDisplayOverride>;
}

/**
 * Grunnlaget til visning. Kan noe ikke leses, brukes det som er i koden: da tas ingen nye utkast med, bare
 * ingrediensene fra Matvaretabellen.
 */
async function loadCatalogueBasis(): Promise<CatalogueBasis> {
  const [borrowExpansion, decisions, overrides] = await Promise.all([
    loadActiveBorrowExpansion(),
    loadIngredientReviewDecisions(),
    loadActiveDisplayOverrides(),
  ]);
  return { borrowExpansion, decisions, overrides };
}

/**
 * Som over, men `null` når noe ikke kan leses. For den som handler på at en ingrediens IKKE er i katalogen,
 * som når oppgaver uten et hull avbrytes: en halv katalog ser ut som at hullene er borte.
 */
export async function loadCatalogueBasisStrict(): Promise<CatalogueBasis | null> {
  const [borrowExpansion, decisions, overrides] = await Promise.all([
    loadBorrowExpansionStrict(),
    loadIngredientReviewDecisionsStrict(),
    loadIngredientDisplayOverridesStrict(),
  ]);
  if (borrowExpansion === null || decisions === null || overrides === null) return null;
  return { borrowExpansion, decisions, overrides: indexIngredientDisplayOverrides(overrides) };
}

/**
 * Ingrediens-katalogen for én forespørsel med aktive datalån (DB∪seed): lånt tetthet på låntakere og
 * DB-utlånere tatt med (så «lånt fra X»-lenken alltid har en side). Rask sti (statisk seed-katalog) når
 * ingen DB-lån finnes. Ingredienser admin har slettet (ADR 0167) er alltid utelatt.
 */
export async function loadPublishedIngredients(
  basis?: Pick<CatalogueBasis, "borrowExpansion" | "overrides">,
): Promise<Ingredient[]> {
  const [borrowExpansion, overrides, deletedKeys] = await Promise.all([
    basis?.borrowExpansion ?? loadActiveBorrowExpansion(),
    basis?.overrides ?? loadActiveDisplayOverrides(),
    loadDeletedIngredientKeys(),
  ]);
  const base = borrowExpandedIngredients(borrowExpansion);
  const visible = excludeDeletedIngredients(base, deletedKeys);
  // Visningsoverlegg (ADR 0152) legges oppå den (datalån-)cachede basen per forespørsel – de rører bare
  // navn/kategori, aldri tetthet/næring, så de påvirker ikke datalån-cachen. No-op uten overlegg.
  return applyDisplayOverridesToCatalogue(visible, overrides);
}

/** Katalogen med aktive datalån (DB∪seed), FØR visningsoverlegg. Cachet på datalån-signaturen. */
function borrowExpandedIngredients(expansion: BorrowExpansion): Ingredient[] {
  if (expansion === SEED_BORROW_EXPANSION) return publishedIngredients;
  const cached = publishedIngredientsCache.get(expansion.signature);
  if (cached) return cached;
  const built = buildPublishedIngredients(expansion);
  if (publishedIngredientsCache.size >= PUBLISHED_INGREDIENTS_CACHE_MAX) {
    const oldest = publishedIngredientsCache.keys().next().value;
    if (oldest !== undefined) publishedIngredientsCache.delete(oldest);
  }
  publishedIngredientsCache.set(expansion.signature, built);
  return built;
}

/** En kanonisk ingrediens som admin kan velge i `choose_match` (id + lesbart navn). */
export interface CanonicalIngredientOption {
  id: string;
  name: string;
}

/**
 * Hele det kanoniske ingrediens-korpuset (Matvaretabellen + publiserte pipeline-utkast) som id/navn-par,
 * sortert på navn. Brukes som autocomplete-forslag (`<datalist>`) når admin retter en USIKKER match i
 * review-flaten (ADR 0117/0118) – ikke-begrensende: admin kan fortsatt taste en hvilken som helst id.
 */
function buildCanonicalIngredientOptions(): CanonicalIngredientOption[] {
  const byId = new Map<string, string>();
  for (const ingredient of matvaretabellenImport.ingredients) {
    byId.set(ingredient.id, ingredient.canonicalName);
  }
  for (const draft of loadPipelineReference().ingredientDrafts) {
    if (!byId.has(draft.id)) byId.set(draft.id, draft.canonicalName);
  }
  return [...byId.entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "nb"));
}

/** Det kanoniske ingrediens-korpuset (id/navn) for `choose_match`-autocomplete. */
export const canonicalIngredientOptions: CanonicalIngredientOption[] =
  buildCanonicalIngredientOptions();

/** Kjente kanoniske id-er (for rask validering). */
const canonicalIngredientIdSet = new Set(canonicalIngredientOptions.map((option) => option.id));

/** ENTYDIG navn (lowercase) → id. Tvetydige navn (samme navn på flere id-er) utelates (kan ikke mappes trygt). */
const canonicalIngredientIdByName = (() => {
  const count = new Map<string, number>();
  const idByName = new Map<string, string>();
  for (const option of canonicalIngredientOptions) {
    const key = option.name.toLowerCase();
    count.set(key, (count.get(key) ?? 0) + 1);
    idByName.set(key, option.id);
  }
  for (const [key, n] of count) if (n > 1) idByName.delete(key);
  return idByName;
})();

/**
 * Løser admins `choose_match`-input til en kanonisk ingrediens-id, eller `undefined` hvis det ikke kan
 * løses trygt (ADR 0117/0118). Siden «Velg match»-feltet nå er navne-søk (`<datalist>`), kan nettleseren
 * poste et tastet NAVN i stedet for id-en hvis admin ikke valgte et forslag – da ville linjen blitt
 * re-nøklet til en ukjent id (Codex P2). Rekkefølge:
 *  1. Kjent id → bruk som den er.
 *  2. Entydig ingrediensnavn → map til id-en.
 *  3. Bevisst id-innliming (`ing-…`) som web-korpuset ikke kjenner → tillat (apply-laget tåler ukjent id).
 *  4. Ellers (tastet navn/typo uten treff) → `undefined` (avvises av server-handlingen).
 */
export function resolveCanonicalIngredientId(input: string): string | undefined {
  const trimmed = input.trim();
  if (trimmed.length === 0) return undefined;
  if (canonicalIngredientIdSet.has(trimmed)) return trimmed;
  const byName = canonicalIngredientIdByName.get(trimmed.toLowerCase());
  if (byName !== undefined) return byName;
  return /^ing-[a-z0-9-]+$/i.test(trimmed) ? trimmed : undefined;
}

/** Ingrediens-id-ene i oppskrifter på vei gjennom pipelinen. Et utkast som er slått sammen, gir målet. */
function pendingIngredientIds(decisions: readonly IngredientReviewDecision[]): string[] {
  return pipelineReviewableSource().ingredientIds.map(resolveMergedIngredients(decisions));
}

/**
 * Ingrediensene i oppskriftene (per forespørsel, DB∪seed): katalogen, med utlånere, pluss ingrediensene i
 * oppskrifter på vei gjennom pipelinen. Grunnlaget for ingredienssidene. Slettede ingredienser er alltid
 * utelatt.
 */
export async function loadRecipeCatalogueIngredients(
  givenBasis?: CatalogueBasis,
): Promise<Ingredient[]> {
  const basis = givenBasis ?? (await loadCatalogueBasis());
  const { borrowExpansion, decisions, overrides } = basis;
  const [catalogue, deletedKeys] = await Promise.all([
    loadPublishedIngredients(basis),
    loadDeletedIngredientKeys(),
  ]);
  const approvedNewDraftIds = new Set(
    decisions
      .filter((decision) => decision.decision === "approved_new")
      .map((decision) => decision.ingredientId),
  );
  // Overleggene legges på til slutt, så også ingrediensene fra oppskrifter til vurdering får redaktørens
  // navn og kategori (idempotent for resten).
  return applyDisplayOverridesToCatalogue(
    withReviewableRecipeIngredients(catalogue, borrowExpansion, approvedNewDraftIds, deletedKeys, {
      ...pipelineReviewableSource(),
      ingredientIds: pendingIngredientIds(decisions),
    }),
    overrides,
  );
}

/**
 * Katalogen uten ingredienser som bare står der fordi de låner bort vekten sin («Sennep» til
 * dijonsennep, #718). Ingen oppskrift bruker dem, så klima og pris for dem er ikke arbeid som gjenstår.
 */
export function withoutUnusedWeightLenders(
  catalogue: readonly Ingredient[],
  borrowExpansion: Pick<BorrowExpansion, "weightOnlyLenderIds">,
  usedIds: ReadonlySet<string>,
): Ingredient[] {
  return catalogue.filter(
    ({ id }) => usedIds.has(id) || !borrowExpansion.weightOnlyLenderIds.has(id),
  );
}

/**
 * Ingrediensene agentene og «Mangler»-oversikten måler hull for: katalogen uten vektutlånere som ingen
 * oppskrift bruker, verken en publisert eller en på vei gjennom pipelinen.
 */
export async function loadGapCatalogueIngredients(
  givenBasis?: CatalogueBasis,
): Promise<Ingredient[]> {
  const basis = givenBasis ?? (await loadCatalogueBasis());
  return withoutUnusedWeightLenders(
    await loadRecipeCatalogueIngredients(basis),
    basis.borrowExpansion,
    new Set([
      ...loadPipelineReference().recipeIngredientIds,
      ...pendingIngredientIds(basis.decisions),
    ]),
  );
}
