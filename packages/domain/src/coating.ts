import { z } from "zod";
import { detectAllergens } from "./allergen";
import { hasEstimatedQuantityNote } from "./cookingFat";
import type { Ingredient } from "./ingredient";
import type { Recipe, RecipeIngredient } from "./recipe";

/**
 * Panering (issue #869). Når maten vendes i mel eller strø, blir mye igjen i formen. Næring, klima,
 * dyrevelferd og etikk regnes av det som fester seg; prisen regnes av alt oppskriften oppgir. Hvilke linjer
 * som er panering, foreslås av én agent og kontrolleres av en annen. Mengden regner koden alltid ut selv.
 */

/**
 * Linjens rolle i paneringen:
 * - `coated`: maten som paneres. `flour`: melet. `flour_mix`: salt, pepper og annet blandet i melet.
 *   `crumb`: strøet (panko, griljermel, kavring). `crumb_mix`: olje og annet blandet i strøet (#919).
 * - `none`: avgjort at oppskriften ikke har panering, så spørsmålet ikke stilles på nytt.
 */
export const CoatingRole = z.enum(["coated", "flour", "flour_mix", "crumb", "crumb_mix", "none"]);
export type CoatingRole = z.infer<typeof CoatingRole>;

export const COATING_ROLE_LABELS_NB: Readonly<Record<CoatingRole, string>> = {
  coated: "paneres",
  flour: "mel til panering",
  flour_mix: "blandet i melet",
  crumb: "strø til panering",
  crumb_mix: "blandet i strøet",
  none: "ikke panering",
};

/**
 * Bare rollen lagres på linjen. `fraction`, andelen av linjen som fester seg, avhenger av de andre linjene. Den
 * settes bare på linjene beregningene bruker (`withCoatingShares` i `packages/scoring`), så den aldri kan
 * bli utdatert når en mengde endres. `null` betyr at den ikke kan regnes ut.
 */
export const LineCoating = z
  .object({ role: CoatingRole, fraction: z.number().positive().max(1).nullable().optional() })
  .strict();
export type LineCoating = z.infer<typeof LineCoating>;

const PER_100_G = 1 / 100;

/**
 * Gram som fester seg per gram rå fisk, uten bein og skall. Regnet ut fra Matvaretabellen: karbohydratene i
 * panert fisk mot samme fisk rå. Utregningen står i `docs/scoring/recipe-mass-1.2.0.md`. Andelene gjelder bare
 * fisk; for annen mat finnes ingen kontrollert kilde.
 */
export const FISH_COATING_ADHERENCE = {
  flour: 4.5 * PER_100_G,
  /** Strø rett på maten. */
  crumb: 23 * PER_100_G,
  /** Strø utenpå mel. Kildens 23 g kan ha mel under strøet, så melet er trukket fra. */
  crumbOverFlour: 18 * PER_100_G,
  sourceId: "src-matvaretabellen",
  citation:
    "Matvaretabellen: ti melpanerte fisker, stekt, mot samme fisk rå (median 4,5 g mel per 100 g rå fisk), og torsk, sei og rødspette, kavringpanert, rå (04.070, 04.069, 04.068: 23 g strø, 18 g når det er mel under)",
} as const;

/**
 * Gram mel eller strø som fester seg på fisken, i hele gram, når kilden ikke oppgir mengden (#1125). `null` når fisken
 * mangler vekt eller mengden blir under et halvt gram.
 */
export function adheringCoatingGrams(
  material: keyof Pick<typeof FISH_COATING_ADHERENCE, "flour" | "crumb" | "crumbOverFlour">,
  fishGrams: number,
): number | null {
  return fishGrams > 0 ? Math.round(fishGrams * FISH_COATING_ADHERENCE[material]) || null : null;
}

/** Fisk, men ikke skalldyr og bløtdyr. Kategorien skiller dem ikke, så navnet avgjør, som for allergener. */
export function isFishForCoating(
  ingredient: Pick<Ingredient, "canonicalName" | "category">,
): boolean {
  if (ingredient.category !== "fisk_skalldyr") return false;
  const allergens = detectAllergens(ingredient);
  return !allergens.includes("skalldyr") && !allergens.includes("bløtdyr");
}

/** Det regelen trenger om en linje: rollen, og spiselig vekt før paneringen (`undefined` = ukjent). */
export interface CoatingLine {
  role: CoatingRole;
  grams: number | undefined;
  isFish: boolean;
}

/** Laget hver linje i paneringen hører til. Det som er blandet i melet eller strøet, følger det. */
const COATING_LAYER = {
  flour: "flour",
  flour_mix: "flour",
  crumb: "crumb",
  crumb_mix: "crumb",
} as const satisfies Partial<Record<CoatingRole, "flour" | "crumb">>;
type CoatingPartRole = keyof typeof COATING_LAYER;

/** Er linjen mel, strø eller noe blandet i dem, altså det som bare delvis fester seg? */
export const isCoatingRole = (role: CoatingRole | undefined): role is CoatingPartRole =>
  role !== undefined && role in COATING_LAYER;

/** Er linjen blandet i melet eller strøet? Den veies ikke når andelen regnes ut, og kan mangle mengde. */
export const isMixedIntoCoating = (role: CoatingRole | undefined): boolean =>
  isCoatingRole(role) && COATING_LAYER[role] !== role;

/** Linjen uten panering: alt oppskriften oppgir. Det er mengden man kjøper, og prisen regnes av den. */
export function withoutCoating(line: RecipeIngredient): RecipeIngredient {
  if (line.coating === undefined) return line;
  const { coating: _coating, ...rest } = line;
  return rest;
}

/**
 * Hvor stor del av hver linje som fester seg, i samme rekkefølge. `undefined` for linjer som ikke er
 * panering. `null` når det ikke kan regnes ut, fordi maten eller paneringen mangler vekt: da er massen ukjent.
 * Finnes ingen kilde for maten (ikke bare fisk), regnes alt med (andel 1). Aldri mer enn oppskriften oppgir.
 * Ren funksjon.
 */
export function coatingFractions(lines: readonly CoatingLine[]): (number | null | undefined)[] {
  const total = (role: CoatingRole): number | undefined => {
    let sum = 0;
    for (const line of lines) {
      if (line.role !== role) continue;
      if (line.grams === undefined) return undefined;
      sum += line.grams;
    }
    return sum;
  };
  const coated = lines.filter(({ role }) => role === "coated");
  const share = (role: "flour" | "crumb", adherence: number): number | null => {
    if (coated.length === 0) return null;
    if (!coated.every(({ isFish }) => isFish)) return 1;
    const food = total("coated");
    const stated = total(role);
    return food && stated ? Math.min(1, (food * adherence) / stated) : null;
  };
  const hasFlour = lines.some(({ role }) => role === "flour");
  const { flour, crumb, crumbOverFlour } = FISH_COATING_ADHERENCE;
  const shares = {
    flour: share("flour", flour),
    crumb: share("crumb", hasFlour ? crumbOverFlour : crumb),
  };
  return lines.map(({ role }) => (isCoatingRole(role) ? shares[COATING_LAYER[role]] : undefined));
}

/** Mel og stivelse maten kan vendes i. */
const FLOUR = /(?:mel|stivelse)$/iu;
/** Strø maten kan vendes i. */
const CRUMB = /panko|strøbrød|griljer|kavring|smuler?$|cornflakes/iu;

/** Navnet uten tillegg («Hvetemel, siktet» → «Hvetemel»), så hovedordet står sist. */
const headOf = (name: string): string => name.split(",")[0]!.trim();

/** Kan varen være melet eller strøet i en panering? Griljermel er strø, selv om navnet slutter på «mel». */
export function coatingMaterial(canonicalName: string): "flour" | "crumb" | null {
  const name = headOf(canonicalName);
  if (CRUMB.test(name)) return "crumb";
  return FLOUR.test(name) ? "flour" : null;
}

/**
 * Sier et trinn at noe paneres: «vend laksen i melblandingen», «dypp i panko», «vend fisken i en blanding av
 * salt, pepper og mel», «paner fisken»? «Vend inn melet» og «vend melet i røren» er røring, ikke panering.
 */
const COATS =
  /(?<!\p{L})(?:paner\p{L}*|(?:vend|dypp|rull|trykk)(?:es?|er|t)?(?!\s+(?:inn|om)(?!\p{L}))[^.;:]*?(?<!\p{L})i\s+(?:(?:\p{L}+\s+){0,2}?|(?:\p{L}+\s+){1,4}?(?:av|med)\s+(?:\p{L}+,?\s+){0,6}?)(?:\p{L}*mel(?:et|blandingen?)?|\p{L}*stivelsen?|panko\p{L}*|strø\p{L}*|griljer\p{L}*|kavring\p{L}*|\p{L}*smule(?:r|ne)?|cornflakes))(?!\p{L})/iu;

/**
 * Linjen spørsmålet om panering stilles på: den første med mel eller strø, når trinnene sier at noe paneres
 * og ingen har avgjort det. Er mengden et anslag, er den alt det som fester seg (`adheringCoatingGrams`). Er
 * avgjørelsen blitt ufullstendig (maten er tatt ut), stilles det på nytt.
 * Koden foreslår bare spørsmålet. Ren funksjon.
 */
export function undecidedCoatingPosition(
  recipe: Pick<Recipe, "ingredients" | "steps">,
  ingredientsById: ReadonlyMap<string, Pick<Ingredient, "canonicalName">>,
): number | undefined {
  const decided = recipe.ingredients.flatMap(({ coating }, position) =>
    coating === undefined ? [] : [{ position, role: coating.role }],
  );
  if (decided.length > 0) {
    return coatingProblem(decided) === null ? undefined : decided[0]!.position;
  }
  if (!recipe.steps.some((step) => COATS.test(step))) return undefined;
  const position = recipe.ingredients.findIndex((line) => {
    const name = ingredientsById.get(line.ingredientId)?.canonicalName;
    const hasStatedQuantity = !line.unspecifiedQuantity && !hasEstimatedQuantityNote(line);
    return name !== undefined && hasStatedQuantity && coatingMaterial(name) !== null;
  });
  return position === -1 ? undefined : position;
}

/** Det som skiller en linje fra de andre: ingrediensen, og kildelinjene bak den. */
const CoatedLine = z.object({
  ingredientId: z.string().min(1),
  sourceLines: z.array(z.string()).optional(),
});
type CoatedLine = z.infer<typeof CoatedLine>;

/** En linje slik den leses her: kildelinjene endres aldri. */
interface SourcedLine {
  ingredientId: string;
  sourceLines?: readonly string[] | undefined;
}

const lineIdentity = ({ ingredientId, sourceLines }: SourcedLine): CoatedLine => ({
  ingredientId,
  ...(sourceLines ? { sourceLines: [...sourceLines] } : {}),
});

/** En linje og rollen den får i forslaget, bundet til linjen den ble valgt for. */
export const CoatingAssignment = CoatedLine.extend({
  position: z.number().int().nonnegative(),
  role: CoatingRole,
});
export type CoatingAssignment = z.infer<typeof CoatingAssignment>;

/** Det forslaget må si om linjene, både i agent-API-et og når det tas i bruk. */
type AssignedRole = Pick<CoatingAssignment, "position" | "role">;

/** Hva som er galt med rollene, eller `null`. Samme regel når forslaget legges frem og når det tas i bruk. */
export function coatingProblem(assignments: readonly AssignedRole[]): string | null {
  const has = (role: CoatingRole) => assignments.some((item) => item.role === role);
  if (new Set(assignments.map(({ position }) => position)).size !== assignments.length) {
    return "En linje kan bare ha én rolle i paneringen.";
  }
  if (has("none")) {
    return assignments.length === 1
      ? null
      : "Har oppskriften ikke panering, kan ingen linjer ha en rolle.";
  }
  if (!has("coated")) return "Oppgi linjen med maten som paneres.";
  if (!has("flour") && !has("crumb")) return "Oppgi minst én linje med mel eller strø.";
  if (has("flour_mix") && !has("flour"))
    return "Noe kan bare være blandet i melet når melet er med.";
  if (has("crumb_mix") && !has("crumb"))
    return "Noe kan bare være blandet i strøet når strøet er med.";
  return null;
}

/** Alle linjene i oppskriften, slik problemet bærer dem med seg (`context.lines`). */
export const coatingContextLines = (ingredients: readonly SourcedLine[]): CoatedLine[] =>
  ingredients.map(lineIdentity);

/** Rollene bundet til linjene slik de er nå, eller `null` når en av linjene ikke finnes. */
export function bindCoatingRoles(
  ingredients: readonly CoatedLine[],
  roles: readonly AssignedRole[],
): CoatingAssignment[] | null {
  const bound = roles.flatMap(({ position, role }) => {
    const line = ingredients[position];
    return line === undefined ? [] : [{ ...lineIdentity(line), position, role }];
  });
  return bound.length === roles.length ? bound : null;
}

/**
 * Er alle linjene avgjørelsen har roller for, de samme som før? Er en av dem byttet, fjernet eller flyttet,
 * må paneringen avgjøres på nytt. Samme regel når avgjørelsen tas i bruk, og når køen spør om den gjelder.
 */
export function coatingLinesUnchanged(
  assignments: readonly CoatingAssignment[],
  ingredients: readonly CoatedLine[],
): boolean {
  return assignments.every((assignment) => {
    const line = ingredients[assignment.position];
    return (
      line !== undefined &&
      JSON.stringify(lineIdentity(line)) === JSON.stringify(lineIdentity(assignment))
    );
  });
}

/** Gjelder den lagrede avgjørelsen fortsatt problemet, ut fra linjene problemet ble funnet med? */
export function coatingDecisionApplies(
  payload: Record<string, unknown> | undefined,
  context: Record<string, unknown> | undefined,
): boolean {
  const assignments = CoatingAssignment.array().min(1).safeParse(payload?.["assignments"]);
  const lines = CoatedLine.array().safeParse(context?.["lines"]);
  return (
    assignments.success &&
    lines.success &&
    coatingProblem(assignments.data) === null &&
    coatingLinesUnchanged(assignments.data, lines.data)
  );
}

/** Linjene med rollene fra forslaget. Tidligere roller faller bort. Ren funksjon. */
export function withCoatingRoles(
  ingredients: readonly RecipeIngredient[],
  assignments: readonly AssignedRole[],
): RecipeIngredient[] {
  const roles = new Map(assignments.map(({ position, role }) => [position, role]));
  return ingredients.map((line, position) => {
    const role = roles.get(position);
    return role === undefined ? withoutCoating(line) : { ...line, coating: { role } };
  });
}
