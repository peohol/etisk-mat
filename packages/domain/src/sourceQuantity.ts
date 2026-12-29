import type { RecipeIngredient } from "./recipe";
import {
  ARTICLE,
  COUNT_POSITION,
  DIMENSION_UNIT,
  normalizeQuantityText,
  NUMBER,
  UNIT,
  VAGUE_UNIT,
} from "./quantityNotation";

/**
 * Tapte kildemengder (#609, ADR 0101-tillegg): oppdager når en mengde kilden oppgir, forsvinner i
 * standardiseringen – også i mål kryssjekken bevisst hopper over («½ cup», «4 oz», «1 bunch»).
 *
 * Regelen har to deler, begge rene funksjoner uten LLM og uten oppslag:
 *  - {@link statesQuantity}: oppgir kildelinjen en mengde? Leser bare OM det står en mengde, ikke hvor
 *    stor den er, så den tåler intervaller, tvetydige mål og ulike skrivemåter.
 *  - Koblingen `RecipeIngredient.sourceLines`: hvilke kildelinjer oppskriftslinjen bygger på, ordrett.
 *    Standardiseringen oppgir den, og koden kontrollerer den mot uthentingen. Dermed trengs ingen
 *    gjetting på tvers av språk og rekkefølge, og koblingen følger linjen når andre linjer fjernes.
 */

const flags = "giu";

/** Tall som ikke er mengder: prosent, grader, tid, forholdstall og henvisninger («type 00», «note 2»). */
const NOT_A_QUANTITY: readonly RegExp[] = [
  new RegExp(
    `${NUMBER}[\\s-]*(?:%|°|º|percent\\b|prosent|celsius|fahrenheit|(?:min|mins|minutes?|minutter|minutt|hours?|hrs?|timers?|time|days?|dager?|døgn)(?![\\p{L}]))`,
    flags,
  ),
  // «00 flour» (mel type 00), og null er aldri en mengde.
  /(?<![\d.,])0+(?![\d.,])/gu,
  // Forholdstall («¾ the weight of the tomato», «½ oz per pound») er ikke en mengde i seg selv.
  new RegExp(
    `${NUMBER}\\s*(?:(?:of|av|times)\\s+)?(?:the\\s+)?(?:weight|amount|volume|vekten?|mengden?)(?![\\p{L}])`,
    flags,
  ),
  new RegExp(`${NUMBER}\\s*(?:\\p{L}+\\s+){1,2}(?:per|pr\\.?)\\s`, flags),
  // «se tips 1», «see recipe 3», og navn der tallet er en del av varen («7-spice mix»).
  /(?<!\p{L})(?:see|se|jf\.?)\s+\p{L}+\s*\d+/giu,
  /(?<![\d.,/])(?:[3-9]|1\d)[\s-]*(?:spice|grain|korn|krydder)(?=\s*(?:$|[,;(])|\s+(?:mix|powder|blend|seasoning|bread|brød|flour|mel)(?!\p{L}))/giu,
  /\b(?:type|tipo|note|notes|step|trinn|steg|no\.|nr\.?|number|#)\s*\d+/giu,
];
const VAGUE_AMOUNT = new RegExp(
  `(?:${NUMBER}|(?<!\\p{L})${ARTICLE}(?!\\p{L}))[\\s-]*(?:\\p{L}+\\s+)?${VAGUE_UNIT}`,
  flags,
);
/** Lengdemål er en størrelse («sliced ½ inch thick»), ikke en mengde – unntatt først på linjen. */
const DIMENSION = new RegExp(`(?<!^\\s*)${NUMBER}[\\s-]*${DIMENSION_UNIT}`, flags);

const COUNT = new RegExp(`${COUNT_POSITION}${NUMBER}`, "iu");
/** «Egg 3», «Løk, rød 2 stk»: tallet står sist. */
const TRAILING_COUNT = new RegExp(`\\s${NUMBER}\\s*(?:stk|ea|pcs|pieces?)?\\.?\\s*\\)?\\s*$`, "iu");
const MEASURED = new RegExp(`${NUMBER}\\s*\\(?\\s*${UNIT}`, "iu");

/**
 * Oppgir kildelinjen en mengde? Gjelder mål («½ cup», «1 1/2 oz», «200 g»), antall («2 eggs», «saft av
 * ½ lime», «1 bunch») og intervaller. «Salt etter smak», «a few leaves», «1 pinch», «sliced ½ inch
 * thick», «2 % milk» og «type 00» oppgir ingen mengde. Et forholdstall («¾ the weight of the tomato»)
 * regnes ut etter egen regel (`relativeQuantityReference`) og teller heller ikke. Ren funksjon.
 */
export function statesQuantity(sourceLine: string): boolean {
  return textStatesQuantity(withoutNonQuantities(normalizeQuantityText(sourceLine.trim())));
}

/** Fjerner tall som ikke er mengder (alder, tid, prosent, størrelser …) fra en normalisert tekst. */
export function withoutNonQuantities(normalizedText: string): string {
  let text = normalizedText;
  for (const pattern of [...NOT_A_QUANTITY, VAGUE_AMOUNT, DIMENSION]) {
    text = text.replace(pattern, " ");
  }
  return text.trimStart();
}

/** Som {@link statesQuantity}, for en tekst som alt er renset med {@link withoutNonQuantities}. */
export function textStatesQuantity(text: string): boolean {
  return MEASURED.test(text) || COUNT.test(text) || TRAILING_COUNT.test(text);
}

const lineKey = (line: string): string => line.trim().replace(/\s+/g, " ");

/** Det regelen trenger fra en oppskriftslinje, både i domeneobjektet og i agent-API-ets visning. */
interface LinkedLine {
  sourceLines?: readonly string[] | undefined;
  unspecifiedQuantity?: boolean | undefined;
}

/**
 * Oppskriftslinjer uten mengde der kilden oppgir en: posisjon → kildelinjen. Deler flere linjer samme
 * kildelinje («1 slice of bread, toasted and buttered» → brød og smør), er mengden ikke tapt så lenge
 * én av dem har en mengde. Linjer uten kobling gir ingen treff. Ren funksjon.
 */
export function lostSourceQuantities(ingredients: readonly LinkedLine[]): Map<number, string> {
  const kept = new Set(
    ingredients
      .filter((line) => !line.unspecifiedQuantity)
      .flatMap((line) => (line.sourceLines ?? []).map(lineKey)),
  );
  const lost = new Map<number, string>();
  ingredients.forEach((line, position) => {
    if (!line.unspecifiedQuantity) return;
    const source = line.sourceLines?.find(
      (candidate) => statesQuantity(candidate) && !kept.has(lineKey(candidate)),
    );
    if (source !== undefined) lost.set(position, source);
  });
  return lost;
}

export interface SourceLineAccounting {
  /** Kildelinjer med mengde som ingen oppskriftslinje viser til. */
  missing: string[];
  /** Kildelinjer med mengde der oppskriftslinjen står uten mengde. */
  lost: string[];
  /** Oppgitte koblinger som ikke finnes i kildens ingrediensliste. */
  unknown: string[];
}

/**
 * Gjør regnskap for kildens ingredienslinjer mot standardiseringsutkastet: hver kildelinje med en
 * mengde skal gjenfinnes i en oppskriftslinje som har mengde. Like kildelinjer («1 tomat» to ganger)
 * krever like mange koblinger. Ren funksjon; tomme lister betyr at ingenting er tapt.
 */
export function accountForSourceLines(
  sourceIngredientLines: readonly string[],
  ingredients: readonly LinkedLine[],
): SourceLineAccounting {
  const known = new Set(sourceIngredientLines.map(lineKey));
  const references = new Map<string, number>();
  for (const line of ingredients.flatMap((ingredient) => ingredient.sourceLines ?? [])) {
    references.set(lineKey(line), (references.get(lineKey(line)) ?? 0) + 1);
  }
  const missing: string[] = [];
  for (const line of sourceIngredientLines) {
    const left = references.get(lineKey(line)) ?? 0;
    if (left > 0) references.set(lineKey(line), left - 1);
    else if (statesQuantity(line)) missing.push(line);
  }
  return {
    missing,
    lost: [...new Set(lostSourceQuantities(ingredients).values())],
    unknown: [...references.keys()].filter((line) => !known.has(line)),
  };
}

/** Setningen som forklarer en tapt mengde, lik i vurderingen, forhåndsvisningen og agent-API-et. */
export function lostSourceQuantityExplanation(sourceLine: string): string {
  return `Kilden oppgir en mengde («${sourceLine}»), men linjen står uten mengde. Mengden er trolig falt bort i standardiseringen og skal hentes fra kilden.`;
}

const OPTIONAL_IN_SOURCE =
  /(?<!\p{L})(?:optional|if desired|valgfri(?:tt)?|om ønskelig)(?!\p{L})/iu;

/** Kaller kilden selv ingrediensen valgfri? Leses av kildelinjen, så det ikke avhenger av modellen. */
export function isOptionalInSource({
  sourceLines = [],
}: Pick<RecipeIngredient, "sourceLines">): boolean {
  return sourceLines.length > 0 && sourceLines.every((text) => OPTIONAL_IN_SOURCE.test(text));
}

/**
 * Merker en linje som valgfri når kilden sier det («¼ chile pepper (optional)», #769). Bare visning: en linje med
 * mengde teller likt i skårene (ADR 0173), og en uten mengde («garlic (optional)») regnes ikke med. Ren funksjon.
 */
export function withSourceOptional(line: RecipeIngredient): RecipeIngredient {
  return !line.optional && isOptionalInSource(line) ? { ...line, optional: true } : line;
}
