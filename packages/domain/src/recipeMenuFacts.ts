import { z } from "zod";
import { Id, IsoDateTime } from "./common";
import type { Recipe } from "./recipe";
import { stableJson } from "./stableJson";

/**
 * Opplysningene menyplanleggingen trenger om en rett, og som kilden sjelden oppgir: tid, vanskelighet, hovedråvare,
 * kjøkken og om den egner seg som rest. De er anslag fra én agent, godkjent av en annen, og vises alltid merket som
 * anslag. Kildens egen tid (`Recipe.totalTimeMinutes`) står uendret ved siden av. Det som ikke er vurdert, er ukjent,
 * aldri null minutter.
 */

const reason = z.string().trim().min(10).max(1000);

export const MinuteRange = z
  .object({ low: z.number().int().positive(), high: z.number().int().positive() })
  .strict()
  .refine(({ low, high }) => low <= high, { message: "low må være høyst like stor som high." });
export type MinuteRange = z.infer<typeof MinuteRange>;

export const EstimatedTime = z
  .object({
    /** Tiden hendene er opptatt, eller du må stå ved komfyren. */
    activeMinutes: MinuteRange,
    /** Fra du begynner til maten kan spises, uten forberedelsen i forveien. */
    totalMinutes: MinuteRange,
    /** Bløtlegging, heving eller kjøling som må skje før, uten tilsyn. 0 når det ikke trengs. */
    advanceMinutes: z.number().int().nonnegative(),
    /** Hvordan tiden er regnet ut, steg for steg. */
    basis: reason,
  })
  .strict()
  .refine(
    ({ activeMinutes, totalMinutes }) =>
      activeMinutes.low <= totalMinutes.low && activeMinutes.high <= totalMinutes.high,
    { message: "Aktiv tid kan ikke være lengre enn totaltiden.", path: ["activeMinutes"] },
  );
export type EstimatedTime = z.infer<typeof EstimatedTime>;

/** Nivåene med kriteriet. Det vanskeligste i oppskriften bestemmer. Tid teller ikke. */
export const DIFFICULTY_LEVELS = [
  {
    id: "enkel",
    label: "Enkel",
    criterion: "Én ting om gangen: kutte, koke, steke, blande. Tåler litt feil.",
  },
  {
    id: "middels",
    label: "Middels",
    criterion:
      "To ting samtidig som må bli ferdige sammen, eller én teknikk som kan mislykkes, som jevning eller forming.",
  },
  {
    id: "krevende",
    label: "Krevende",
    criterion:
      "Flere samtidige ting, nøyaktig temperatur eller tid, eller teknikk som krever øvelse, som gjærdeig eller frityr.",
  },
] as const;

/** Kjøkkenet retten kommer fra. Beskriver opphav og er aldri et kvalitetsstempel. En id endres aldri etter bruk. */
export const CUISINES = [
  { id: "nordisk", label: "Nordisk" },
  { id: "britisk", label: "Britisk" },
  { id: "fransk", label: "Fransk" },
  { id: "italiensk", label: "Italiensk" },
  { id: "spansk_portugisisk", label: "Spansk og portugisisk" },
  { id: "gresk_balkansk", label: "Gresk og balkansk" },
  { id: "osteuropeisk", label: "Østeuropeisk" },
  { id: "midtosten_nordafrika", label: "Midtøsten og Nord-Afrika" },
  { id: "afrikansk", label: "Afrikansk sør for Sahara" },
  { id: "sorasiatisk", label: "Sørasiatisk" },
  { id: "sorostasiatisk", label: "Sørøstasiatisk" },
  { id: "kinesisk", label: "Kinesisk" },
  { id: "japansk", label: "Japansk" },
  { id: "koreansk", label: "Koreansk" },
  { id: "latinamerikansk", label: "Latinamerikansk" },
  { id: "nordamerikansk", label: "Nordamerikansk" },
] as const;

type IdOf<T extends readonly { readonly id: string }[]> = T[number]["id"];
const enumOf = <T extends readonly { readonly id: string }[]>(list: T) =>
  z.enum(list.map(({ id }) => id) as [IdOf<T>, ...IdOf<T>[]]);

export const DifficultyLevel = enumOf(DIFFICULTY_LEVELS);
export type DifficultyLevel = z.infer<typeof DifficultyLevel>;
export const Cuisine = enumOf(CUISINES);
export type Cuisine = z.infer<typeof Cuisine>;

export const RecipeMenuFacts = z
  .object({
    /** Én eller to råvarer retten er bygget rundt, ikke nødvendigvis de som veier mest. */
    mainIngredientIds: z
      .array(Id)
      .min(1)
      .max(2)
      .refine((ids) => new Set(ids).size === ids.length, { message: "Samme råvare to ganger." }),
    /** Null = ukjent, også når de to agentene ikke ble enige. */
    time: EstimatedTime.nullable(),
    difficulty: z.object({ level: DifficultyLevel, reason }).strict().nullable(),
    /** Null når opphavet ikke er tydelig. */
    cuisine: Cuisine.nullable(),
    /** Egner retten seg som rest, og kan den fryses? Null = ukjent, og da foreslås den ikke som rest. */
    leftover: z
      .object({ suitable: z.boolean().nullable(), freezable: z.boolean().nullable(), reason })
      .strict(),
    /** Kildens egen vanskelighet på skalaen 1–5. Brukes bare til å oppdage uenighet. */
    sourceDifficulty: z.number().int().min(1).max(5).optional(),
    /** Sikkerheten i vurderingen. Skjønn uten måling er høyst 0,6. */
    confidence: z.number().min(0).max(0.6),
  })
  .strict();
export type RecipeMenuFacts = z.infer<typeof RecipeMenuFacts>;

/** Tiden en rett tar: det kontrollerte anslaget når det finnes, ellers kildens samlede tid. */
export interface RecipeMinutes {
  total: MinuteRange;
  /** Bare kjent fra et anslag. Kildene oppgir ikke aktiv tid. */
  active?: MinuteRange;
  /** Uten tilsyn, før man begynner. Kildens tid sier ikke noe om den. */
  advance: number;
  estimated: boolean;
}

export function recipeMinutes({
  totalTimeMinutes,
  time,
}: {
  totalTimeMinutes?: number | undefined;
  time?: EstimatedTime | null | undefined;
}): RecipeMinutes | null {
  if (time) {
    return {
      total: time.totalMinutes,
      active: time.activeMinutes,
      advance: time.advanceMinutes,
      estimated: true,
    };
  }
  return totalTimeMinutes === undefined
    ? null
    : {
        total: { low: totalTimeMinutes, high: totalTimeMinutes },
        advance: 0,
        estimated: false,
      };
}

/** «Høyst 30 minutter» prøves mot den lengste tiden. Ligger grensen inne i spennet, kan vi ikke vite det. */
export const withinMinutes = (
  { low, high }: MinuteRange,
  max: number,
): "ja" | "nei" | "usikkert" => (high <= max ? "ja" : low > max ? "nei" : "usikkert");

/**
 * Det ved oppskriften vurderingen bygger på: porsjonene, råvarene med mengde og tilstand, og nedtellingene. Endres noe
 * av det, gjelder vurderingen ikke lenger. Ny ordlyd i stegene endrer den ikke, se `menuFactsStepTexts`.
 */
export const menuFactsBasis = (
  recipe: Pick<Recipe, "servings" | "ingredients" | "structuredSteps">,
): string =>
  stableJson({
    servings: recipe.servings,
    lines: recipe.ingredients
      .map((line) =>
        stableJson({
          ingredientId: line.ingredientId,
          quantity: line.canonicalQuantity ?? line.displayQuantity,
          unit: line.canonicalUnit ?? line.displayUnit,
          form: line.form,
          condition: line.condition,
          note: line.note,
        }),
      )
      .sort(),
    timers: timersOf(recipe).sort((a, b) => a - b),
  });

/**
 * Stegene slik leseren får dem. Mange oppskrifter mangler nedtellinger, så en ny fremgangsmåte synes ikke i
 * `menuFactsBasis`. Agentene får derfor se når teksten er en annen enn den som ble vurdert.
 */
export const menuFactsStepTexts = (recipe: Pick<Recipe, "steps" | "structuredSteps">): string[] =>
  recipe.structuredSteps?.map(({ text }) => text) ?? recipe.steps;

const timersOf = ({ structuredSteps }: Pick<Recipe, "structuredSteps">): number[] =>
  (structuredSteps ?? []).flatMap(({ timer }) => (timer ? [timer.durationSeconds] : []));

/** Det som ikke kan stemme. En vurdering med slike feil lagres ikke. */
export function menuFactsErrors(
  facts: RecipeMenuFacts,
  recipe: Pick<Recipe, "ingredients" | "structuredSteps">,
): string[] {
  const inRecipe = new Set(recipe.ingredients.map(({ ingredientId }) => ingredientId));
  const errors = facts.mainIngredientIds
    .filter((id) => !inRecipe.has(id))
    .map((id) => `Hovedråvaren «${id}» står ikke i oppskriften.`);
  const longest = Math.max(0, ...timersOf(recipe)) / 60;
  if (facts.time && facts.time.totalMinutes.high + facts.time.advanceMinutes < longest) {
    errors.push(
      `Ett steg varer i ${Math.ceil(longest)} minutter, så totaltiden og forberedelsen kan ikke være kortere til sammen.`,
    );
  }
  return errors;
}

/** Avvik fra kilden som kontrolløren bør se på. De kan være riktige, for kilden tar ofte feil. */
export function menuFactsWarnings(
  facts: RecipeMenuFacts,
  recipe: Pick<Recipe, "totalTimeMinutes">,
): string[] {
  const warnings: string[] = [];
  const { time, difficulty, sourceDifficulty } = facts;
  const source = recipe.totalTimeMinutes;
  if (time && source && (source < time.totalMinutes.low || source > time.totalMinutes.high)) {
    warnings.push(
      `Kilden oppgir ${source} minutter, og anslaget er ${time.totalMinutes.low}–${time.totalMinutes.high}.`,
    );
  }
  if (
    difficulty &&
    sourceDifficulty !== undefined &&
    ((difficulty.level === "enkel" && sourceDifficulty >= 4) ||
      (difficulty.level === "krevende" && sourceDifficulty <= 2))
  ) {
    warnings.push(`Kilden oppgir vanskelighet ${sourceDifficulty} av 5.`);
  }
  return warnings;
}

export const MenuFactsStatus = z.enum(["awaiting_review", "approved", "rejected", "replaced"]);
export type MenuFactsStatus = z.infer<typeof MenuFactsStatus>;

/** Én vurdering av én oppskrift. Gamle vurderinger beholdes, så det kan spores hva som gjaldt når. */
export const StoredMenuFacts = z
  .object({
    id: z.string().uuid(),
    recipeId: Id,
    facts: RecipeMenuFacts,
    /** `menuFactsBasis` da vurderingen ble gjort. */
    basis: z.string().min(1),
    /** Merke for `menuFactsStepTexts` da vurderingen ble gjort. */
    stepsVersion: z.string().min(1),
    status: MenuFactsStatus,
    proposedBy: z.string().min(1),
    proposedAt: IsoDateTime,
    reviewedBy: z.string().min(1).nullable(),
    reviewedAt: IsoDateTime.nullable(),
    reviewNote: z.string().min(1).nullable(),
  })
  .strict();
export type StoredMenuFacts = z.infer<typeof StoredMenuFacts>;
