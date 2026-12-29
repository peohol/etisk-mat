/**
 * Leser av butikkvarens ingrediensliste og kategori om varen ligger i en væske som ikke spises, og hvor stor
 * del av pakningen som er selve varen (#870, ADR 0191 tillegg). «Champignon 62 %, vann, salt» på 184 g er
 * 114 g sopp. Andelen er produsentens egen og gjelder varen slik den ble lagt i boksen, så den er en
 * tilnærming til avrent vekt.
 */
import type { KassalappProduct } from "./api";

/** Hvor mye av pakningen som er selve varen. `fraction` mangler når produsenten ikke oppgir andelen. */
export interface LiquidPacking {
  fraction?: number;
}

/** Skiller på komma utenfor parenteser. Komma i tall («83,8 %») er ikke et skille. */
function splitIngredients(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const [index, char] of [...text].entries()) {
    if (char === "(" || char === "[") depth += 1;
    if (char === ")" || char === "]") depth = Math.max(0, depth - 1);
    const isDecimal = /\d/.test(text[index + 1] ?? "") && /\d/.test(text[index - 1] ?? "");
    if (char === "," && depth === 0 && !isDecimal) {
      parts.push(current.trim());
      current = "";
    } else current += char;
  }
  return [...parts, current.trim()].filter((part) => part.length > 0);
}

const LIST_HEADING = /^\s*ingredienser\s*:?\s*/iu;
const PERCENT = /(\d+(?:[.,]\d+)?)\s*%/gu;
const WATER = /^(?:vann|vatten|vand|water)(?![\p{L}])/iu;
/**
 * Det som ellers er i en lake: salt, sukker, eddik og tilsetninger. Står det noe annet etter vannet (tomatpuré,
 * fløte, olje, løk), er væsken en saus som spises.
 */
const BRINE = new RegExp(
  `^(?:og\\s+)?(?:${[
    "\\p{L}*\\s?\\p{L}*(?:salt|sukker|eddik|syre)",
    "salt\\p{L}*",
    "(?:surhets|syre)reg\\p{L}*",
    "(?:anti)?oks\\p{L}*",
    "konserver\\p{L}*",
    "stabilis\\p{L}*",
    "fortykn\\p{L}*",
    "søtstoff\\p{L}*",
    "\\p{L}*klorid",
    "(?:naturlig\\s+)?(?:krydder|aroma)\\p{L}*",
    "e\\s?\\d{3}\\p{L}?",
  ].join("|")})(?![\\p{L}])`,
  "iu",
);

/** Andelen i den første ingrediensen, når det bare står ett tall. */
function statedFraction(first: string): number | undefined {
  const percents = [...first.matchAll(PERCENT)].map((match) => Number(match[1]!.replace(",", ".")));
  const [percent] = percents;
  return percents.length === 1 && percent! > 0 && percent! < 100 ? percent! / 100 : undefined;
}

/**
 * Er varen ingrediensen selv i vann eller lake? Ja når listen er varen, så vann, og resten hører til i en lake.
 * Ingredienslisten til kokosmelk ser lik ut, så den må tolkes sammen med navn eller kategori.
 */
export function liquidPackingFromIngredients(
  ingredients: string | null | undefined,
): LiquidPacking | undefined {
  const text = (ingredients ?? "").replace(LIST_HEADING, "").replace(/\*/g, "").trim();
  const [first, second, ...rest] = splitIngredients(text);
  if (!first || !second || WATER.test(first) || !WATER.test(second)) return undefined;
  if (!rest.every((part) => BRINE.test(part))) return undefined;
  const fraction = statedFraction(first);
  return fraction === undefined ? {} : { fraction };
}

/**
 * Ligger varen i en av kategoriene «Hermetisk …»? Hermetiske tomater er unntaket: der er væsken tomatjuice, som er
 * med i oppskriften.
 */
export function isCannedCategory(category: KassalappProduct["category"]): boolean {
  const names = (category ?? []).map(({ name }) => name.trim().toLowerCase());
  return (
    names.some((name) => name.startsWith("hermetisk")) &&
    !names.some((name) => name.includes("tomat"))
  );
}
