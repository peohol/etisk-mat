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

/**
 * Krydder der navnet ikke sier om det er helt eller malt («Pepper», «Kanel»), så linjen må si det (#933).
 * Ingrediensen må også stemme: «1 onion studded with 4 peppercorns» er løk.
 */
const WHOLE_FORMS_ON_LINE: readonly {
  ingredient: RegExp;
  /** `countedUnit` på linjen. */
  counted: RegExp;
  /** Kildens ordlyd. */
  source: RegExp;
}[] = [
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
 * Malt, knust eller revet krydder blir spist, og det samme gjør frøene uten kapselen. Ordene treffer også som
 * siste ledd («nykvernet», «grovknust»).
 */
const EATEN =
  /malt|kvernet|knust|stott|revet|ground|crushed|cracked|grated|powder|\bseeds?\b|\bfro(?:ene?)?\b/;

const folded = (text: string | null | undefined): string =>
  foldDiacritics((text ?? "").toLowerCase()).replace(/-/g, " ");

type SpiceLine = Pick<
  RecipeIngredient,
  "displayUnit" | "countedUnit" | "form" | "note" | "sourceLines"
>;

/**
 * Er linjen et helt krydder i stykk som tas ut før servering? Leses av ingrediensens navn (og slug som
 * reserve), og ellers av det linjen selv teller eller kildens ordlyd.
 */
export function isWholeSpiceRemovedBeforeServing(
  ingredient: Pick<Ingredient, "canonicalName"> & Partial<Pick<Ingredient, "slug">>,
  line: SpiceLine,
): boolean {
  const names = [ingredient.canonicalName, ingredient.slug].map(folded);
  if (names.some((name) => WHOLE_SPICE_PATTERN.test(name))) return true;

  const forms = WHOLE_FORMS_ON_LINE.find((spice) => names.some((n) => spice.ingredient.test(n)));
  if (forms === undefined || line.displayUnit !== "stk") return false;
  const source = (line.sourceLines ?? []).map(folded);
  if ([folded(line.form), folded(line.note), ...source].some((text) => EATEN.test(text))) {
    return false;
  }
  return (
    forms.counted.test(folded(line.countedUnit)) ||
    (source.length > 0 && source.every((text) => forms.source.test(text)))
  );
}
