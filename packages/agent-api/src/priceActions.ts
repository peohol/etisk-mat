import { z } from "zod";
import type { AgentRole } from "@etisk-mat/domain";
import type { ActionDefinition, ActionResult } from "./actions";
import type { AgentApiPorts, Caller } from "./ports";

/**
 * Pris i agentflyten (ADR 0177, trinn A del 2). Agenten søker selv i Kassalapp (synonymer, stavemåter,
 * produktnavn), vurderer kandidatene og velger varer med strekkode. Koden henter de valgte varene på
 * nytt fra Kassalapp, regner ut kr/kg og «typisk spenn» deterministisk, og lagrer resultatet som en ny,
 * uforanderlig prisversjon i databasen. Agenten oppgir aldri tall selv (prinsipp 9).
 *
 * Oppslaget (`lookupKey`) er 1–10 strekkoder skilt med komma. Den første er hovedvaren (hverdagsvaren
 * prisen skal stå for); resten er sammenlignbare hverdagsvarer som gir «typisk spenn».
 */

export const PRICE_LOOKUP_MAX_EANS = 10;
/** En strekkode (EAN/GTIN) har 8–14 sifre; kortere butikkoder (PLU) identifiserer ikke en vare. */
export const EAN_MIN_DIGITS = 8;
export const EAN_MAX_DIGITS = 14;
const EAN_PATTERN = new RegExp(`^\\d{${EAN_MIN_DIGITS},${EAN_MAX_DIGITS}}$`);

/** Er teksten en gyldig strekkode (bare sifre, riktig lengde)? */
export function isEan(value: string): boolean {
  return EAN_PATTERN.test(value.trim());
}

/** Regelen for lookupKey i pris, bygd fra grensene over (brukes i alle feilmeldinger). */
export const PRICE_LOOKUP_KEY_RULE = `lookupKey må være 1–${PRICE_LOOKUP_MAX_EANS} ulike strekkoder (${EAN_MIN_DIGITS}–${EAN_MAX_DIGITS} sifre) skilt med komma; PLU-koder og andre korte koder kan ikke brukes. Den første er hovedvaren.`;

/** Tolker et prisoppslag til strekkoder, eller null når formatet er ugyldig. */
export function parsePriceLookupKey(lookupKey: string): string[] | null {
  const eans = lookupKey
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (eans.length === 0 || eans.length > PRICE_LOOKUP_MAX_EANS) return null;
  if (!eans.every(isEan)) return null;
  if (new Set(eans).size !== eans.length) return null;
  return eans;
}

/** Forklaring til gap_options for pris, der valgene ikke er en fast liste. */
export const PRICE_GAP_OPTIONS_NOTE = {
  howTo: `Pris har ingen fast liste. Søk med price_candidates (prøv synonymer, stavemåter og produktnavn), velg en representativ hverdagsvare og gi strekkoden som lookupKey. Legg gjerne til opptil ${PRICE_LOOKUP_MAX_EANS - 1} sammenlignbare hverdagsvarer etter komma for «typisk spenn», f.eks. «7038010000737,7311041013663». Spennvarer som ligger for langt fra hovedvaren, utelates, og svaret sier fra om det. Koden henter varene på nytt og regner ut prisen; du oppgir aldri tall.`,
};

/** Prisen for en vare i én butikk. */
export interface PriceCandidateStore {
  store: string | null;
  packagePriceNok: number | null;
  nokPerKg: number | null;
}

/**
 * Én vare (strekkode) i Kassalapp. Pakning, pris og kr/kg gjelder butikken i midten (`store`), samme regel
 * som når prisen lagres; `stores` viser alle butikkene.
 */
export interface PriceCandidate {
  ean: string | null;
  name: string;
  brand: string | null;
  /** Kassalapps varekategori, bred til smal. Mangler for mange varer og er iblant feil. */
  category: string | null;
  store: string | null;
  stores: PriceCandidateStore[];
  packageWeight: number | null;
  packageUnit: string | null;
  /** Butikken mangler pakningsstørrelsen; den er hentet fra andre butikker med samme strekkode. */
  packageSizeFromOtherStore: boolean;
  /** Pakningen er avrent vekt (varen ligger i lake/olje), ikke nettovekt med væske. */
  drainedWeight: boolean;
  packagePriceNok: number | null;
  /** Utregnet av koden; null når varen ikke kan regnes om til kr/kg (se `notConvertibleReason`). */
  nokPerKg: number | null;
  notConvertibleReason: string | null;
  /** Kjennetegn som tyder på at varen ikke er en vanlig hverdagsvare (økologisk, barnemat, uvanlig kilopris …). */
  flags: string[];
  url: string | null;
}

export type PriceSearchOutcome =
  | {
      ok: true;
      ingredient: { id: string; slug: string; name: string };
      candidates: PriceCandidate[];
      /** Antall ulike varer som ble hentet; kan være flere enn `candidates` viser. */
      productsFound: number;
      /** Kassalapp har flere treff enn de som ble hentet (kilden oppgir ikke hvor mange). */
      moreInKassalapp: boolean;
    }
  | { ok: false; code: "not_found" | "unavailable" | "ineligible" | "error"; message: string };

export type PriceUpdateOutcome =
  | { ok: true; stored: number; summary: string }
  | {
      ok: false;
      code:
        "not_found" | "already_covered" | "unavailable" | "ineligible" | "invalid_lookup" | "error";
      message: string;
    };

/** Gjeldende pris for en ingrediens slik agenter ser den (fra databasen eller det committede snapshotet). */
export interface IngredientCurrentPrice {
  nokPerKg: number;
  nokPerKgLow: number | null;
  nokPerKgHigh: number | null;
  bandSampleSize: number | null;
  productName: string;
  store: string | null;
  /** Strekkodene prisen bygger på (hovedvaren først). */
  eans: string[];
  packageWeight: number;
  packageUnit: string;
  weightSource: string;
  retrievedAt: string;
  /** «database» = versjonert prisrad (agent eller import); «snapshot» = committet reserve. */
  origin: "database" | "snapshot";
}

/** Prisoppslag og ny prisversjon. Implementeres i web-appen, der Kassalapp-nøkkelen og databasen er. */
export interface PricePort {
  /** Slår opp ingrediensen (id eller slug) som prisarbeidet gjelder. */
  findIngredient(key: string): Promise<{ id: string; slug: string; name: string } | null>;
  /** Gjeldende pris for ingrediensen (id eller slug), eller null når den ikke har pris. */
  currentPrice(ingredient: { id: string; slug: string }): Promise<IngredientCurrentPrice | null>;
  /** Id-er og slugs for ingredienser der en strekkode inngår i gjeldende pris (for search). */
  ingredientKeysForBarcode(ean: string): Promise<ReadonlySet<string>>;
  searchCandidates(input: {
    ingredient: string;
    query: string;
    /** Avgrenser til varekategorier som inneholder teksten. */
    category?: string;
  }): Promise<PriceSearchOutcome>;
  /**
   * Legger inn en ny prisversjon for en ingrediens som allerede har pris (oppdatering). Hull fylles med
   * fill_gap; begge går gjennom samme utregning og lagring.
   */
  storeNewVersion(input: {
    ingredientId: string;
    lookupKey: string;
    rationale: string;
    createdBy: string;
  }): Promise<PriceUpdateOutcome>;
}

const ok = (data: unknown): ActionResult => ({ ok: true, data });
const fail = (code: string, message: string): ActionResult => ({ ok: false, code, message });

function pricePortOrFail(ports: AgentApiPorts): PricePort | ActionResult {
  return ports.prices ?? fail("unavailable", "Prisoppslag er ikke tilgjengelig her.");
}

function isPort(value: PricePort | ActionResult): value is PricePort {
  return !("ok" in value);
}

const Ingredient = z.string().trim().min(1).max(200);

/**
 * Gjeldende pris til get_ingredient: null når ingrediensen ikke har pris eller prisoppslag ikke finnes
 * her. En lesefeil skal ikke velte hele ingrediensoppslaget, så den gir også null.
 */
export async function ingredientPriceForAgent(
  ports: AgentApiPorts,
  ingredient: { id: string; slug: string },
): Promise<IngredientCurrentPrice | null> {
  if (!ports.prices) return null;
  try {
    return await ports.prices.currentPrice(ingredient);
  } catch {
    return null;
  }
}

/**
 * For search: når søket er en strekkode, id-er og slugs for ingrediensene den gir pris til. Tom mengde
 * når søket ikke er en strekkode eller prisoppslag ikke finnes her.
 */
export async function ingredientKeysForBarcodeQuery(
  ports: AgentApiPorts,
  query: string,
): Promise<ReadonlySet<string>> {
  if (!ports.prices || !isEan(query)) return new Set();
  return ports.prices.ingredientKeysForBarcode(query.trim());
}

/** Sier fra når agenten ikke ser alle treffene, og hva den kan gjøre; null når lista er hel. */
export function priceSearchNote(result: {
  shown: number;
  productsFound: number;
  moreInKassalapp: boolean;
}): string | null {
  const cut = result.shown < result.productsFound;
  if (!cut && !result.moreInKassalapp) return null;
  return [
    cut
      ? `Viser ${result.shown} av ${result.productsFound} varer; de minst relevante er utelatt.`
      : null,
    result.moreInKassalapp ? "Kassalapp har flere treff enn de som ble hentet." : null,
    "Mangler hverdagsvaren, søk smalere (f.eks. med pakningsstørrelse) eller avgrens med category.",
  ]
    .filter((part) => part !== null)
    .join(" ");
}

export const PRICE_ACTIONS: ActionDefinition[] = [
  {
    name: "price_candidates",
    description:
      "Søk i Kassalapp etter varer for en ingrediens (id eller slug). Prøv flere søkeord: synonymer, stavemåter, produktnavn og pakningsstørrelser. Du får én kandidat per strekkode med pakning, butikker, pakkepris og kodens utregnede kr/kg. Varer med flagg (barnemat, økologisk, uvanlig kilopris …) står sist; «uvanlig kilopris» tyder på feil pakningsstørrelse i kilden, så ikke velg varen uten å ha sjekket den. Svaret sier hvor mange varer som ble funnet, og note sier fra når lista er kuttet. Med category (f.eks. «grønnsaker») avgrenser du til Kassalapps varekategorier; varer uten kategori faller da ut. Bruk strekkoden som lookupKey i fill_gap (pris) eller update_price.",
    // Bruker nettappens Kassalapp-nøkkel, så bare roller som faktisk arbeider med innhold får søke.
    roles: ["kunnskap", "kontroll", "koordinator"] satisfies AgentRole[],
    input: z
      .object({
        ingredient: Ingredient,
        query: z.string().trim().min(2).max(100),
        category: z.string().trim().min(3).max(60).optional(),
      })
      .strict(),
    handler: async (ports: AgentApiPorts, _caller: Caller, input: unknown) => {
      const port = pricePortOrFail(ports);
      if (!isPort(port)) return port;
      const { ingredient, query, category } = input as {
        ingredient: string;
        query: string;
        category?: string;
      };
      const result = await port.searchCandidates({
        ingredient,
        query,
        ...(category !== undefined ? { category } : {}),
      });
      if (!result.ok) return fail(result.code, result.message);
      const { candidates, productsFound, moreInKassalapp } = result;
      return ok({
        ingredient: result.ingredient,
        query,
        category: category ?? null,
        productsFound,
        moreInKassalapp,
        note: priceSearchNote({ shown: candidates.length, productsFound, moreInKassalapp }),
        candidates,
      });
    },
  },
  {
    name: "update_price",
    description:
      "Legg inn en ny prisversjon for en ingrediens som allerede har pris (f.eks. når prisen er utdatert eller feil vare var valgt). Samme lookupKey-format som fill_gap for pris. Den gamle versjonen beholdes i historikken, og en uavhengig kontrollør får en kontrolloppgave. Hull uten pris fyller du med fill_gap.",
    roles: ["kunnskap", "koordinator"],
    input: z
      .object({
        ingredient: Ingredient,
        lookupKey: z.string().trim().min(1).max(200),
        rationale: z.string().trim().min(10).max(2000),
      })
      .strict(),
    handler: async (ports: AgentApiPorts, caller: Caller, input: unknown) => {
      const port = pricePortOrFail(ports);
      if (!isPort(port)) return port;
      const { ingredient, lookupKey, rationale } = input as {
        ingredient: string;
        lookupKey: string;
        rationale: string;
      };
      if (!parsePriceLookupKey(lookupKey)) {
        return fail("invalid_lookup", PRICE_LOOKUP_KEY_RULE);
      }
      const target = await port.findIngredient(ingredient);
      if (!target) return fail("not_found", "Fant ikke ingrediensen.");
      // Én prisendring til kontroll om gangen: kontrolloppgaven deles per ingrediens og dimensjon, så en
      // ny versjon før forrige er kontrollert ville ellers stått ukontrollert.
      const activeReviews = await ports.queue.list({
        statuses: ["pending", "claimed", "blocked"],
        kinds: ["quality_check"],
        limit: 200,
      });
      if (
        activeReviews.some((task) => task.subjectId === target.id && task.subjectDetail === "price")
      ) {
        return fail(
          "review_pending",
          "Forrige prisendring for denne ingrediensen venter på kontroll. Vent til kontrollen er ferdig, og prøv igjen.",
        );
      }
      const stored = await port.storeNewVersion({
        ingredientId: target.id,
        lookupKey,
        rationale,
        createdBy: caller.label,
      });
      if (!stored.ok) return fail(stored.code, stored.message);
      // Samme uavhengige kontroll som fill_gap: review_fill kan trekke tilbake nettopp denne versjonen.
      const review = await ports.queue.enqueue({
        kind: "quality_check",
        subjectType: "ingredient",
        subjectId: target.id,
        subjectDetail: "price",
        payload: { filledBy: caller.label, dimension: "price", lookupKey, rationale, update: true },
        priority: 0,
        createdBy: caller.label,
      });
      return ok({
        stored: stored.stored,
        summary: stored.summary,
        qualityCheckTaskId: review.task.id,
      });
    },
  },
];
