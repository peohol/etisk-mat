import { lineFoodName } from "./cookedForm";
import { splitEstimatedNote } from "./cookingFat";
import { lineNoteText } from "./edibleWeight";
import { lookupUnit, normalizeQuantityText, readLeadingNumber } from "./quantityNotation";
import type { RecipeIngredient } from "./recipe";

/**
 * Ingredienslinjen slik leseren ser den: «kvernet kalvekjøtt», «hvitløk (valgfritt)», «rikelig med smør til steking».
 *
 * To skiller styrer hva som vises:
 *  - Egenskaper ved VAREN man kjøper eller har (kvernet, tørket, frossen) er en del av navnet. Det man gjør selv
 *    (finhakke løken), står i fremgangsmåten. Er mengden målt i volum, hører formen likevel med: «2 dl hakket løk»
 *    sier noe annet enn «2 dl løk».
 *  - En mengde som bare er et BEREGNINGSANSLAG, er ikke noe kokken skal måle opp.
 *
 * Rene funksjoner, felles for oppskriftssiden, matlagingsmodusen, handlelisten, brukernes KI-agenter og
 * instruksen til agenten som skriver stegene.
 */

interface Property {
  neuter?: string;
  plural: string;
  /** Andre skrivemåter i dataene. */
  aliases?: readonly string[];
}

/** Egenskaper ved varen slik den kjøpes, i entall felleskjønn. */
const PURCHASE_PROPERTIES: Readonly<Record<string, Property>> = {
  kvernet: { plural: "kvernede" },
  malt: { plural: "malte" },
  nykvernet: { plural: "nykvernede" },
  nypresset: { plural: "nypressede", aliases: ["ferskpresset"] },
  tørket: { plural: "tørkede" },
  tørr: { neuter: "tørt", plural: "tørre" },
  hermetisk: { plural: "hermetiske", aliases: ["hermetisert", "hermetiserte"] },
  frossen: { neuter: "frossent", plural: "frosne" },
  fersk: { neuter: "ferskt", plural: "ferske", aliases: ["frisk", "friskt", "friske"] },
  røkt: { plural: "røkte" },
  moden: { neuter: "modent", plural: "modne" },
  hel: { neuter: "helt", plural: "hele" },
  halv: { neuter: "halvt", plural: "halve" },
  naturell: { neuter: "naturelt", plural: "naturelle" },
  romtemperert: { plural: "romtempererte" },
  iskald: { neuter: "iskaldt", plural: "iskalde" },
  usaltet: { plural: "usaltede" },
  saltet: { plural: "saltede" },
  marinert: { plural: "marinerte" },
  grov: { neuter: "grovt", plural: "grove" },
};

/** Tilstander man sørger for selv når varen er kjøpt. Kokken trenger dem, men ikke handlelisten. */
const OWN_CONDITION: ReadonlySet<string> = new Set(["romtemperert", "iskald", "nykvernet"]);

/** Det man vanligvis gjør selv. Vises bare når mengden er målt etterpå, i volum. */
const OWN_PREPARATION: Readonly<Record<string, Property>> = {
  hakket: { plural: "hakkede" },
  finhakket: { plural: "finhakkede" },
  grovhakket: { plural: "grovhakkede" },
  revet: { plural: "revne" },
  finrevet: { plural: "finrevne" },
  grovrevet: { plural: "grovrevne" },
  nyrevet: { plural: "nyrevne" },
  knust: { plural: "knuste" },
  moset: { plural: "mosede" },
  strimlet: { plural: "strimlede" },
  pisket: { plural: "piskede" },
  vispet: { plural: "vispede" },
  skrelt: { plural: "skrelte" },
};

/** Ord som ender på -er i entall. */
const SINGULAR_ER = /(?:sukker|pepper|koriander|krydder|pulver|lever|vann|purre)$/u;
const PLURAL = /(?:er|(?<!laur)bær)$/u;
const NEUTER =
  /(?:kjøtt|vann|smør|brød|mel|egg|salt|krydder|pulver|sukker|gryn|korn|blad|skinn|skum|øl|frø)$/u;

const formsOf = (lemma: string, { neuter, plural, aliases = [] }: Property): string[] => [
  lemma,
  ...(neuter ? [neuter] : []),
  plural,
  ...aliases,
];

function propertyOf(
  table: Readonly<Record<string, Property>>,
  word: string,
): [string, Property] | undefined {
  return Object.entries(table).find(([lemma, property]) => formsOf(lemma, property).includes(word));
}

/** Egenskapen bøyd etter navnet den står foran: «kvernet kjøtt», «frossent brød», «tørkede kikerter». */
function inflect(lemma: string, { neuter, plural }: Property, name: string): string {
  const noun = (name.split(/[,(]/u)[0] ?? name).trim().toLowerCase();
  if (PLURAL.test(noun) && !SINGULAR_ER.test(noun)) return plural;
  return NEUTER.test(noun) ? (neuter ?? lemma) : lemma;
}

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

const VOLUME_UNITS: ReadonlySet<string | undefined> = new Set(["ml", "ts", "ss"]);

/** «Laksefilet», «kyllingfilet». */
const filetName = (name: string): string => `${name}${/(?:ks|sk)$/u.test(name) ? "e" : ""}filet`;

type PresentedLine = Pick<
  RecipeIngredient,
  "form" | "condition" | "displayUnit" | "displayQuantity" | "optional" | "edibleWeight"
> & { note?: string | undefined };

/** Navnet med egenskapene ved varen, slik den står på handlelisten: «kvernet kalvekjøtt». */
export function purchaseName(
  { form, condition, note }: Pick<RecipeIngredient, "form" | "condition" | "note">,
  name: string,
): string {
  const bought = (property: string | undefined) =>
    property !== undefined &&
    OWN_CONDITION.has(propertyOf(PURCHASE_PROPERTIES, property)?.[0] ?? "")
      ? undefined
      : property;
  return withProperties({ form: bought(form), condition: bought(condition), note }, name, false);
}

function withProperties(
  { form, condition, note }: Pick<RecipeIngredient, "form" | "condition" | "note">,
  fullName: string,
  measuredByVolume: boolean,
): string {
  let name = lowerFirst(fullName);
  // Det som står etter «eller», gjelder alternativet: «fersk koriander, eller fersk persille».
  const [ownNote = ""] = (note ?? "").toLowerCase().split(/(?<!\p{L})eller(?!\p{L})/u);
  const said = ` ${`${name} ${ownNote}`
    .toLowerCase()
    .match(/\p{L}+/gu)
    ?.join(" ")} `;
  const isSaid = (text: string) => said.includes(` ${text} `);
  const adjectives: string[] = [];
  const suffixes: string[] = [];
  const add = (lemma: string, property: Property) => {
    if (!formsOf(lemma, property).some(isSaid)) adjectives.push(inflect(lemma, property, name));
  };
  const bought = condition === undefined ? undefined : propertyOf(PURCHASE_PROPERTIES, condition);
  if (bought) add(...bought);
  // Om maten er målt kokt, avgjøres av `lineFoodName`. «Kokt» her kan bety at den skal kokes.
  else if (condition !== undefined && !/kokt/u.test(condition) && !isSaid(condition))
    suffixes.push(`, ${condition}`);

  if (form !== undefined && !isSaid(form)) {
    const property = propertyOf(PURCHASE_PROPERTIES, form);
    const own = propertyOf(OWN_PREPARATION, form);
    // Hermetiske og frosne varer kjøpes ferdig delt opp: «hermetiske tomater i terninger».
    const isReadyMade = /hermeti|fros/u.test(`${name} ${condition ?? ""}`);
    if (property) add(...property);
    else if (form === "filet") {
      if (/^\p{L}+$/u.test(name) && !name.endsWith("filet")) name = filetName(name);
    } else if (own) {
      if (measuredByVolume || isReadyMade) add(...own);
    } else if (form === "i deler" || (/^i /u.test(form) && (measuredByVolume || isReadyMade)))
      suffixes.push(` ${form}`);
    // En egenskap vi ikke kjenner, skal heller stå enn å bli borte.
    else if (/^\p{L}+$/u.test(form)) suffixes.push(`, ${form}`);
  }
  return `${[...adjectives, name].join(" ")}${suffixes.join("")}`;
}

/** Størrelsen, som leses naturlig foran navnet på det man teller: «1 stort egg». */
const SIZE = /^((?:middels )?store?|stort|middels|liten|lita|lite|små)(?=$|[,;])/u;
/** Omtrentlige mengder som leses naturlig foran navnet: «en klype salt», «rikelig med smør». */
const LOOSE_AMOUNT = /^(rikelig|en klype|en håndfull|noen (?:blader|kvister|dråper))(?=$|[,;])/u;
/** Bruken, som leses naturlig etter navnet: «salt etter smak», «olje til steking». */
const USE = /^(etter (?:smak|behov)|til \p{L}+(?: \p{L}+){0,3}?)(?=$|[,;(])/u;
const JOINER = /^[\s,;]+/u;

/** Sier notatet bare det samme som mengden eller merket ved siden av («¼ ts», «valgfritt»)? */
function repeatsLine(segment: string, line: PresentedLine): boolean {
  if (line.optional && /^valgfri(?:tt)?$/iu.test(segment)) return true;
  const number = readLeadingNumber(normalizeQuantityText(segment));
  return (
    number !== undefined &&
    number !== null &&
    line.displayQuantity !== undefined &&
    Math.abs(number.value - line.displayQuantity) < 0.01 &&
    number.rest.trim() === line.displayUnit
  );
}

export interface PresentedIngredient {
  /** Det som skal stå på linjen, med liten forbokstav: «kvernet kalvekjøtt», «rikelig med smør til steking». */
  name: string;
  /** Navnet når en linje i volum vises i antall: «squash, hakket» i stedet for «hakket squash». */
  countedName?: string;
  /** Tilleggsopplysninger etter navnet: «eller margarin eller matolje». */
  details?: string;
  /**
   * Satt når mengden på linjen er et beregningsanslag. Da skal den ikke stå som noe man måler opp, men leseren skal
   * kunne se hva tallene er regnet med. Teksten sier hva anslaget bygger på («ut fra pommes frites»), eller er tom.
   */
  estimateBasis?: string;
  /** Det notatet sier om regnestykket («anslått vekt, 195 g per filet»). Kokken trenger det ikke på linjen. */
  calculationNote?: string;
}

/** Deler av notatet som bare forklarer hvordan tallene er regnet ut. */
const CALCULATION_NOTE =
  /^(?:anslått vekt|porsjonen er|vekten er lånt)|(?<!\p{L})er regnet(?!\p{L})/u;

export const isCalculationNote = (segment: string): boolean => CALCULATION_NOTE.test(segment);

/** Linjen slik kokken trenger den. `name` er ingrediensens eget navn. */
export function presentIngredientLine(line: RecipeIngredient, name: string): PresentedIngredient {
  const estimate = splitEstimatedNote(line);
  const hasAmount = line.displayQuantity !== undefined && estimate === undefined;
  const [basis = "", loan] = (estimate?.basis ?? "").split(/,? ?(?=vekten er lånt)/u);
  const segments = ((estimate ? estimate.note : lineNoteText(line)) ?? "")
    .split("; ")
    // «Uten skinn og bein. Kilden bruker villaks, men næring … er regnet for oppdrettslaks»
    .flatMap((part) => (isCalculationNote(part) ? part.split(/\. (?=\p{Lu})/u) : [part]));
  const calculationNote = [loan, ...segments.filter(isCalculationNote)].filter(Boolean).join("; ");
  let details = segments
    .filter((segment) => !isCalculationNote(segment) && !repeatsLine(segment, line))
    .join("; ");

  const properties = { form: line.form, condition: line.condition, note: details || undefined };
  const foodName = lineFoodName(line, name);
  const byVolume = hasAmount && VOLUME_UNITS.has(line.displayUnit);
  let text = withProperties(properties, foodName, byVolume);
  const unprepared = withProperties(properties, foodName, false);
  const countedName = text === unprepared ? undefined : `${unprepared}, ${line.form}`;
  const take = (pattern: RegExp): string | undefined => {
    const match = pattern.exec(details)?.[1];
    if (match !== undefined) details = details.slice(match.length).replace(JOINER, "");
    return match;
  };
  if (line.displayUnit === "stk" && line.countedUnit === undefined) {
    const size = take(SIZE);
    if (size !== undefined) text = `${size} ${text}`;
  }
  if (!hasAmount) {
    const amount = take(LOOSE_AMOUNT);
    const use = take(USE);
    if (amount !== undefined) text = `${amount}${amount === "rikelig" ? " med" : ""} ${text}`;
    if (use !== undefined) text = `${text} ${use}`;
  }
  return {
    name: text,
    ...(countedName ? { countedName } : {}),
    ...(details ? { details } : {}),
    ...(estimate ? { estimateBasis: basis.replace(/^,\s*/u, "") } : {}),
    ...(calculationNote ? { calculationNote } : {}),
  };
}

/** Målene kilden kan oppgi ved siden av vekten. Kildene våre bruker amerikansk kopp. */
const SOURCE_MEASURES = [
  { words: "tsp|teaspoons?|ts|teskje(?:er)?", unit: "ts", factor: 1, ml: 5 },
  { words: "tbsp|tablespoons?|ss|spiseskje(?:er)?", unit: "ss", factor: 1, ml: 15 },
  { words: "cups?|kopp(?:er)?", unit: "ml", factor: 236.6, ml: 1 },
  { words: "dl", unit: "ml", factor: 100, ml: 1 },
  { words: "ml", unit: "ml", factor: 1, ml: 1 },
] as const;

export interface PracticalMeasure {
  quantity: number;
  unit: (typeof SOURCE_MEASURES)[number]["unit"];
}

const NUMBER = String.raw`[\d½⅓⅔¼¾⅛](?:[\d½⅓⅔¼¾⅛.,/ ]*[\d½⅓⅔¼¾⅛])?`;
const ANY_MEASURE = new RegExp(
  String.raw`(?<!\p{L})(?:${SOURCE_MEASURES.map(({ words }) => words).join("|")})(?!\p{L})`,
  "giu",
);

/**
 * Volumet eller skjemålet i kildelinjen: «⅓ cup (81 g)» er 79 ml. Bare når linjen har ett eneste mål og det er ett
 * tall: «1 cup + 2 tbsp», «1 cup, plus 1 tbsp for brushing» og «1–2 tsp» sier ikke én mengde for hele linjen.
 */
function sourceMeasure(source: string): (PracticalMeasure & { ml: number }) | undefined {
  if (source.match(ANY_MEASURE)?.length !== 1) return undefined;
  for (const { words, unit, factor, ml } of SOURCE_MEASURES) {
    const match = new RegExp(
      String.raw`(?<![\p{L}\d])(?<!\d\s*(?:[-–—]|to|til|or|eller)\s*)(${NUMBER})\s*(?:${words})(?!\p{L})`,
      "iu",
    ).exec(source);
    const number = match && readLeadingNumber(normalizeQuantityText(match[1]!));
    if (number && number.rest.trim() === "") {
      const quantity = number.value * factor;
      return { quantity, unit, ml: quantity * ml };
    }
  }
  return undefined;
}

const METRIC_AMOUNT = new RegExp(
  String.raw`(?<![\p{L}\d.,])(${NUMBER})\s*(ml|cl|dl|l|liter|litre|g|gram|grams|kg)(?!\p{L})`,
  "giu",
);

/**
 * Er mengden på linjen den kilden selv oppgir i metriske mål («575 ml water»), og ikke regnet om fra kopper eller pund?
 * Da skal den ikke avrundes som en omregnet mengde.
 */
export function isMetricInSource({
  displayQuantity,
  displayUnit,
  sourceLines = [],
}: Pick<RecipeIngredient, "displayQuantity" | "displayUnit" | "sourceLines">): boolean {
  return (
    displayQuantity !== undefined &&
    sourceLines.some((source) =>
      [...source.matchAll(METRIC_AMOUNT)].some(([, text = "", word = ""]) => {
        const number = readLeadingNumber(normalizeQuantityText(text));
        const unit = lookupUnit(word);
        return (
          number?.rest.trim() === "" &&
          unit !== undefined &&
          unit.unit === displayUnit &&
          Math.abs(number.value * unit.factor - displayQuantity) < 1e-6
        );
      }),
    )
  );
}

/** Så lite veier ingen på en kjøkkenvekt. */
const SPOON_RATHER_THAN_SCALE_GRAMS = 15;

/** Det man heller måler i et målebeger enn på en vekt. */
const LIQUID = /(?:melk|fløte|vann|juice|saft|kraft|buljong|vin|eddik)$/iu;

/** Er varen flytende (melk, vann, kraft)? Bestemt av navnet, som også brukes når tettheten mangler. */
export const isLiquidName = (name: string): boolean => LIQUID.test(name);

/** Gram per ml som er mulig for det vi måler slik, når tettheten er ukjent: tørkede urter til sirup og salt. */
export const POSSIBLE_DENSITY = { liquid: [0.85, 1.35], other: [0.1, 1.6] } as const;
/** Så mye kan vekten avvike fra målet når tettheten er kjent. Skjemål er runde tall. */
const DENSITY_TOLERANCE = 1.4;

/** Gjelder målet hele vekten på linjen? «1 tsp stock powder» i 300 g kraft gjør det ikke. */
function matchesWeight(
  ml: number,
  grams: number,
  isLiquid: boolean,
  densityGramPerMl: number | undefined,
): boolean {
  const [lowest, highest] =
    densityGramPerMl === undefined
      ? POSSIBLE_DENSITY[isLiquid ? "liquid" : "other"]
      : [densityGramPerMl / DENSITY_TOLERANCE, densityGramPerMl * DENSITY_TOLERANCE];
  return grams / ml >= lowest && grams / ml <= highest;
}

/**
 * Et mål som er lettere å bruke enn vekten på linjen, når kilden selv oppgir det for hele mengden: «½ tsp (2.3 g)»
 * natron, eller «⅓ cup (81 g)» kjernemelk. Vekten på linjen, som alt regnes med, er uendret.
 */
export function practicalMeasure(
  {
    displayUnit,
    displayQuantity,
    sourceLines = [],
  }: Pick<RecipeIngredient, "displayUnit" | "displayQuantity" | "sourceLines">,
  {
    canonicalName,
    densityGramPerMl,
  }: { canonicalName: string; densityGramPerMl?: number | undefined },
): PracticalMeasure | undefined {
  if (displayUnit !== "g" || displayQuantity === undefined || sourceLines.length !== 1)
    return undefined;
  const measure = sourceMeasure(sourceLines[0]!);
  const isLiquid = isLiquidName(canonicalName);
  if (measure === undefined) return undefined;
  const { quantity, unit, ml } = measure;
  const isEasier = isLiquid || (unit !== "ml" && displayQuantity < SPOON_RATHER_THAN_SCALE_GRAMS);
  return isEasier && matchesWeight(ml, displayQuantity, isLiquid, densityGramPerMl)
    ? { quantity, unit }
    : undefined;
}
