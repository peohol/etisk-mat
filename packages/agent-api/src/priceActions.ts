import { z } from "zod";
import {
  EAN_MAX_DIGITS,
  EAN_MIN_DIGITS,
  FRESH_PRICE_WINDOW_DAYS,
  isEan,
  MAX_PRICE_AGE_YEARS,
  parseMarkedPriceLookupKey,
  priceAge,
  PRICE_ITEM_FORM_LABELS,
  PRICE_LOOKUP_KEY_MAX_LENGTH,
  PRICE_LOOKUP_MAX_CODES,
  SEARCH_TERM_MAX,
  type AgentRole,
} from "@etisk-mat/domain";
import type { ActionDefinition, ActionResult } from "./actions";
import { findIngredient } from "./ingredientLookup";
import { searchTermsFor } from "./ingredientNames";
import type { AgentApiPorts, Caller } from "./ports";

/**
 * Pris i agentflyten (ADR 0177, trinn A del 2). Agenten søker selv i Kassalapp (synonymer, stavemåter,
 * produktnavn), vurderer kandidatene og velger varer. Koden henter de valgte varene på
 * nytt fra Kassalapp, regner ut kr/kg og «typisk spenn» deterministisk, og lagrer resultatet som en ny,
 * uforanderlig prisversjon i databasen. Agenten oppgir aldri tall selv (prinsipp 9).
 *
 * Oppslaget (`lookupKey`) er varene skilt med komma, hver med strekkode eller butikkvare og merket som hel
 * eller renset (`priceLookup.ts` i domenet). Den første er hovedvaren (hverdagsvaren prisen skal stå for); resten er
 * sammenlignbare hverdagsvarer som gir «typisk spenn».
 */

const { whole: WHOLE, edible: EDIBLE } = PRICE_ITEM_FORM_LABELS;

/** Hva merket på hver vare betyr. Vises agenten der den velger varer. */
const ITEM_FORM_RULE = `Merk hver vare: «:${WHOLE}» når noe i pakningens vekt vanligvis ikke spises (skall, stein, skrell, bein, stilk, kjernehus), «:${EDIBLE}» når alt i pakningen kan spises (skrelt, pillet, uten stein, frosne grønnsaker, juice, mel). Koden regner da om til pris per spiselig kilo. Se etter det i varenavnet, og skriv i begrunnelsen hva merket bygger på.`;

/** Hvordan varer uten strekkode oppgis (#639). */
const STORE_PRODUCT_RULE =
  "Varer uten strekkode, som løsvekt, oppgis med lookupCode fra price_candidates: Kassalapps id og butikken, f.eks. «5103@JOKER_NO». Korte butikkoder (PLU) kan ikke brukes alene, for de kan bety ulike varer i ulike butikker. Selges samme vare under flere koder, skill dem med «+» («5251@JOKER_NO+10265@SPAR_NO»), så velges butikken i midten blant dem. Slå bare sammen samme slags vare (ikke økologisk med vanlig, eller hel med oppkuttet), og høyst én kode per butikk.";

/** Regelen for lookupKey i pris, bygd fra grensene (brukes i alle feilmeldinger). */
export const PRICE_LOOKUP_KEY_RULE = `lookupKey må være 1–${PRICE_LOOKUP_MAX_CODES} ulike strekkoder (${EAN_MIN_DIGITS}–${EAN_MAX_DIGITS} sifre) eller butikkvarer skilt med komma, hver vare med «:${WHOLE}» eller «:${EDIBLE}» etter. Den første er hovedvaren. ${STORE_PRODUCT_RULE} ${ITEM_FORM_RULE}`;

/** Forklaring til gap_options for pris, der valgene ikke er en fast liste. */
export const PRICE_GAP_OPTIONS_NOTE = {
  howTo: `Pris har ingen fast liste. Søk med price_candidates (uten query søkes det på navnet, synonymene og søkeordene som er registrert; prøv ellers andre stavemåter og produktnavn), velg en representativ hverdagsvare og gi lookupCode (strekkoden når varen har en) som lookupKey. ${STORE_PRODUCT_RULE} ${ITEM_FORM_RULE} Legg gjerne til opptil ${PRICE_LOOKUP_MAX_CODES - 1} sammenlignbare hverdagsvarer etter komma for «typisk spenn», f.eks. «7038010000737:${EDIBLE},7311041013663:${EDIBLE}». Spennvarer som ligger for langt fra hovedvaren, utelates, og svaret sier fra om det. Koden henter varene på nytt og regner ut prisen; du oppgir aldri tall.`,
};

/** Prisen for en vare i én butikk. */
export interface PriceCandidateStore {
  store: string | null;
  /** Dagligvare, grossist, restsalg eller spesialbutikk. */
  storeType: string;
  packagePriceNok: number | null;
  nokPerKg: number | null;
  /** Når Kassalapp sist så prisen i butikken, eller null når datoen mangler. */
  priceDate: string | null;
  /** Hvorfor butikken ikke teller med i butikken i midten, eller null når den gjør det. */
  notCountedReason: string | null;
}

/**
 * Én vare i Kassalapp: en strekkode i alle butikkene, eller én butikks vare uten strekkode. Pakning, pris og kr/kg gjelder butikken i midten (`store`), samme regel
 * som når prisen lagres; `stores` viser alle butikkene.
 */
export interface PriceCandidate {
  /** Strekkoden, eller null når varen ikke har en. */
  ean: string | null;
  /** Koden varen velges med i `lookupKey`: strekkoden, ellers butikkvaren («5103@JOKER_NO»). */
  lookupCode: string | null;
  /** Butikkens egen korte kode (PLU), bare til opplysning. */
  shortCode: string | null;
  name: string;
  brand: string | null;
  /** Kassalapps varekategori, bred til smal. Mangler for mange varer og er iblant feil. */
  category: string | null;
  store: string | null;
  stores: PriceCandidateStore[];
  /**
   * Alle radene for strekkoden er med, så kiloprisen er den samme som når prisen lagres. Ellers bygger den bare
   * på radene søket ga, og kan endre seg.
   */
  storesComplete: boolean;
  packageWeight: number | null;
  packageUnit: string | null;
  /** Butikken mangler pakningsstørrelsen; den er hentet fra andre butikker med samme strekkode. */
  packageSizeFromOtherStore: boolean;
  /** Pakningen er avrent vekt (varen ligger i lake/olje), ikke nettovekt med væske. */
  drainedWeight: boolean;
  /** Hva pakningsvekten bygger på når den ikke er pakningens egen vekt eller volum; ellers null. */
  packageWeightNote: string | null;
  packagePriceNok: number | null;
  /** Utregnet av koden; null når varen ikke kan regnes om til kr/kg (se `notConvertibleReason`). */
  nokPerKg: number | null;
  /** Prisdatoen i butikken i midten (`store`). */
  priceDate: string | null;
  notConvertibleReason: string | null;
  /** Kjennetegn som tyder på at varen ikke er en vanlig hverdagsvare (økologisk, barnemat, pris fra grossist, uvanlig kilopris …). */
  flags: string[];
  /** Søkeordene som fant varen. */
  matchedTerms: string[];
  url: string | null;
}

/** Ett søk som er gjort, og hvor mange varer det ga. */
export interface PriceTermSearch {
  query: string;
  productsFound: number;
  /** Kassalapp har flere treff enn de som ble hentet (kilden oppgir ikke hvor mange). */
  moreInKassalapp: boolean;
}

export type PriceSearchOutcome =
  | {
      ok: true;
      ingredient: { id: string; slug: string; name: string };
      candidates: PriceCandidate[];
      /** Antall ulike varer som ble hentet; kan være flere enn `candidates` viser. */
      productsFound: number;
      searches: PriceTermSearch[];
      /** Ord det ikke ble søkt på, fordi kvoten var brukt opp eller kilden ikke svarte. */
      skippedQueries: string[];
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
  /** Strekkodene prisen bygger på (hovedvaren først). Varer uten strekkode står bare i `lookupKey`. */
  eans: string[];
  /** Alle varene med merket hel/renset, slik fill_gap og update_price tar imot dem. */
  lookupKey: string;
  /** Spiselig andel av en hel vare (0–1) fra Matvaretabellen, eller null når den er ukjent. */
  edibleFraction: number | null;
  /**
   * Prisen oppskriftene regner med: per spiselig kilo, og justert for prisstigning når butikkprisen er
   * gammel. Null når prisen er for gammel til å brukes.
   */
  nokPerEdibleKg: number | null;
  /** Hvorfor prisen ikke kunne rettes for det som ikke spises, eller null. */
  edibleNote: string | null;
  /** Hva alderen på butikkprisen gjør med prisen oppskriftene regner med, eller null når den er fersk. */
  ageNote: string | null;
  packageWeight: number;
  packageUnit: string;
  weightSource: string;
  /** Når Kassalapp så prisen i butikken. null = ukjent (eldre rader mangler datoen). */
  priceDate: string | null;
  /** Hvor mange butikker prisen er valgt blant. null = ukjent. */
  storeCount: number | null;
  /** Når vi hentet prisen. */
  retrievedAt: string;
  /** Søkeordet varen ble funnet med, når det er lagret. */
  searchTerm: string | null;
  /** «database» = versjonert prisrad (agent eller import); «snapshot» = committet reserve. */
  origin: "database" | "snapshot";
}

/** En ingrediens og prisen den har nå. */
export interface IngredientWithPrice {
  ingredient: { id: string; slug: string; name: string };
  price: IngredientCurrentPrice;
}

/** Hvorfor en pris bør fornyes. */
export const PRICE_RENEWAL_REASONS = {
  expired: `prisen er over ${MAX_PRICE_AGE_YEARS} år gammel, så ingrediensen mangler pris`,
  old_price: "prisen er gammel hos kilden, så oppskriftene bruker et anslag",
  unknown_date: "prisdatoen ble ikke lagret",
  old_method: "valgt med den eldre metoden (laveste pris)",
} as const;
export type PriceRenewalReason = keyof typeof PRICE_RENEWAL_REASONS;

/** Alder i dager før en pris bør fornyes, når kalleren ikke oppgir noe annet. */
export const PRICE_RENEWAL_DEFAULT_DAYS = FRESH_PRICE_WINDOW_DAYS;

export interface PriceToRenew extends IngredientWithPrice {
  ageDays: number;
  reasons: PriceRenewalReason[];
}

/**
 * Prisene som bør fornyes, eldste først. Alderen regnes fra kildens prisdato, ellers fra da vi hentet
 * prisen. Den committede reserven er valgt med laveste pris og bør alltid fornyes.
 */
export function pricesToRenew(
  prices: readonly IngredientWithPrice[],
  options: { olderThanDays: number; now: Date },
): PriceToRenew[] {
  return prices
    .map(({ ingredient, price }) => {
      const seen = Date.parse(price.priceDate ?? price.retrievedAt);
      const ageDays = Math.floor((options.now.getTime() - seen) / 86_400_000);
      const age = priceAge(
        { sourcePriceDate: price.priceDate, retrievedAt: price.retrievedAt },
        options.now,
      );
      const reasons: PriceRenewalReason[] = [
        ...(age === "expired" ? (["expired"] as const) : []),
        ...(ageDays > options.olderThanDays ? (["old_price"] as const) : []),
        ...(price.origin === "snapshot"
          ? (["old_method"] as const)
          : price.priceDate === null
            ? (["unknown_date"] as const)
            : []),
      ];
      return { ingredient, price, ageDays, reasons };
    })
    .filter(({ reasons }) => reasons.length > 0)
    .sort((a, b) => b.ageDays - a.ageDays || a.ingredient.slug.localeCompare(b.ingredient.slug));
}

/** Prisoppslag og ny prisversjon. Implementeres i web-appen, der Kassalapp-nøkkelen og databasen er. */
export interface PricePort {
  /** Slår opp ingrediensen (id eller slug) som prisarbeidet gjelder. */
  findIngredient(key: string): Promise<{ id: string; slug: string; name: string } | null>;
  /** Alle ingredienser med Kassalapp-pris. */
  listCurrentPrices(): Promise<IngredientWithPrice[]>;
  /** Gjeldende pris for ingrediensen (id eller slug), eller null når den ikke har pris. */
  currentPrice(ingredient: { id: string; slug: string }): Promise<IngredientCurrentPrice | null>;
  /** Id-ene til ingrediensene der en strekkode inngår i gjeldende pris (for search). */
  ingredientKeysForBarcode(ean: string): Promise<ReadonlySet<string>>;
  searchCandidates(input: {
    ingredient: string;
    /** Søkes i rekkefølge og slås sammen til én liste. */
    queries: readonly string[];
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
    searchTerm?: string;
  }): Promise<PriceUpdateOutcome>;
}

/** Et søkeord slik agenten oppgir det. */
export const PriceSearchTerm = z.string().trim().min(2).max(SEARCH_TERM_MAX);

/** Hvor mange ord ett kall søker på, så ett oppslag ikke bruker opp kvoten mot Kassalapp. */
export const PRICE_SEARCH_MAX_TERMS = 6;

/**
 * Ordene price_candidates søker på når agenten ikke oppgir noe selv: navnet, ordet gjeldende pris ble
 * funnet med, synonymene og til slutt de rene søkeordene. Like ord tas bare med én gang.
 */
export function priceSearchTerms(input: {
  name: string;
  priceTerm: string | null;
  synonyms: readonly string[];
  searchTerms: readonly string[];
}): string[] {
  const terms = new Map<string, string>();
  for (const term of [
    input.name,
    ...(input.priceTerm ? [input.priceTerm] : []),
    ...input.synonyms,
    ...input.searchTerms,
  ]) {
    const key = term.trim().toLocaleLowerCase("nb-NO");
    if (key.length >= 2 && !terms.has(key)) terms.set(key, term.trim());
  }
  return [...terms.values()];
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
 * For search: når søket er en strekkode, id-ene til ingrediensene den gir pris til. Tom mengde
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
  skippedQueries: readonly string[];
}): string | null {
  const cut = result.shown < result.productsFound;
  const skipped =
    result.skippedQueries.length > 0
      ? `Det ble ikke søkt på ${result.skippedQueries.map((term) => `«${term}»`).join(", ")}; søk på dem med query.`
      : null;
  if (!cut && !result.moreInKassalapp) return skipped;
  return [
    skipped,
    cut
      ? `Viser ${result.shown} av ${result.productsFound} varer; de minst relevante er utelatt.`
      : null,
    result.moreInKassalapp ? "Kassalapp har flere treff enn de som ble hentet." : null,
    "Mangler hverdagsvaren, søk smalere (f.eks. med pakningsstørrelse) eller avgrens med category.",
  ]
    .filter((part) => part !== null)
    .join(" ");
}

/** Ordene som er registrert for ingrediensen (`priceSearchTerms`), eller null når den ikke finnes. */
async function registeredSearchTerms(
  ports: AgentApiPorts,
  port: PricePort,
  key: string,
): Promise<string[] | null> {
  const target = await port.findIngredient(key);
  if (!target) return null;
  const [ingredients, aliases, price] = await Promise.all([
    ports.content.listIngredients(),
    ports.content.listAliases(),
    ingredientPriceForAgent(ports, target),
  ]);
  const row = findIngredient(ports, ingredients, target.id, target.slug);
  return priceSearchTerms({
    name: target.name,
    priceTerm: price?.searchTerm ?? null,
    synonyms: aliases.filter((alias) => alias.ingredientId === row?.id).map((alias) => alias.alias),
    searchTerms: row ? await searchTermsFor(ports, row.id) : [],
  });
}

export const PRICE_ACTIONS: ActionDefinition[] = [
  {
    name: "price_candidates",
    description:
      "Søk i Kassalapp etter varer for en ingrediens (id eller slug). Begynn uten query: da søkes det på navnet, søkeordet gjeldende pris ble funnet med, og ingrediensens registrerte synonymer og søkeord. Med query søker du på dine egne ord (stavemåter, produktnavn, pakningsstørrelser). Du får én kandidat per strekkode, og én per butikk for varer uten strekkode, med pakning, butikker, pakkepris og kodens utregnede kr/kg. matchedTerms viser hvilke ord som fant varen. Varer med flagg (barnemat, økologisk, uvanlig kilopris …) står sist; «uvanlig kilopris» tyder på feil pakningsstørrelse i kilden, så ikke velg varen uten å ha sjekket den. priceDate er når Kassalapp sist så prisen; notCountedReason sier hvorfor en butikk ikke teller med. Har varen fersk pris i dagligvare, teller bare dagligvarebutikkene (storeType); flagget «ingen fersk pris i dagligvare» betyr at prisen er fra en grossist, restsalg eller spesialbutikk, så let først etter en tilsvarende vare uten flagget. storesComplete: true betyr at kiloprisen er regnet av de samme radene som når prisen lagres; ellers bare av søketreffene, og den kan bli en annen (for eksempel for varer i lake). «gammel pris» betyr at ingen butikk har fersk pris: let først etter en tilsvarende vare med fersk pris. Hovedvaren kan ikke ha en pris over tre år. Svaret sier hvor mange varer som ble funnet, og note sier fra når lista er kuttet. Med category (f.eks. «grønnsaker») avgrenser du til Kassalapps varekategorier; varer uten kategori faller da ut. Bruk lookupCode med merket hel eller renset som lookupKey i fill_gap (pris) eller update_price (formatet står i gap_options; samme løsvektvare i flere butikker slås sammen med «+»), og ordet som fant varen som searchTerm.",
    // Bruker nettappens Kassalapp-nøkkel, så bare roller som faktisk arbeider med innhold får søke.
    roles: ["kunnskap", "kontroll", "koordinator"] satisfies AgentRole[],
    input: z
      .object({
        ingredient: Ingredient,
        query: PriceSearchTerm.optional(),
        category: z.string().trim().min(3).max(60).optional(),
      })
      .strict(),
    handler: async (ports: AgentApiPorts, _caller: Caller, input: unknown) => {
      const port = pricePortOrFail(ports);
      if (!isPort(port)) return port;
      const { ingredient, query, category } = input as {
        ingredient: string;
        query?: string;
        category?: string;
      };
      const terms =
        query !== undefined ? [query] : await registeredSearchTerms(ports, port, ingredient);
      if (!terms) return fail("not_found", "Fant ikke ingrediensen.");
      const result = await port.searchCandidates({
        ingredient,
        queries: terms.slice(0, PRICE_SEARCH_MAX_TERMS),
        ...(category !== undefined ? { category } : {}),
      });
      if (!result.ok) return fail(result.code, result.message);
      const { candidates, productsFound, searches } = result;
      const moreInKassalapp = searches.some((search) => search.moreInKassalapp);
      const skippedQueries = [...result.skippedQueries, ...terms.slice(PRICE_SEARCH_MAX_TERMS)];
      return ok({
        ingredient: result.ingredient,
        searches,
        category: category ?? null,
        productsFound,
        moreInKassalapp,
        note: priceSearchNote({
          shown: candidates.length,
          productsFound,
          moreInKassalapp,
          skippedQueries,
        }),
        candidates,
      });
    },
  },
  {
    name: "list_prices_to_renew",
    description:
      "Priser som bør fornyes med update_price, eldste først: priser eldre enn olderThanDays (standard 90) hos kilden, priser uten lagret prisdato, og priser fra den eldre metoden (laveste pris). reasons sier hvorfor. Finnes det ingen vare med ferskere pris, justerer koden den gamle prisen med SSBs prisindeks og viser den som «anslått» (ageNote). Priser over tre år (expired) brukes ikke; da mangler ingrediensen pris til du finner en nyere.",
    roles: ["les", "kunnskap", "kontroll", "koordinator"] satisfies AgentRole[],
    input: z
      .object({
        olderThanDays: z.number().int().min(1).max(3650).default(PRICE_RENEWAL_DEFAULT_DAYS),
        limit: z.number().int().min(1).max(200).default(100),
      })
      .strict(),
    handler: async (ports: AgentApiPorts, _caller: Caller, input: unknown) => {
      const port = pricePortOrFail(ports);
      if (!isPort(port)) return port;
      const { olderThanDays, limit } = input as { olderThanDays: number; limit: number };
      let prices: IngredientWithPrice[];
      try {
        prices = await port.listCurrentPrices();
      } catch {
        return fail("unavailable", "Klarte ikke å lese prisene. Prøv igjen.");
      }
      const toRenew = pricesToRenew(prices, { olderThanDays, now: new Date() });
      return ok({
        olderThanDays,
        pricesTotal: prices.length,
        toRenewTotal: toRenew.length,
        reasonTexts: PRICE_RENEWAL_REASONS,
        prices: toRenew.slice(0, limit),
      });
    },
  },
  {
    name: "update_price",
    description:
      "Legg inn en ny prisversjon for en ingrediens som allerede har pris (f.eks. når prisen er utdatert eller feil vare var valgt). Samme lookupKey-format og searchTerm som fill_gap for pris. Den gamle versjonen beholdes i historikken, og en uavhengig kontrollør får en kontrolloppgave. Hull uten pris fyller du med fill_gap.",
    roles: ["kunnskap", "koordinator"],
    input: z
      .object({
        ingredient: Ingredient,
        lookupKey: z.string().trim().min(1).max(PRICE_LOOKUP_KEY_MAX_LENGTH),
        rationale: z.string().trim().min(10).max(2000),
        searchTerm: PriceSearchTerm.optional(),
      })
      .strict(),
    handler: async (ports: AgentApiPorts, caller: Caller, input: unknown) => {
      const port = pricePortOrFail(ports);
      if (!isPort(port)) return port;
      const { ingredient, lookupKey, rationale, searchTerm } = input as {
        ingredient: string;
        lookupKey: string;
        rationale: string;
        searchTerm?: string;
      };
      const foundWith = searchTerm !== undefined ? { searchTerm } : {};
      if (!parseMarkedPriceLookupKey(lookupKey)) {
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
        ...foundWith,
      });
      if (!stored.ok) return fail(stored.code, stored.message);
      // Samme uavhengige kontroll som fill_gap: review_fill kan trekke tilbake nettopp denne versjonen.
      const review = await ports.queue.enqueue({
        kind: "quality_check",
        subjectType: "ingredient",
        subjectId: target.id,
        subjectDetail: "price",
        payload: {
          filledBy: caller.label,
          dimension: "price",
          lookupKey,
          rationale,
          ...foundWith,
          // Viser kontrolløren hvilke butikker og varer kodene står for, som i fill_gap.
          summary: stored.summary,
          update: true,
        },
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
