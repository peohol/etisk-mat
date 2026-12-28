import { animalOriginOf, type Ingredient } from "@etisk-mat/domain";
import {
  BORROWED_WELFARE,
  type BorrowedWelfare,
  type WelfareLenderGroup,
} from "./sourceAnimalWelfare";
import { calorieWeightedWelfare, type WelfarePolicy } from "./welfarePolicy";
import { SCORE_FLOOR } from "./recipeAggregateCommon";

/**
 * Hva en rett gjør med animalske ingredienser som mangler velferdsdata (#756, vedtatt av repo-eier): utslaget
 * måles ved å late som de har lavest mulig velferd. Er det lite, regnes retten uten dem. Ellers låner de en
 * middels skår fra lignende dyr. Verste fall er bare en måling og blir aldri en skår, et flagg eller et veto.
 */

/** En linje med kjente kalorier. `welfare` er 100 for planter og undefined når data mangler. */
export interface WelfareCaloriePart {
  ingredient: Ingredient;
  calories: number;
  welfare: number | undefined;
}

export interface WelfareLoan extends BorrowedWelfare {
  ingredientIds: string[];
  names: string[];
}

interface WelfareGapBase {
  /** Ingrediensene som mangler velferdsdata, i oppskriftens rekkefølge. */
  ingredientIds: string[];
  names: string[];
  /** Hvor mye hver skår faller i verste fall (andel av skåren uten dem). Tom når alt mangler data. */
  worstCaseDrop: Partial<Record<"welfare" | "ethics", number>>;
  /** Hvordan utslaget ble målt, for forklaringen av skåren. */
  caveats: string[];
}
export type WelfareGapResolution =
  | (WelfareGapBase & { step: "excluded" })
  | (WelfareGapBase & { step: "borrowed"; loans: WelfareLoan[] });

const listNb = new Intl.ListFormat("nb", { type: "conjunction" });

function lenderGroupOf(ingredient: Ingredient): WelfareLenderGroup {
  return animalOriginOf(ingredient) === "vegetarian" ? "egg_dairy" : "meat";
}

function relativeDrop(without: number, worst: number): number {
  return without <= 0 ? 0 : (without - worst) / without;
}

/** Velger trinnet for ingrediensene uten velferdsdata, eller undefined når ingen mangler. Ren funksjon. */
export function resolveWelfareGap(
  parts: readonly WelfareCaloriePart[],
  options: { policy: WelfarePolicy; ethicsValueOf?: (welfareValue: number) => number },
): WelfareGapResolution | undefined {
  const missing = new Map<string, Ingredient>();
  for (const { ingredient, welfare } of parts) {
    if (welfare === undefined) missing.set(ingredient.id, ingredient);
  }
  if (missing.size === 0) return undefined;

  const { policy, ethicsValueOf } = options;
  const scored = parts.flatMap(({ calories, welfare }) =>
    welfare === undefined ? [] : [{ calories, welfare }],
  );
  const without = calorieWeightedWelfare(scored);
  const worst = calorieWeightedWelfare(
    parts.map(({ calories, welfare }) => ({ calories, welfare: welfare ?? SCORE_FLOOR })),
  );
  const worstCaseDrop: WelfareGapBase["worstCaseDrop"] = {};
  if (without !== undefined && worst !== undefined) {
    worstCaseDrop.welfare = relativeDrop(without, worst);
    if (ethicsValueOf) {
      worstCaseDrop.ethics = relativeDrop(ethicsValueOf(without), ethicsValueOf(worst));
    }
  }
  // Uten et målt utslag (alt mangler data, eller retten har ingen av skårene som avgjør) lånes det.
  const drops = policy.decidingScores.flatMap((score) => worstCaseDrop[score] ?? []);
  const small = drops.length > 0 && drops.every((drop) => drop < policy.maxWorstCaseDrop);

  const ingredients = [...missing.values()];
  const base: WelfareGapBase = {
    ingredientIds: ingredients.map((ingredient) => ingredient.id),
    names: ingredients.map(nameOf),
    worstCaseDrop,
    caveats: [describeMeasurement(worstCaseDrop, policy)],
  };
  if (small) return { ...base, step: "excluded" };

  const byGroup = new Map<WelfareLenderGroup, Ingredient[]>();
  for (const ingredient of ingredients) {
    const group = lenderGroupOf(ingredient);
    byGroup.set(group, [...(byGroup.get(group) ?? []), ingredient]);
  }
  const loans = [...byGroup].map(([group, members]) => ({
    ...BORROWED_WELFARE[group],
    ingredientIds: members.map((ingredient) => ingredient.id),
    names: members.map(nameOf),
  }));
  return {
    ...base,
    step: "borrowed",
    loans,
    caveats: [
      ...base.caveats,
      ...loans.map(
        ({ names, value, animals }) =>
          `Lånt skår for ${listNb.format(names)}: ${value.toFixed(1)}/100, medianen av ${listNb.format(animals)}.`,
      ),
    ],
  };
}

function nameOf(ingredient: Ingredient): string {
  return ingredient.canonicalName.toLocaleLowerCase("nb");
}

function describeMeasurement(drop: WelfareGapBase["worstCaseDrop"], policy: WelfarePolicy): string {
  const measured = [
    ...(drop.welfare === undefined ? [] : [`dyrevelferd ${percent(drop.welfare)}`]),
    ...(drop.ethics === undefined ? [] : [`etikk ${percent(drop.ethics)}`]),
  ];
  if (measured.length === 0) return "Ingen av ingrediensene som teller, har egne velferdsdata.";
  return (
    `Med lavest mulig velferd for ingrediensene som mangler data, faller skåren slik: ` +
    `${measured.join(", ")} (grense ${percent(policy.maxWorstCaseDrop)}).`
  );
}

function percent(share: number): string {
  return `${(share * 100).toFixed(1).replace(".", ",")} %`;
}

/** Merknadene leseren ser under dyrevelferds- og etikkskåren. */
export function welfareGapNotices(gap: WelfareGapResolution): string[] {
  if (gap.step === "excluded") {
    const names = listNb.format(gap.names);
    const subject = names.charAt(0).toLocaleUpperCase("nb") + names.slice(1);
    return [
      `Skåren kan være litt for høy. ${subject} er ikke regnet med, fordi vi mangler data om dyrevelferd.`,
    ];
  }
  return gap.loans.map(
    ({ names, label }) =>
      `Vi mangler data om dyrevelferd for ${listNb.format(names)}. Skåren er lånt fra ${label}.`,
  );
}

/** Merknaden når hele varen teller som animalsk fordi andelen er ukjent (#928). Tom uten slike varer. */
export function unknownAnimalShareNotice(ingredients: readonly Ingredient[]): string[] {
  if (ingredients.length === 0) return [];
  const names = listNb.format(new Set(ingredients.map(nameOf)));
  return [
    `Vi vet ikke hvor stor del av ${names} som er animalsk, så alt teller som animalsk. Skåren kan være for lav.`,
  ];
}
