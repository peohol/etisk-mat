import { z } from "zod";
import type { IngredientCategory } from "../ingredient";

/**
 * Hvor mye en mengde kan justeres når oppskriften skaleres, og hvordan varen kan deles og kjøpes (#998, ADR om
 * praktiske mengder). Verdiene per ingrediens og unntakene per oppskrift ligger i `data/quantities/` og eies av
 * Kunnskap. Her står formatet, klassene og det som gjelder når en ingrediens ikke er klassifisert.
 */

export const QuantitySensitivity = z.enum(["very_low", "low", "moderate", "high", "very_high"]);
export type QuantitySensitivity = z.infer<typeof QuantitySensitivity>;

/** Største avvik fra den nøyaktig skalerte mengden, som andel. En grense, ikke et mål. */
export const SENSITIVITY_TOLERANCE: Readonly<Record<QuantitySensitivity, number>> = {
  very_low: 0.3,
  low: 0.2,
  moderate: 0.1,
  high: 0.05,
  very_high: 0.02,
};

export const QuantityTolerance = z
  .object({ up: z.number().min(0).max(1), down: z.number().min(0).max(0.9) })
  .strict();
export type QuantityTolerance = z.infer<typeof QuantityTolerance>;

/** Minste praktiske del av ett stykk. */
export const Divisibility = z.enum(["whole", "half", "quarter"]);
export type Divisibility = z.infer<typeof Divisibility>;

/** Hvor lett en oppskåret eller åpnet vare går til spille. Basisvarer er `none`. */
export const LeftoverRisk = z.enum(["none", "low", "medium", "high"]);
export type LeftoverRisk = z.infer<typeof LeftoverRisk>;

const Basis = z.enum(["documented", "judged"]);

/**
 * Hvor lenge det som er igjen av varen, kan planlegges brukt (docs/product/holdbarhet-og-oppbevaring.md). Et anslag for
 * planlegging, aldri en garanti for at maten er trygg. Utelatt betyr ukjent, og da planlegges ikke resten.
 */
export const ShelfLife = z
  .object({
    /** Dager etter at varen er åpnet, delt eller kjøpt. Vi planlegger etter det laveste. */
    days: z
      .object({ low: z.number().int().min(0), high: z.number().int().min(0) })
      .strict()
      .refine(({ low, high }) => low <= high, "Det laveste kan ikke være høyere enn det høyeste."),
    from: z.enum(["opened", "bought"]),
    /** Hva som skjer etterpå: maten kan gjøre deg syk, eller den er ikke så god lenger. */
    about: z.enum(["safety", "quality"]),
    /** Kilden i kilderegisteret, godkjent for `shelf_life`. */
    source: z.string().min(1),
    /** Hvor i kilden tallet står. */
    sourceRef: z.string().min(1),
    readAt: z.string().date(),
    confidence: z.number().min(0).max(1),
  })
  .strict();
export type ShelfLife = z.infer<typeof ShelfLife>;

export const IngredientPack = z
  .object({
    /** Beholderen i entall: «boks», «pose», «beger». */
    unit: z.string().min(1),
    netGrams: z.number().positive().optional(),
    netMl: z.number().positive().optional(),
    /** Vekten uten væske. Bare når varen ligger i væske. */
    drainedGrams: z.number().positive().optional(),
    ean: z
      .string()
      .regex(/^\d{8,14}$/u)
      .optional(),
    checkedAt: z.string().date().optional(),
    basis: Basis,
  })
  .strict()
  .refine((pack) => (pack.netGrams === undefined) !== (pack.netMl === undefined), {
    message: "En pakning har enten netGrams eller netMl.",
  })
  .refine((pack) => pack.basis === "judged" || pack.ean !== undefined, {
    message: "En dokumentert pakning må ha strekkode (ean).",
  })
  .refine(
    ({ netGrams, drainedGrams }) =>
      drainedGrams === undefined || (netGrams !== undefined && drainedGrams < netGrams),
    { message: "Avrent vekt må være lavere enn nettovekten." },
  );
export type IngredientPack = z.infer<typeof IngredientPack>;

export const IngredientQuantityRule = z
  .object({
    /** Ingrediensens navn, bare så fila kan leses. */
    name: z.string().min(1),
    sensitivity: QuantitySensitivity.optional(),
    tolerance: QuantityTolerance.optional(),
    counts: z
      .array(z.object({ unit: z.string().min(1), divisible: Divisibility }).strict())
      .optional(),
    /** Fra dette antallet er vekt mer praktisk enn å telle. */
    weightFrom: z
      .object({ unit: z.string().min(1), count: z.number().positive() })
      .strict()
      .optional(),
    /**
     * Under dette antallet veies varen, til nærmeste 5 g, i stedet for å bli til én hel. `form` sier hvordan den må være
     * for å kunne deles: «20 g egg, vispet».
     */
    weightBelow: z
      .object({
        unit: z.string().min(1),
        count: z.number().positive().max(1),
        form: z.string().min(1).optional(),
      })
      .strict()
      .optional(),
    measure: z.enum(["count", "weight", "spoon", "volume"]).optional(),
    /** Så mye er en klype, i ml. Bare for det som er så sterkt at ⅛ ts er for mye når retten lages til få. */
    pinchMl: z.number().positive().max(0.6).optional(),
    /** Toleransen gjelder også under ⅛ ts. For hevemidler. */
    strictSpoon: z.literal(true).optional(),
    leftover: LeftoverRisk.optional(),
    keeps: ShelfLife.optional(),
    /** Oppskrifter oppgir vekten uten væsken varen selges i, uten å si det: 125 g mozzarella er bare osten. */
    weighedDrained: z.literal(true).optional(),
    /** Kan kjøpes enkeltvis. */
    loose: z.literal(true).optional(),
    packs: z.array(IngredientPack).min(1).optional(),
    basis: Basis,
    comment: z.string().min(1).optional(),
  })
  .strict();
export type IngredientQuantityRule = z.infer<typeof IngredientQuantityRule>;

/** Innholdet i `data/quantities/ingredients.json`, med ingrediensens id som nøkkel. */
export const IngredientQuantityRules = z.record(z.string(), IngredientQuantityRule);
export type IngredientQuantityRules = z.infer<typeof IngredientQuantityRules>;

export const RecipeLineQuantityRule = z
  .object({
    sensitivity: QuantitySensitivity.optional(),
    tolerance: QuantityTolerance.optional(),
    /** Vises nøyaktig skalert, uten praktisk justering. */
    exact: z.literal(true).optional(),
    /** Alltid hele, rundet opp, fordi noe uansett blir igjen: egget maten vendes i. */
    wholeUp: z.literal(true).optional(),
    reason: z.string().min(1),
  })
  .strict();
export type RecipeLineQuantityRule = z.infer<typeof RecipeLineQuantityRule>;

export const RecipeQuantityRule = z
  .object({
    /** Oppskriftens tittel, bare så fila kan leses. */
    title: z.string().min(1),
    /** Bakst og andre retter der forholdet mellom ingrediensene avgjør resultatet. */
    precision: z.literal(true).optional(),
    keepRatio: z.array(z.array(z.string().min(1)).min(2)).optional(),
    lines: z.record(z.string(), RecipeLineQuantityRule).optional(),
    /** Utdrag av notater og steg der tallene ikke skal følge porsjonene. */
    fixedAmounts: z.array(z.string().min(1)).optional(),
  })
  .strict();
export type RecipeQuantityRule = z.infer<typeof RecipeQuantityRule>;

/** Innholdet i `data/quantities/recipes.json`, med oppskriftens id som nøkkel. */
export const RecipeQuantityRules = z.record(z.string(), RecipeQuantityRule);
export type RecipeQuantityRules = z.infer<typeof RecipeQuantityRules>;

interface CategoryDefault {
  sensitivity: QuantitySensitivity;
  divisible: Divisibility;
  leftover: LeftoverRisk;
  measure?: IngredientQuantityRule["measure"];
}

const MAIN_FOOD: CategoryDefault = {
  sensitivity: "moderate",
  divisible: "half",
  leftover: "none",
};
const PRODUCE: CategoryDefault = { sensitivity: "low", divisible: "half", leftover: "medium" };
const SEASONING: CategoryDefault = { sensitivity: "high", divisible: "whole", leftover: "none" };

/** Når ingrediensen ikke er klassifisert: forsiktig nok til at retten aldri endrer karakter. */
export const CATEGORY_QUANTITY_DEFAULTS: Readonly<Record<IngredientCategory, CategoryDefault>> = {
  grønnsak: PRODUCE,
  frukt: PRODUCE,
  egg: { sensitivity: "low", divisible: "whole", leftover: "none", measure: "count" },
  korn: MAIN_FOOD,
  belgfrukt: MAIN_FOOD,
  nøtter_frø: MAIN_FOOD,
  meieri: MAIN_FOOD,
  kjøtt: MAIN_FOOD,
  fisk_skalldyr: MAIN_FOOD,
  fett_olje: MAIN_FOOD,
  annet: MAIN_FOOD,
  krydder_urter: SEASONING,
  sauser_smakstilsetninger: SEASONING,
  tørrvarer_bakevarer: SEASONING,
};

/** Reglene for én ingredienslinje, ferdig sammensatt. Liten nok til å følge med linjen til nettleseren. */
export interface LineQuantityRule {
  tolerance: QuantityTolerance;
  /** Presisjon: hold heller på en nøyaktig vekt enn å velge et praktisk mål utenfor toleransen. */
  precise?: true;
  exact?: true;
  divisible: Divisibility;
  /** Grønnsaker og frukt som også telles når kilden måler dem i volum: «1½ squash» for 7 dl hakket squash. */
  countable?: true;
  weightFrom?: number;
  measure?: IngredientQuantityRule["measure"];
  pinchMl?: number;
  strictSpoon?: true;
  weightBelow?: { count: number; form?: string | undefined };
  wholeUp?: true;
  leftover: LeftoverRisk;
  weighedDrained?: true;
  loose?: true;
  packs?: readonly IngredientPack[];
  /** Gruppen linjen holder forholdet i, når den har en. */
  ratioGroup?: number;
  /** Ingrediensen er ikke klassifisert, så kategoriens standard gjelder. */
  isDefault?: true;
}

const WHOLE_ITEM = "stk";
const PRODUCE_CATEGORIES: ReadonlySet<IngredientCategory> = new Set(["grønnsak", "frukt"]);
/** Tilstander der varen fortsatt er hel når den kjøpes. En boks eller pose frosne grønnsaker telles ikke. */
const COUNTABLE_CONDITIONS: ReadonlySet<string | undefined> = new Set([
  undefined,
  "rå",
  "fersk",
  "moden",
  "romtemperert",
]);
/** Er noe tatt bort før målingen, trengs det flere enn vekten av hele varer sier: «hakket tomat, uten frø». */
const PART_REMOVED = /(?<!\p{L})uten (?:frø|kjerner?|innmat)(?!\p{L})/iu;

function toleranceOf(rule: {
  sensitivity?: QuantitySensitivity | undefined;
  tolerance?: QuantityTolerance | undefined;
}): QuantityTolerance | undefined {
  if (rule.tolerance) return rule.tolerance;
  if (rule.sensitivity === undefined) return undefined;
  const limit = SENSITIVITY_TOLERANCE[rule.sensitivity];
  return { up: limit, down: limit };
}

const PRECISION_LIMIT = SENSITIVITY_TOLERANCE.high;

/** Reglene for linjen: unntaket i oppskriften går foran ingrediensen, som går foran kategorien. */
export function lineQuantityRule(
  line: {
    ingredientId: string;
    category: IngredientCategory;
    countedUnit?: string | undefined;
    condition?: string | undefined;
    note?: string | undefined;
  },
  ingredientRule: IngredientQuantityRule | undefined,
  recipeRule: RecipeQuantityRule | undefined,
): LineQuantityRule {
  const fallback = CATEGORY_QUANTITY_DEFAULTS[line.category];
  const override = recipeRule?.lines?.[line.ingredientId];
  const own = toleranceOf(ingredientRule ?? {}) ?? toleranceOf(fallback)!;
  const overridden = override && toleranceOf(override);
  const tolerance =
    overridden ??
    (recipeRule?.precision
      ? { up: Math.min(own.up, PRECISION_LIMIT), down: Math.min(own.down, PRECISION_LIMIT) }
      : own);
  const unit = line.countedUnit ?? WHOLE_ITEM;
  // Skiver, blad og fedd deles ikke uten at regelen sier det. Bare hele stykker følger kategorien.
  const divisible =
    ingredientRule?.counts?.find((count) => count.unit === unit)?.divisible ??
    (line.countedUnit === undefined ? fallback.divisible : "whole");
  const isCountable =
    PRODUCE_CATEGORIES.has(line.category) &&
    line.countedUnit === undefined &&
    COUNTABLE_CONDITIONS.has(line.condition) &&
    !PART_REMOVED.test(line.note ?? "") &&
    ingredientRule?.counts?.some((count) => count.unit === WHOLE_ITEM) === true;
  const ratioGroup = recipeRule?.keepRatio?.findIndex((ids) => ids.includes(line.ingredientId));
  const { weightFrom, weightBelow, pinchMl, strictSpoon, weighedDrained, loose, packs } =
    ingredientRule ?? {};
  const measure = ingredientRule?.measure ?? fallback.measure;
  const isPrecise =
    recipeRule?.precision === true ||
    Math.max(tolerance.up, tolerance.down) <= SENSITIVITY_TOLERANCE.very_high;
  return {
    tolerance,
    divisible,
    leftover: ingredientRule?.leftover ?? fallback.leftover,
    ...(isPrecise ? { precise: true as const } : {}),
    ...(override?.exact ? { exact: true as const } : {}),
    ...(isCountable ? { countable: true as const } : {}),
    ...(weightFrom?.unit === unit ? { weightFrom: weightFrom.count } : {}),
    ...(measure ? { measure } : {}),
    ...(weightBelow?.unit === unit && !override?.wholeUp
      ? { weightBelow: { count: weightBelow.count, form: weightBelow.form } }
      : {}),
    ...(override?.wholeUp ? { wholeUp: true as const } : {}),
    ...(pinchMl ? { pinchMl } : {}),
    ...(strictSpoon ? { strictSpoon } : {}),
    ...(weighedDrained ? { weighedDrained } : {}),
    ...(loose ? { loose } : {}),
    ...(packs ? { packs } : {}),
    // En presisjonsrett uten egne grupper holder forholdet mellom alle ingrediensene.
    ...(ratioGroup !== undefined && ratioGroup >= 0
      ? { ratioGroup }
      : recipeRule?.precision && !recipeRule.keepRatio
        ? { ratioGroup: 0 }
        : {}),
    ...(ingredientRule === undefined ? { isDefault: true as const } : {}),
  };
}
