import "server-only";
import { revalidatePath } from "next/cache";
import {
  currentPriceSnapshots,
  packageWeight,
  parseMarkedPriceLookupKey,
  type Ingredient,
} from "@etisk-mat/domain";
import {
  PRICE_LOOKUP_KEY_RULE,
  type GapFillOutcome,
  type PackageWeightLookup,
  type PricePort,
  type PriceUpdateOutcome,
} from "@etisk-mat/agent-api";
import {
  KASSALAPP_PRICE_DENYLIST,
  productById,
  productsByEan,
  readApiToken,
  searchProductPage,
} from "@etisk-mat/public-data";
import { loadIngredientCatalogue } from "@/data/ingredient-catalogue";
import { edibleFractionOf } from "@/data/ingredient-data-borrow";
import { loadActiveBorrowExpansion } from "@/lib/supabase/ingredient-data-borrow";
import {
  onCanonicalIngredientId,
  canonicalIngredientId,
  ingredientIdentity,
} from "@/data/ingredient-id-bridge";
import {
  getIngredientPriceSnapshotRepository,
  loadIngredientPriceSnapshots,
} from "@/lib/supabase/ingredient-price-snapshot";
import { expandPriceSnapshots, SEED_PRICE_EXPANSION } from "@etisk-mat/public-data";
import type { SupabaseIngredientPriceSnapshotRepository } from "@etisk-mat/repository";
import {
  agentPriceSnapshot,
  createCallLimiter,
  describePriceObservation,
  ingredientIdsForBarcode,
  isSameAgentPriceFill,
  observePrice,
  presentCurrentPrice,
  priceMassContext,
  priceWriteBlocker,
  priceAssumptionNotes,
  rankPriceCandidates,
  searchPriceTerms,
  storedPriceRationale,
} from "./price-fill-core";
import { ruleAllowsDrainedFraction, ruleAllowsWaterDensity } from "./gap-rules";
import { loadDecidedClarificationRules } from "@/lib/supabase/clarifications";

/**
 * Pris i agentflyten, web-appens del (ADR 0177). Søker og henter varer i Kassalapp med nøkkelen i
 * miljøet, regner ut kr/kg med samme kode som innhentingen og lagrer en ny, uforanderlig prisversjon i
 * `ingredient_price_snapshots`. Skåring og ingrediensside leser gjeldende versjon per forespørsel.
 */

/** Nok til at hverdagsvarene er med, uten at svaret blir tungt å lese for agenten. */
const MAX_CANDIDATES = 30;
/**
 * Søk mot Kassalapp per minutt og serverinstans. Kvoten er 60 kall i minuttet for hele nøkkelen; resten er
 * til oppslagene på varene når en pris lagres.
 */
const SEARCH_LIMIT_PER_MINUTE = 40;
const searchLimiter = createCallLimiter(SEARCH_LIMIT_PER_MINUTE, 60_000);
const AGENT_CREATED_BY_FALLBACK = "agent-api";

const NO_TOKEN_REASON =
  "Prisoppslag i Kassalapp er ikke koblet til nettsiden ennå (mangler KASSALAPP_API_TOKEN i miljøet).";

/**
 * Hvorfor agenter ikke kan fylle prishullet, eller null. Vann o.l. prises aldri (ADR 0139), og uten
 * Kassalapp-nøkkel kan koden ikke hente prisen.
 */
export function priceGapBlockedReason(ingredientId: string): string | null {
  if (KASSALAPP_PRICE_DENYLIST.has(ingredientId)) {
    return "Prises ikke (ADR 0139): springvann er gratis, og flaskevann er ikke en representativ råvarepris.";
  }
  return readApiToken() === undefined ? NO_TOKEN_REASON : null;
}

/** Ingrediensen på id (fil-id eller databasens UUID) eller slug, fra samme katalog som nettsiden. */
async function findIngredient(key: string): Promise<Ingredient | undefined> {
  const id = canonicalIngredientId(key);
  return (await loadIngredientCatalogue()).find(
    (ingredient) => ingredient.id === id || ingredient.slug === key,
  );
}

/**
 * Tetthet og vekt prisen regnes om med, inkludert redaksjonens regler om å regne ingrediensen som vann
 * når ingen kilde har tettheten (ADR 0184), og om avrent vekt for varer i lake (ADR 0191). Reglene leses per
 * kall; kan de ikke leses, antas ingenting.
 */
async function massContextFor(ingredient: Ingredient) {
  const [rules, borrowExpansion] = await Promise.all([
    loadDecidedClarificationRules(),
    loadActiveBorrowExpansion(),
  ]);
  const subject = {
    ingredientId: ingredient.id,
    slug: ingredient.slug,
    category: ingredient.category,
  };
  return priceMassContext(ingredient, {
    assumeWaterDensity: ruleAllowsWaterDensity(rules, subject),
    allowDrainedFraction: ruleAllowsDrainedFraction(rules, subject),
    borrowedDensity: borrowExpansion.borrowedDensityByIngredientId.get(ingredient.id)?.value,
  });
}

/** Spiselig andel av hel vare, egen eller lånt, fra samme oppslag som oppskriftsprisen bruker. */
async function edibleFractionFor(ingredientId: string): Promise<number | undefined> {
  return edibleFractionOf(ingredientId, await loadActiveBorrowExpansion());
}

/** Gjeldende prisgrunnlag (DB-rader foran committet snapshot) for lesing; kaster aldri. */
async function loadPriceState() {
  const snapshots = await loadIngredientPriceSnapshots();
  return {
    observations: expandPriceSnapshots(snapshots).observationByIngredientId,
    snapshots: currentPriceSnapshots(snapshots),
  };
}

/** Som `loadPriceState`, men lest direkte: en lesefeil kaster og gir ikke reservepriser. */
async function readPriceState() {
  const repo = getIngredientPriceSnapshotRepository();
  const current = onCanonicalIngredientId(repo ? await repo.listCurrent() : []);
  return {
    observations: expandPriceSnapshots(current).observationByIngredientId,
    snapshots: currentPriceSnapshots(current),
  };
}

/**
 * Vekten av én pakke av butikkvaren prisen bygger på (ADR 0184 pkt. 12), med samme tetthet og spiselige
 * andel som prisen. `null` når prisene ikke kan leses, så en reservepris aldri gir vekten.
 */
export async function loadPackageWeight(line: {
  ingredientId: string;
  countedUnit: string;
}): Promise<PackageWeightLookup | null> {
  const ingredient = await findIngredient(line.ingredientId);
  if (!ingredient) {
    return { weight: { ok: false, reason: "missing_price" }, product: null };
  }
  try {
    const [{ observations }, massContext, edibleFraction] = await Promise.all([
      readPriceState(),
      massContextFor(ingredient),
      edibleFractionFor(ingredient.id),
    ]);
    const observation = observations.get(ingredient.id);
    return {
      weight: packageWeight(observation, line.countedUnit, {
        densityGramPerMl: massContext.densityGramPerMl,
        edibleFraction,
      }),
      product: observation
        ? {
            name: observation.productName,
            ean: observation.ean ?? null,
            store: observation.store ?? null,
          }
        : null,
    };
  } catch {
    return null;
  }
}

/**
 * Gjeldende Kassalapp-pris for ingrediensen lest direkte fra databasen (ikke den forespørsels-cachede
 * utvidelsen), så en skriving aldri bygger på en reserve etter en lesefeil. `null` = ingen pris;
 * `"error"` = databasen kunne ikke leses (skrivingen avvises da: feil lukket).
 */
async function currentKassalappPrice(
  repo: SupabaseIngredientPriceSnapshotRepository,
  ingredientId: string,
): Promise<"db" | "seed" | null | "error"> {
  try {
    if (currentPriceSnapshots(await repo.listCurrent()).has(ingredientId)) return "db";
  } catch {
    return "error";
  }
  return SEED_PRICE_EXPANSION.observationByIngredientId.has(ingredientId) ? "seed" : null;
}

/**
 * Regner ut og lagrer en ny prisversjon. `fill` (fill_gap) krever at ingrediensen ikke har Kassalapp-pris;
 * `update` (update_price) krever at den har det, så en agent aldri legger seg over en pris en redaktør
 * har lagt inn (ADR 0177, tillegg: agenter skriver bare i tomme hull eller i sin egen kilde).
 */
async function storePriceVersion(
  ingredient: Ingredient,
  lookupKey: string,
  rationale: string,
  createdBy: string,
  mode: "fill" | "update",
  searchTerm?: string,
): Promise<PriceUpdateOutcome> {
  const blocked = priceGapBlockedReason(ingredient.id);
  if (blocked) return { ok: false, code: "ineligible", message: blocked };
  const items = parseMarkedPriceLookupKey(lookupKey);
  if (!items) {
    return {
      ok: false,
      code: "invalid_lookup",
      message: PRICE_LOOKUP_KEY_RULE,
    };
  }
  const repo = getIngredientPriceSnapshotRepository();
  if (!repo) return { ok: false, code: "unavailable", message: "Databasen er ikke tilgjengelig." };
  const current = await currentKassalappPrice(repo, ingredient.id);
  if (current === "error") {
    return { ok: false, code: "unavailable", message: "Klarte ikke å lese prisene. Prøv igjen." };
  }
  const blocker = priceWriteBlocker(mode, current);
  if (blocker) return blocker;

  const [ctx, edibleFraction] = await Promise.all([
    massContextFor(ingredient),
    edibleFractionFor(ingredient.id),
  ]);
  const observed = await observePrice({
    ingredientId: ingredient.id,
    items,
    edibleFraction,
    ctx,
    retrievedAt: new Date().toISOString(),
    fetchByEan: (ean) => productsByEan(ean),
    fetchById: (id) => productById(id),
  });
  if (!observed.ok) return observed;
  const assumptions = priceAssumptionNotes(observed.counted, ctx);
  try {
    await repo.insert(
      agentPriceSnapshot(
        observed.observation,
        lookupKey,
        storedPriceRationale(rationale, assumptions),
        createdBy,
        searchTerm,
      ),
    );
  } catch {
    return { ok: false, code: "error", message: "Klarte ikke å lagre prisen. Prøv igjen." };
  }
  revalidatePath(`/ingredienser/${ingredient.slug}`);
  revalidatePath("/oppskrifter", "layout");
  return {
    ok: true,
    stored: 1,
    summary: describePriceObservation(
      ingredient.canonicalName,
      observed.observation,
      edibleFraction,
      [...observed.notes, ...assumptions],
    ),
  };
}

/** fill_gap for pris (kalles fra gap-porten etter at den har bekreftet at hullet fortsatt er åpent). */
export async function fillPriceGap(input: {
  ingredientId: string;
  lookupKey: string;
  rationale: string;
  filledBy?: string;
  searchTerm?: string;
}): Promise<GapFillOutcome> {
  const ingredient = await findIngredient(input.ingredientId);
  if (!ingredient) return { ok: false, code: "not_found", message: "Fant ikke ingrediensen." };
  return storePriceVersion(
    ingredient,
    input.lookupKey,
    input.rationale,
    input.filledBy ?? AGENT_CREATED_BY_FALLBACK,
    "fill",
    input.searchTerm,
  );
}

/**
 * Underkjenning: trekker tilbake gjeldende prisversjon BARE når den fortsatt er agentens fylling (samme
 * oppslag og begrunnelse). Forrige versjon, eller det committede snapshotet, gjelder da igjen.
 */
export async function revertPriceFill(input: {
  ingredientId: string;
  lookupKey: string;
  rationale: string;
}): Promise<
  { ok: true } | { ok: false; code: "unavailable" | "changed_since_fill"; message: string }
> {
  const repo = getIngredientPriceSnapshotRepository();
  if (!repo) return { ok: false, code: "unavailable", message: "Databasen er ikke tilgjengelig." };
  const current = currentPriceSnapshots(await repo.listCurrent()).get(input.ingredientId);
  if (!isSameAgentPriceFill(current, input.lookupKey, input.rationale)) {
    return {
      ok: false,
      code: "changed_since_fill",
      message:
        "Gjeldende pris er ikke agentens fylling (endret eller lagt inn av andre). Ingenting er fjernet; gi fra deg oppgaven med blocked.",
    };
  }
  const retracted = await repo.retract(current.id, "Underkjent i uavhengig kontroll.");
  if (!retracted) {
    return {
      ok: false,
      code: "changed_since_fill",
      message: "Prisversjonen var allerede trukket tilbake. Ingenting er endret.",
    };
  }
  return { ok: true };
}

export function createWebPricePort(): PricePort {
  return {
    async searchCandidates({ ingredient: key, queries, category }) {
      const ingredient = await findIngredient(key);
      if (!ingredient) return { ok: false, code: "not_found", message: "Fant ikke ingrediensen." };
      const blocked = priceGapBlockedReason(ingredient.id);
      if (blocked) {
        return {
          ok: false,
          code: blocked === NO_TOKEN_REASON ? "unavailable" : "ineligible",
          message: blocked,
        };
      }
      const found = await searchPriceTerms({
        queries,
        ...(category !== undefined ? { category } : {}),
        search: (text, within) =>
          searchProductPage(text, {
            includeWithoutCode: true,
            ...(within !== undefined ? { category: within } : {}),
          }),
        takeCall: () => searchLimiter.take(Date.now()),
      });
      if (!found.ok) return found;
      const candidates = rankPriceCandidates(found.searches, await massContextFor(ingredient));
      return {
        ok: true,
        ingredient: { id: ingredient.id, slug: ingredient.slug, name: ingredient.canonicalName },
        candidates: candidates.slice(0, MAX_CANDIDATES),
        productsFound: candidates.length,
        searches: found.searches.map(({ query, products, hasMore }) => ({
          query,
          productsFound: products.length,
          moreInKassalapp: hasMore,
        })),
        skippedQueries: found.skipped,
      };
    },

    async findIngredient(key) {
      const ingredient = await findIngredient(key);
      return ingredient
        ? { id: ingredient.id, slug: ingredient.slug, name: ingredient.canonicalName }
        : null;
    },

    async currentPrice(ingredient) {
      const { observations, snapshots } = await loadPriceState();
      const id = ingredientIdentity.canonicalIdForRow(ingredient);
      const observation = observations.get(id);
      return observation
        ? presentCurrentPrice(observation, snapshots.get(id), await edibleFractionFor(id))
        : null;
    },

    async listCurrentPrices() {
      const [catalogue, borrows, { observations, snapshots }] = await Promise.all([
        loadIngredientCatalogue(),
        loadActiveBorrowExpansion(),
        readPriceState(),
      ]);
      return catalogue.flatMap(({ id, slug, canonicalName }) => {
        const observation = observations.get(id);
        return observation
          ? [
              {
                ingredient: { id, slug, name: canonicalName },
                price: presentCurrentPrice(
                  observation,
                  snapshots.get(id),
                  edibleFractionOf(id, borrows),
                ),
              },
            ]
          : [];
      });
    },

    async ingredientKeysForBarcode(ean) {
      const { observations, snapshots } = await loadPriceState();
      return new Set(ingredientIdsForBarcode(ean, observations, snapshots));
    },

    async storeNewVersion({ ingredientId, lookupKey, rationale, createdBy, searchTerm }) {
      const ingredient = await findIngredient(ingredientId);
      if (!ingredient) return { ok: false, code: "not_found", message: "Fant ikke ingrediensen." };
      return storePriceVersion(ingredient, lookupKey, rationale, createdBy, "update", searchTerm);
    },
  };
}
