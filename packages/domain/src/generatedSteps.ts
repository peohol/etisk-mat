import { splitEstimatedNote } from "./cookingFat";
import {
  coveredEquipmentIds,
  EQUIPMENT_VOCABULARY,
  equipmentMentionedInText,
  equipmentTypeOf,
} from "./equipment";
import { equipmentCount } from "./equipmentCategory";
import { practicalMeasure } from "./ingredientLinePresentation";
import type { RecipeIngredient } from "./recipe";
import { RecipeStep, type StepIngredientRef } from "./recipeStep";
import { assembleEditedSteps, instructionSteps } from "./recipeStepEditing";
import { isRedundantSensoryCue } from "./sensoryCue";

/**
 * Det koden gjør med stegene etter at agenten (eller et ferdig utkast) har skrevet dem. Agenten skriver bare hvordan
 * maten lages. Alt som følger av oppskriften, legges til her, så det er likt for alle og ikke koster noe i teksten:
 *  - «Finn frem»-stegene, med alle ingredienslinjene og alt utstyret.
 *  - Mengder og måleredskap bare for det kokken faktisk måler opp, aldri for et beregningsanslag.
 *  - Ferdighetstegn bare når de sier noe mer enn instruksen.
 *  - Koblinger mellom stegene som peker på noe som finnes.
 *  - Kokekar, boller og ovn som står i teksten, men ikke på utstyret til steget.
 *  - Antallet når stegene bruker flere like ting samtidig («3 boller»).
 * Rene funksjoner.
 */

/** En ingredienslinje og det koden trenger å vite om ingrediensen. */
export interface StepLine {
  line: RecipeIngredient;
  ingredient: Parameters<typeof practicalMeasure>[1];
}

/** Komplett utstyrsliste: alt utstyret stegene bruker, i rekkefølge og uten gjentakelser. */
export function deriveRecipeEquipment(steps: readonly Pick<RecipeStep, "equipment">[]): string[] {
  return [
    ...new Set(steps.flatMap(({ equipment }) => equipment.map((name) => name.trim()))),
  ].filter((name) => name.length > 0);
}

/** Den samlede utstyrsoversikten i et ferdig stegsett: det «finn frem»-steget lister, med antall. */
export function gatheredEquipment(
  steps: readonly Pick<RecipeStep, "kind" | "equipment">[],
): string[] {
  const gather = steps.find(({ kind }) => kind === "gather_equipment");
  return gather ? [...gather.equipment] : deriveRecipeEquipment(steps);
}

/** Mengden kokken skal måle opp på linjen, eller `undefined` når kilden ikke oppgir noen. */
export function measuredAmount(
  line: RecipeIngredient,
): Pick<StepIngredientRef, "displayQuantity" | "displayUnit"> | undefined {
  const { displayQuantity, displayUnit } = line;
  return displayQuantity === undefined || displayUnit === undefined || splitEstimatedNote(line)
    ? undefined
    : { displayQuantity, displayUnit };
}

/** Enheten linjen måles i på kjøkkenet. */
const measuringUnit = ({ line, ingredient }: StepLine): string | undefined =>
  measuredAmount(line) && (practicalMeasure(line, ingredient)?.unit ?? line.displayUnit);

const WEIGH = /(?<!\p{L})vei(?:e|er|es)?(?!\p{L})/iu;

/**
 * Trengs utstyret i steget? Bare kjøkkenvekten vurderes: den skal med når noe faktisk veies, ikke fordi tallene er
 * regnet i gram («29 g smør» er et anslag, og smøret has rett i pannen).
 */
function isNeeded(name: string, step: RecipeStep, lines: readonly StepLine[]): boolean {
  if (equipmentTypeOf(name)?.entry.id !== "kjokkenvekt" || WEIGH.test(step.text)) return true;
  const used = step.ingredientRefs.flatMap((ref) => lines[ref.recipeIngredientPosition] ?? []);
  return (used.length > 0 ? used : lines).some((line) => measuringUnit(line) === "g");
}

function cleaned(step: RecipeStep, lines: readonly StepLine[]): RecipeStep {
  const { sensoryCue, ...rest } = step;
  return {
    ...rest,
    text: step.text.trim(),
    equipment: step.equipment.filter((name) => isNeeded(name, step, lines)),
    ingredientRefs: step.ingredientRefs.map((ref) => {
      const line = lines[ref.recipeIngredientPosition]?.line;
      if (line === undefined || measuredAmount(line)) return ref;
      const { displayQuantity: _quantity, displayUnit: _unit, ...withoutAmount } = ref;
      return withoutAmount;
    }),
    ...(sensoryCue !== undefined && !isRedundantSensoryCue(sensoryCue, step.text)
      ? { sensoryCue }
      : {}),
  };
}

/** Kjerneutstyr teksten nevner, men som ingen steg har på utstyret sitt, så den samlede oversikten er komplett. */
function withMentionedEquipment(steps: readonly RecipeStep[]): RecipeStep[] {
  const listed = coveredEquipmentIds(steps.flatMap(({ equipment }) => equipment));
  return steps.map((step) => {
    const missing = equipmentMentionedInText(step.text).filter(
      ({ id, requireListed }) => requireListed && !listed.has(id),
    );
    missing.forEach(({ id }) => listed.add(id));
    return missing.length === 0
      ? step
      : { ...step, equipment: [...step.equipment, ...missing.map(({ label }) => label)] };
  });
}

/** Utstyr en oppskrift kan trenge flere av, med mønsteret for at teksten tar i bruk en ny. */
const COUNTABLE = EQUIPMENT_VOCABULARY.flatMap(({ id, label, plural }) =>
  plural === undefined
    ? []
    : [
        {
          id,
          label,
          plural,
          taken: new RegExp(
            `(?<!\\p{L})(?:i|på)\\s+(?:(?:en|ei|et)|(hver sin|hvert sitt))\\s+(?:\\p{L}+\\s+){0,3}?${label}(?!\\p{L})`,
            "giu",
          ),
        },
      ],
);

/**
 * Utstyrsoversikten med nok av hver ting. «Ha dem i en bolle» og senere «i en annen bolle» er to boller, selv om begge
 * stegene har «bolle» på utstyret sitt. Teksten avgjør: den ubestemte formen tar i bruk en ny, og «bollen» er den samme.
 */
function withEnoughOfEach(equipment: readonly string[], texts: readonly string[]): string[] {
  const text = texts.join("\n");
  return COUNTABLE.reduce<string[]>(
    (names, { id, label, plural, taken }) => {
      const needed = [...text.matchAll(taken)].reduce(
        (sum, [, pair]) => sum + (pair === undefined ? 1 : 2),
        0,
      );
      const listed = names.filter((name) => equipmentTypeOf(name)?.entry.id === id);
      const missing = needed - listed.reduce((sum, name) => sum + equipmentCount(name), 0);
      // Står ingen av typen på lista, har den et eget navn der («ildfast form» for «form»).
      if (listed.length === 0 || missing <= 0) return names;
      const plain = names.find((name) => name.trim().toLowerCase() === label);
      if (plain === undefined) return [...names, missing === 1 ? label : `${missing} ${plural}`];
      return names.map((name) => (name === plain ? `${missing + 1} ${plural}` : name));
    },
    [...equipment],
  );
}

/** Hele stegsettet slik det lagres: «finn frem» først, deretter stegene slik de ble skrevet. */
export function completeGeneratedSteps(
  steps: readonly RecipeStep[],
  lines: readonly StepLine[],
): RecipeStep[] {
  const instructions = withMentionedEquipment(
    instructionSteps(steps).map((step) => cleaned(step, lines)),
  );
  // Et eldre svar kan ha utstyr som bare står i «finn frem»-steget.
  const equipment = withEnoughOfEach(
    deriveRecipeEquipment([...instructions, ...steps.map((step) => cleaned(step, lines))]),
    instructions.map(({ text }) => text),
  );
  const gather = [
    RecipeStep.parse({
      id: "gather-ingredients",
      order: 0,
      kind: "gather_ingredients",
      text: "Finn frem ingrediensene.",
      ingredientRefs: lines.map(({ line }, recipeIngredientPosition) => ({
        recipeIngredientPosition,
        ...measuredAmount(line),
      })),
    }),
    RecipeStep.parse({
      id: "gather-equipment",
      order: 1,
      kind: "gather_equipment",
      text: "Finn frem utstyret.",
      equipment,
    }),
  ];
  return assembleEditedSteps(gather, instructions);
}

/** Forledd som gjør beholderen til en vanlig type, selv om de også kan være navnet på mat. */
const KNOWN_TYPES =
  /^(?:suppe|sause?|salat|mikse|røre|bake|servering|glass|stål|plast|porselen|dessert|frokost|vann|(?:hvit|rød)?vin)$/u;
/** Felles navn på ingredienser, som ikke er navnet på noen av dem. */
const FOOD_GROUPS = ["krydder", "grønnsak", "urter", "kjøtt", "farse"];
const FOOD_CONTAINER =
  /(?<!\p{L})(?!eggeglass)(\p{L}{2,}?)(?:bollen?|(?:skål|beger|glass)(?:en|a|et|er|ene|ne)?)(?!\p{L})/giu;
/** Gjærbakst som er boller, ikke noe man har mat i. */
const BAKED_BUN = /^(?:hvete|kanel|rosin|kardemomme|sjokolade|grov|rug|havre)$/iu;
/**
 * «I løkbollen», «hell løkbollen», «i den lille løkbollen». En bolle uten slike ord foran er mat: «stek kjøttbollen».
 * I flertall er det alltid mat («form fiskebollene»), for ingen oppskrift har flere løkboller.
 */
const BEFORE_BOWL =
  /(?<!\p{L})(?:i|fra|av|til|ha|hell|tøm|skrap|tilsett|rør(?: inn)?|vend(?: inn)?)\s+(?:(?:den|en)\s+(?:\p{L}+\s+)?)?$/iu;
const CONTENTS =
  /(?<!\p{L})innhold(?:et)?\s+(?:i|fra|av)\s+(?:\p{L}+\s+){0,2}?\p{L}*(?:bolle|skål|beger|glass)\p{L}*/giu;

/** «Løk» i «løkbollen», «hvitløk» i «hvitløksskålen», «egg» i «eggebollen», «kikerter» i «kikertbollen». */
function namesFood(container: string, foods: readonly string[]): boolean {
  const word = container.toLowerCase();
  if (KNOWN_TYPES.test(word)) return false;
  return [word, word.replace(/[es]$/u, "")].some(
    (stem) =>
      stem.length >= 3 && foods.some((food) => food.startsWith(stem) || food.endsWith(stem)),
  );
}

/**
 * Steder i teksten der maten er omtalt som en beholder: «ha den i løkbollen», «innholdet i hvitløksskålen». Leseren skal
 * få vite hva som tilsettes («Tilsett løken»), ikke hvor det ble lagt. Vanlige boller («en stor bolle», «salatbollen»)
 * er noe annet. Gir ordene slik de står.
 */
export function foodNamedContainers(
  texts: readonly string[],
  ingredientNames: readonly string[],
): string[] {
  const foods = [
    ...FOOD_GROUPS,
    ...ingredientNames.flatMap((name) => name.toLowerCase().match(/\p{L}{3,}/gu) ?? []),
  ];
  const found = texts.flatMap((text) => [
    ...[...text.matchAll(CONTENTS)].map(([match]) => match),
    ...[...text.matchAll(FOOD_CONTAINER)]
      .filter(
        ({ 0: match, 1: name = "", index }) =>
          namesFood(name, foods) &&
          (!/bollen?$/iu.test(match) ||
            (!BAKED_BUN.test(name) && BEFORE_BOWL.test(text.slice(0, index)))),
      )
      .map(([match]) => match),
  ]);
  return [...new Set(found)];
}
