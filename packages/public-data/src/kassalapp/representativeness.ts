import type { KassalappProduct } from "./api";
import { productShelves } from "./shelves";

/**
 * Kjennetegn på varer som ikke er en vanlig hverdagsvare: økologisk og premium (repo-eiers valg), barnemat
 * og tydelig bearbeidede former. De holder varer utenfor «typisk spenn» i batch-innhentingen og flagger
 * kandidatene agenten velger blant. De avgjør aldri alene hvilken vare en pris hentes fra.
 *
 * Navnet sier ikke alltid hva varen er, så merkevaren, merkeordningene, alderen og butikkens varehylle teller
 * også (#641). Ordene er valgt slik at råvarer som babyspinat, snackstomater, grøtris og kremost går fri.
 */

const ORGANIC_FLAG = "økologisk";
const BABY_FOOD_FLAG = "barnemat";

/** Treffer hele ord, også med æøå, uansett store og små bokstaver. */
const wholeWord = (pattern: string): RegExp =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}])`, "iu");

/** «Økologisk», «Økol.», «Øko», men ikke «økonomipakke». */
const ORGANIC_NAME = /(?<!\p{L})øko(?!nom)|organic|demeter|biodynamisk/iu;
/**
 * Merkeordninger for økologiske varer, slik Kassalapp navngir dem. Kassalapp setter dem også på vanlige varer
 * (Babybel, Dolmio, Den Stolte Hane), så merket teller bare når teksten om varen sier det samme.
 */
const ORGANIC_LABELS = new Set(["debio", "euroleaf", "krav"]);
const ORGANIC_TEXT = /økologisk|organic/iu;
/** Merkevarer der all maten er økologisk, også når navnet ikke sier det. */
const ORGANIC_BRAND = wholeWord("änglamark|kolonihagen|helios|go eco");

const BABY_FOOD_BRAND = wholeWord(
  "hippi?s?|kiddylicious|ella['’`]?s|lillego|organix|minimi|grogro|alex\\s?&\\s?phil|little rockets",
);
/** Varehyller for barnemat, som Kassalapps kategori eller mappe i butikkens nettadresse. */
const BABY_FOOD_SHELF =
  /^(?:barneprodukter|barnemat|barnegr[øo]t|barnedessert|barnekjeks|babysnacks|baby-og-barn|barn)$/iu;
const AGE = "\\d{1,2}\\s?(?:mnd|mdr?|måneder)";
/** «fra 6 mnd» og «1-3 år» sier hvem maten er til. */
const AGE_OF_EATER = wholeWord(`fr?a\\s+${AGE}|\\d\\s?-\\s?3\\s?år`);
/** «6mnd» alene kan også være lagringstiden for ost og spekemat. */
const AGE_IN_NAME = new RegExp(`(?<!\\d)${AGE}(?!\\p{L})`, "iu");

/** Andre ord i varenavnet, med flagget de gir. */
const NAME_MARKERS: ReadonlyArray<readonly [flag: string, pattern: RegExp]> = [
  ["premium", /premium/iu],
  ["luksus", /luksus/iu],
  ["gourmet", /gourmet/iu],
  ["stappe", /stappe/iu],
  ["mos", /mos(?:a|te)?(?!\p{L})/iu],
  ["puré av", /puré av/iu],
  ["suppe", /suppe/iu],
  ["grøt", /grøt(?!ris)/iu],
  ["smoothie", /smoothie/iu],
  ["puffs", /puffs|puffer/iu],
  ["semper", /semper/iu],
  ["nestlé", /nestl[eé]/iu],
];
/** «Maissnacks», men ikke «snackstomat». Grønnsaker i små biter er fortsatt råvarer. */
const SNACK = /snacks?(?!\p{L})/iu;
const PRODUCE_SHELF = /^(?:frukt|grønt|gront|grønnsaker|gronnsaker)/iu;

const hasConfirmedOrganicLabel = ({
  labels,
  ingredients,
  description,
}: KassalappProduct): boolean =>
  ORGANIC_TEXT.test(`${ingredients ?? ""} ${description ?? ""}`) &&
  (labels ?? []).some(({ name }) => ORGANIC_LABELS.has(name));

function isBabyFood(
  offers: readonly KassalappProduct[],
  shelves: readonly string[],
  texts: readonly string[],
): boolean {
  const ageInName = offers.some(({ name }) => AGE_IN_NAME.test(name));
  return (
    shelves.some((shelf) => BABY_FOOD_SHELF.test(shelf)) ||
    texts.some((text) => BABY_FOOD_BRAND.test(text)) ||
    offers.some(({ name }) => AGE_OF_EATER.test(name)) ||
    (ageInName && shelves.length === 0)
  );
}

/**
 * Flaggene for én vare, tom liste for en vanlig hverdagsvare. `offers` er samme vare i ulike butikker: det
 * holder at én av dem sier hva varen er.
 */
export function nonRepresentativeFlags(offers: readonly KassalappProduct[]): string[] {
  const names = offers.map(({ name }) => name);
  const texts = [...names, ...offers.flatMap(({ brand }) => brand ?? [])];
  const shelves = offers.flatMap(productShelves);
  const isOrganic =
    names.some((name) => ORGANIC_NAME.test(name)) ||
    texts.some((text) => ORGANIC_BRAND.test(text)) ||
    offers.some(hasConfirmedOrganicLabel);
  const isSnack =
    names.some((name) => SNACK.test(name)) && !shelves.some((shelf) => PRODUCE_SHELF.test(shelf));
  return [
    ...(isOrganic ? [ORGANIC_FLAG] : []),
    ...(isBabyFood(offers, shelves, texts) ? [BABY_FOOD_FLAG] : []),
    ...NAME_MARKERS.filter(([, pattern]) => names.some((name) => pattern.test(name))).map(
      ([flag]) => flag,
    ),
    ...(isSnack ? ["snack"] : []),
  ];
}
