import { foldDiacritics, norwegianStemPattern } from "./common";
import type { Ingredient } from "./ingredient";
import type { RecipeIngredient } from "./recipe";

/**
 * Hele krydder som telles i stykk og tas ut før servering (ADR 0190 pkt. 8, regel 4ea97974): laurbærblad,
 * kanelstang, stjerneanis o.l. Bare disse kan slippe gramvekt etter regelen. Ferske urter (basilikum,
 * dill …) spises og skal alltid ha vekt, selv om de står i samme kategori. Stammene er foldet (a-z) og
 * bøyningstolerante, så nye ingredienser med samme navn fanges uten kodeendring.
 */
const WHOLE_SPICE_STEMS = [
  "laurbaer",
  "laurbaerblad",
  "kanelstang",
  "kanelstenger",
  "stjerneanis",
  "nellik",
  "nellikspiker",
  "kardemommekapsel",
  "kardemommekapsler",
  "enebaer",
  "allehande",
  "vaniljestang",
  "vaniljestenger",
  "sitrongress",
  "kaffirlimeblad",
  "limeblad",
].join("|");

const WHOLE_SPICE_PATTERN = norwegianStemPattern(WHOLE_SPICE_STEMS);

/** Hvordan en linje viser at krydderet telles helt, når navnet på ingrediensen ikke sier det. */
export interface CountedSeasoningForm {
  ingredient: RegExp;
  /** `countedUnit` på linjen. */
  counted: RegExp;
  /** Kildens ordlyd. */
  source: RegExp;
}

/**
 * Krydder der navnet ikke sier om det er helt eller malt («Pepper», «Kanel»), så linjen må si det (#933).
 * Ingrediensen må også stemme: «1 onion studded with 4 peppercorns» er løk.
 */
const WHOLE_FORMS_ON_LINE: readonly CountedSeasoningForm[] = [
  { ingredient: /pepper/, counted: /pepperkorn/, source: /pepperkorn|peppercorn/ },
  {
    ingredient: /kanel/,
    counted: /^(?:kanel)?st[ae]ng/,
    source: /kanelst[ae]ng|cinnamon[ -](?:stick|quill)|sticks? (?:of )?cinnamon/,
  },
  {
    ingredient: /kardemomme/,
    counted: /kaps(?:el|ler)|belg/,
    source: /kardemommekaps|cardamom pod|pods? (?:of )?cardamom/,
  },
];

/**
 * Malt, knust, revet eller hakket krydder blir spist, og det samme gjør frøene uten kapselen og bladene uten
 * kvisten. Ordene treffer også som siste ledd («nykvernet», «grovknust»).
 */
const EATEN =
  /malt|kvernet|knust|stott|revet|hakket|ground|crushed|cracked|grated|powder|chopped|minced|\bseeds?\b|\bfro(?:ene?)?\b|\bleaves\b|\bblad(?:er|ene)?\b/;

/** «1 bunt timiankvister» teller bunter, ikke kvister. */
const CONTAINER =
  /\b(?:bunt(?:er)?|bunch(?:es)?|pakker?|packets?|packages?|klyper?|pinch(?:es)?)\b/;

const folded = (text: string | null | undefined): string =>
  foldDiacritics((text ?? "").toLowerCase()).replace(/-/g, " ");

export type SeasoningLine = Pick<
  RecipeIngredient,
  "displayUnit" | "countedUnit" | "form" | "note" | "sourceLines"
>;
type SeasoningName = Pick<Ingredient, "canonicalName"> & Partial<Pick<Ingredient, "slug">>;

/** Ingrediensens navn, med slug som reserve, klare for stammene over. */
const foldedNames = ({ canonicalName, slug }: SeasoningName): string[] =>
  [canonicalName, slug].map(folded);

/** Den av formene linjen teller hele stykker av, eller `undefined`. */
export function countedSeasoningForm<T extends CountedSeasoningForm>(
  forms: readonly T[],
  ingredient: SeasoningName,
  line: SeasoningLine,
): T | undefined {
  const names = foldedNames(ingredient);
  const form = forms.find((candidate) => names.some((name) => candidate.ingredient.test(name)));
  if (form === undefined || line.displayUnit !== "stk") return undefined;
  const counted = folded(line.countedUnit);
  const source = (line.sourceLines ?? []).map(folded);
  if ([folded(line.form), folded(line.note), ...source].some((text) => EATEN.test(text))) {
    return undefined;
  }
  if (form.counted.test(counted)) return form;
  const isCountedInSource =
    source.length > 0 &&
    source.every((text) => form.source.test(text)) &&
    ![counted, ...source].some((text) => CONTAINER.test(text));
  return isCountedInSource ? form : undefined;
}

/**
 * Er linjen et helt krydder i stykk som tas ut før servering? Leses av ingrediensens navn (og slug som
 * reserve), og ellers av det linjen selv teller eller kildens ordlyd.
 */
export function isWholeSpiceRemovedBeforeServing(
  ingredient: SeasoningName,
  line: SeasoningLine,
): boolean {
  return (
    foldedNames(ingredient).some((name) => WHOLE_SPICE_PATTERN.test(name)) ||
    countedSeasoningForm(WHOLE_FORMS_ON_LINE, ingredient, line) !== undefined
  );
}
