import {
  availabilityOfLine,
  classFromChains,
  withAvailabilityEntry,
  type AvailabilityRegister,
  type ChainSighting,
} from "@etisk-mat/domain";
import {
  currentPriceDate,
  KassalappRateLimitError,
  searchProductPage,
  storeTypeOf,
  type KassalappProduct,
} from "@etisk-mat/public-data";
import {
  createFilePipelineStores,
  listCandidates,
  listImportedRecipes,
  loadAvailability,
  loadWorkRecipe,
  saveAvailability,
} from "./fileStores";
import type { CliResult } from "./pipelineCli";

/** Former der den vanlige varen sier lite: tørre og hermetiske bønner finnes ikke i de samme butikkene. */
const FORM = /(?<!\p{L})(?:tørk|tørr|hermeti|frys|frossen|frosne|røkt)/iu;
/** Ord som kan stå foran varen uten at den blir en annen. */
const PLAIN_WORDS = new Set(["fersk", "ferske", "norsk", "norske", "økologisk", "økologiske"]);
const INFLECTION = /^(?:e|n|r|t|a|en|er|et|ne|ene)?$/u;

/** «Kalve-fond» er ett ord, så det ikke blir kalv. */
const wordsOf = (text: string): string[] =>
  text.toLowerCase().match(/[\p{L}\p{N}]+(?:-\p{L}+)*/gu) ?? [];

/**
 * Er produktet selve varen? Navnet må begynne med den, etter merket: «Prior Kyllingfilet» er kyllingfilet, mens «Pizza med
 * tomat» ikke er tomat. Regelen er streng, for et feil treff blir en feil vurdering, mens et tapt treff bare må ses på.
 */
export function isSameProduct(
  { name, brand, vendor }: Pick<KassalappProduct, "name" | "brand" | "vendor">,
  term: string,
): boolean {
  const maker = new Set(wordsOf(`${brand ?? ""} ${vendor ?? ""}`));
  const wanted = wordsOf(term);
  let words = wordsOf(name);
  while (words[0] !== undefined && words[0] !== wanted[0]) {
    if (!maker.has(words[0]) && !PLAIN_WORDS.has(words[0])) break;
    words = words.slice(1);
  }
  return wanted.every((word, index) => {
    const found = words[index];
    return found?.startsWith(word) === true && INFLECTION.test(found.slice(word.length));
  });
}

const day = ({ lastSeen }: ChainSighting): string => lastSeen.slice(0, 10);

/** Det nyeste treffet i kjeden. Sett samme dag vinner det korteste navnet: «Tomat» før «Tomater hakkede 390 g». */
function keepBest(byChain: Map<string, ChainSighting>, next: ChainSighting): void {
  const known = byChain.get(next.chain);
  if (
    !known ||
    day(known) < day(next) ||
    (day(known) === day(next) && next.product.length < known.product.length)
  )
    byChain.set(next.chain, next);
}

/** Den nyeste prisen på varen i hver dagligvarekjede. */
export function sightingsOf(products: readonly KassalappProduct[], term: string): ChainSighting[] {
  const newest = new Map<string, ChainSighting>();
  for (const product of products) {
    const lastSeen = currentPriceDate(product);
    const chain = product.store?.code;
    if (!chain || !lastSeen || storeTypeOf(product) !== "dagligvare") continue;
    if (!isSameProduct(product, term)) continue;
    keepBest(newest, { chain, lastSeen, product: product.name });
  }
  return [...newest.values()].sort((a, b) => a.chain.localeCompare(b.chain));
}

export interface AvailabilityCliOptions {
  dryRun?: boolean;
  /** Ingredienser som skal slås opp med egne søkeord: `ing-mvt-potet=potet|poteter`. */
  terms?: readonly string[];
  search?: (term: string) => Promise<KassalappProduct[]>;
  wait?: (ms: number) => Promise<void>;
  now?: () => Date;
}

const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * `pnpm pipeline availability [<ingrediens>=<søkeord>|<søkeord> …] [--dry-run]` (ADR 20270102-vftf): slår opp varene som ikke er
 * vurdert, i Kassalapp, og skriver dem butikkene selv viser at er lette å få. Resten listes, og vurderes av Kunnskap. Et
 * tomt søk blir aldri en vurdering.
 */
export async function handleAvailability(
  baseDir: string,
  {
    dryRun = false,
    terms = [],
    search = async (term) => (await searchProductPage(term, { includeWithoutCode: true })).products,
    wait = delay,
    now = () => new Date(),
  }: AvailabilityCliOptions = {},
): Promise<CliResult> {
  let register: AvailabilityRegister = (await loadAvailability(baseDir)) ?? { entries: [] };
  const nameById = new Map(
    (await createFilePipelineStores(baseDir).ingredients.listCanonical()).map((entry) => [
      entry.id,
      entry.canonicalName,
    ]),
  );
  const planned = terms.map((argument) => {
    const [ingredientId = "", words = ""] = argument.split("=");
    return { ingredientId, terms: words.split("|").filter((word) => word.trim() !== "") };
  });
  const unknown = planned.filter((plan) => !nameById.has(plan.ingredientId) || !plan.terms.length);
  if (unknown.length > 0)
    return {
      ok: false,
      message: `Skriv <ingrediens>=<søkeord>, med en ingrediens vi har: ${unknown.map(({ ingredientId }) => ingredientId).join(", ")}`,
    };

  const byHand: string[] = [];
  /** «Svarte bønner, tørket» går inn under de hermetiske når formen ikke har sin egen post. */
  const sharedForms = new Set<string>();
  if (terms.length === 0) {
    const seen = new Set<string>();
    for (const line of await linesInUse(baseDir)) {
      const name = nameById.get(line.ingredientId) ?? line.ingredientId;
      const entry = availabilityOfLine(line, register);
      if (entry && !entry.variant && !line.isFinished && FORM.test(line.condition ?? ""))
        sharedForms.add(`  - ${name} (${line.ingredientId}): brukes ${line.condition}`);
      if (entry || seen.has(line.ingredientId)) continue;
      seen.add(line.ingredientId);
      if (FORM.test(line.condition ?? ""))
        byHand.push(`  - ${name} (${line.ingredientId}): brukes ${line.condition}. Vurder formen.`);
      else planned.push({ ingredientId: line.ingredientId, terms: [name.split(",")[0]!] });
    }
  }

  const lookUp = async (term: string): Promise<KassalappProduct[]> => {
    try {
      return await search(term);
    } catch (error) {
      if (!(error instanceof KassalappRateLimitError)) throw error;
      await wait(error.retryAfterSeconds * 1000);
      return search(term);
    }
  };
  const written: string[] = [];
  for (const plan of planned) {
    const chains = new Map<string, ChainSighting>();
    for (const term of plan.terms)
      for (const sighting of sightingsOf(await lookUp(term), term)) keepBest(chains, sighting);
    const found = [...chains.values()].sort((a, b) => a.chain.localeCompare(b.chain));
    const checkedAt = now().toISOString();
    const result = classFromChains(found, checkedAt);
    const name = nameById.get(plan.ingredientId);
    const shops = found.map((sighting) => `${sighting.chain} ${day(sighting)} ${sighting.product}`);
    const line = `  - ${name} (${plan.ingredientId}): ${shops.join("; ") || "ingen treff som er selve varen"}`;
    if (result === "unknown") {
      byHand.push(line);
      continue;
    }
    written.push(`${line} → ${result}`);
    register = withAvailabilityEntry(register, {
      ingredientId: plan.ingredientId,
      class: result,
      basis: { checkedAt, sourceId: "src-kassalapp", searchTerms: plan.terms, chains: found },
      confidence: result === "common" ? 0.8 : 0.7,
    });
  }
  if (!dryRun && written.length > 0) await saveAvailability(baseDir, register);
  return {
    ok: true,
    message: [
      `${dryRun ? "Ville lagt til" : "Lagt til"}: ${written.length}. Se at hvert produkt er riktig vare.`,
      ...written,
      `Må vurderes: ${byHand.length}. Et tomt søk sier ikke at varen er utilgjengelig.`,
      ...byHand,
      ...(sharedForms.size > 0
        ? ["Bruker posten for den vanlige varen. Se at den gjelder denne formen:", ...sharedForms]
        : []),
    ].join("\n"),
  };
}

/** Linjene i oppskriftene som er i bruk eller under behandling. Valgfrie linjer trenger ingen vurdering. */
async function linesInUse(
  baseDir: string,
): Promise<{ ingredientId: string; condition?: string; isFinished: boolean }[]> {
  const candidates = (await listCandidates(baseDir)).filter(({ status }) => status !== "rejected");
  const imported = new Map(
    (await listImportedRecipes(baseDir)).map((entry) => [entry.candidateId, entry.recipe]),
  );
  const recipes = await Promise.all(
    candidates.map(async ({ id, status }) => {
      const recipe = (await loadWorkRecipe(baseDir, id)) ?? imported.get(id);
      const isFinished = status === "published";
      return (recipe?.ingredients ?? []).map((line) => ({ ...line, isFinished }));
    }),
  );
  return recipes
    .flat()
    .filter(({ optional, subRecipeId }) => !optional && subRecipeId === undefined);
}
