import "server-only";
import { revalidatePath } from "next/cache";
import { currentPriceSnapshots, type Ingredient } from "@etisk-mat/domain";
import {
  parsePriceLookupKey,
  type GapFillOutcome,
  type PricePort,
  type PriceUpdateOutcome,
} from "@etisk-mat/agent-api";
import {
  KASSALAPP_PRICE_DENYLIST,
  productsByEan,
  readApiToken,
  searchProducts,
  type PricePerKgContext,
} from "@etisk-mat/public-data";
import { loadPublishedIngredients } from "@/data/published-ingredients";
import { getLiveIngredients } from "@/data/live-ingredients";
import { getIngredientPriceSnapshotRepository } from "@/lib/supabase/ingredient-price-snapshot";
import {
  agentPriceSnapshot,
  describePriceObservation,
  isSameAgentPriceFill,
  observeFromEans,
  toPriceCandidate,
} from "./price-fill-core";

/**
 * Pris i agentflyten, web-appens del (ADR 0177). Søker og henter varer i Kassalapp med nøkkelen i
 * miljøet, regner ut kr/kg med samme kode som innhentingen og lagrer en ny, uforanderlig prisversjon i
 * `ingredient_price_snapshots`. Skåring og ingrediensside leser gjeldende versjon per forespørsel.
 */

const MAX_CANDIDATES = 30;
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

async function findIngredient(key: string): Promise<Ingredient | undefined> {
  const [corpus, live] = await Promise.all([loadPublishedIngredients(), getLiveIngredients()]);
  const all = [
    ...corpus,
    ...(live.status === "ok" ? live.items.map((item) => item.ingredient) : []),
  ];
  return all.find((ingredient) => ingredient.id === key || ingredient.slug === key);
}

function massContext(ingredient: Ingredient): PricePerKgContext {
  return {
    ...(ingredient.densityGramPerMl !== undefined
      ? { densityGramPerMl: ingredient.densityGramPerMl }
      : {}),
    ...(ingredient.gramPerPiece !== undefined ? { gramPerPiece: ingredient.gramPerPiece } : {}),
  };
}

/** Regner ut og lagrer en ny prisversjon. Felles for fill_gap (hull) og update_price (oppdatering). */
async function storePriceVersion(
  ingredient: Ingredient,
  lookupKey: string,
  rationale: string,
  createdBy: string,
): Promise<PriceUpdateOutcome> {
  const blocked = priceGapBlockedReason(ingredient.id);
  if (blocked) return { ok: false, code: "ineligible", message: blocked };
  const eans = parsePriceLookupKey(lookupKey);
  if (!eans) {
    return {
      ok: false,
      code: "invalid_lookup",
      message: "lookupKey må være 1–10 ulike strekkoder skilt med komma.",
    };
  }
  const repo = getIngredientPriceSnapshotRepository();
  if (!repo) return { ok: false, code: "unavailable", message: "Databasen er ikke tilgjengelig." };

  const observed = await observeFromEans({
    ingredientId: ingredient.id,
    eans,
    ctx: massContext(ingredient),
    retrievedAt: new Date().toISOString(),
    fetchByEan: (ean) => productsByEan(ean),
  });
  if (!observed.ok) return observed;
  try {
    await repo.insert(agentPriceSnapshot(observed.observation, lookupKey, rationale, createdBy));
  } catch {
    return { ok: false, code: "error", message: "Klarte ikke å lagre prisen. Prøv igjen." };
  }
  revalidatePath(`/ingredienser/${ingredient.slug}`);
  revalidatePath("/oppskrifter", "layout");
  return {
    ok: true,
    stored: 1,
    summary: describePriceObservation(ingredient.canonicalName, observed.observation),
  };
}

/** fill_gap for pris (kalles fra gap-porten etter at den har bekreftet at hullet fortsatt er åpent). */
export async function fillPriceGap(input: {
  ingredientId: string;
  lookupKey: string;
  rationale: string;
}): Promise<GapFillOutcome> {
  const ingredient = await findIngredient(input.ingredientId);
  if (!ingredient) return { ok: false, code: "not_found", message: "Fant ikke ingrediensen." };
  return storePriceVersion(ingredient, input.lookupKey, input.rationale, AGENT_CREATED_BY_FALLBACK);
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
  const current = currentPriceSnapshots(await repo.list()).get(input.ingredientId);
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
    async searchCandidates({ ingredient: key, query }) {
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
      let products;
      try {
        products = await searchProducts(query);
      } catch {
        return { ok: false, code: "error", message: "Kassalapp svarte ikke. Prøv igjen om litt." };
      }
      const ctx = massContext(ingredient);
      return {
        ok: true,
        ingredient: { id: ingredient.id, slug: ingredient.slug, name: ingredient.canonicalName },
        candidates: products
          .slice(0, MAX_CANDIDATES)
          .map((product) => toPriceCandidate(product, ctx)),
      };
    },

    async storeNewVersion({ ingredient: key, lookupKey, rationale, createdBy }) {
      const ingredient = await findIngredient(key);
      if (!ingredient) return { ok: false, code: "not_found", message: "Fant ikke ingrediensen." };
      const stored = await storePriceVersion(ingredient, lookupKey, rationale, createdBy);
      return stored.ok ? { ...stored, ingredientId: ingredient.id } : stored;
    },
  };
}
