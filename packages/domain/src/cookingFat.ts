import { z } from "zod";
import type { ClarificationGrant } from "./agentClarification";

/**
 * Smør og olje til steking i panne eller ovn, på brød eller over en ferdig rett når kilden ikke oppgir mengden
 * (ADR 0184 pkt. 13, 16, 17 og 18).
 * Når en avgjort regel gir lov (`cookingFatGrant`), sier agenten hva fettet brukes til og hvilke
 * linjer det brukes på, og koden regner ut mengden. Aldri fra en LLM (prinsipp 9). Rene funksjoner.
 */

/** Hva fettet på linjen brukes til. Frityr er ikke med: det har egen regel (`fryingOilUptake`). */
export const CookingFatUse = z.enum([
  "pan_frying",
  "oven_baking",
  "scrambled_eggs",
  "bread_spread",
  "bread_drizzle",
  "dish_drizzle",
]);
export type CookingFatUse = z.infer<typeof CookingFatUse>;
export type FryingFatUse = Extract<CookingFatUse, "pan_frying" | "oven_baking" | "scrambled_eggs">;

/** Tillatelsen en avgjort regel må gi for hver bruk. Steking i ovn, brød og ferdige retter har egne regler. */
const COOKING_FAT_GRANTS = {
  pan_frying: "cooking_fat_estimate",
  oven_baking: "oven_fat_estimate",
  scrambled_eggs: "cooking_fat_estimate",
  bread_spread: "cooking_fat_estimate",
  bread_drizzle: "bread_oil_estimate",
  dish_drizzle: "dish_oil_estimate",
} as const satisfies Record<CookingFatUse, ClarificationGrant>;
export type CookingFatGrant = (typeof COOKING_FAT_GRANTS)[CookingFatUse];

export function cookingFatGrant(use: CookingFatUse): CookingFatGrant {
  return COOKING_FAT_GRANTS[use];
}

/** Fettet mat stekt i panne tar opp. Repo-eier valgte samme tall for ovn 28.12.2026. */
const PAN_FAT_PER_100_G = 3;

/** Gram fett maten tar opp per 100 g mat som stekes, slik repo-eier avgjorde 26. og 28.12.2026. */
export const FAT_UPTAKE_PER_100_G: Readonly<Record<FryingFatUse, number>> = {
  pan_frying: PAN_FAT_PER_100_G,
  oven_baking: PAN_FAT_PER_100_G,
  scrambled_eggs: 10,
};

const PAN_FAT_CITATION =
  "Matvaretabellen, «stekt i fett» mot «stekt uten fett», justert for vanntap med proteininnholdet: omelett (02.006/02.007) 3,3 g, pannekaker (05.514/05.515) 2,9 g og kyllingfilet (03.242/03.481) 2,9 g fett per 100 g";

/** Kilden bak tallene, ordrett i forslaget, så kontrolløren kan etterprøve dem. */
export const FAT_UPTAKE_CITATION: Readonly<Record<FryingFatUse, string>> = {
  pan_frying: PAN_FAT_CITATION,
  oven_baking: `Samme tall som for stekepanne, avgjort av repo-eier. Det er målt i panne og mer usikkert for ovn. ${PAN_FAT_CITATION}`,
  scrambled_eggs:
    "Matvaretabellen, eggerøre stekt i fett mot stekt uten fett (02.008/02.009), justert for vanntap med proteininnholdet: 10 g fett per 100 g",
};

/**
 * Smøret eller oljen i hele gram: fettet maten tar opp, delt på hvor mye av varen som er fett (smør 82 %).
 * `null` når grunnlaget mangler eller mengden blir under et halvt gram.
 */
export function fryingFatGrams(
  use: FryingFatUse,
  friedGrams: number,
  fatPer100Gram: number,
): number | null {
  if (!(friedGrams > 0) || !(fatPer100Gram > 0 && fatPer100Gram <= 100)) return null;
  const absorbedFat = (friedGrams * FAT_UPTAKE_PER_100_G[use]) / 100;
  return Math.round(absorbedFat / (fatPer100Gram / 100)) || null;
}

/** Gram olje per 100 g brød når olje helles over brødet, slik repo-eier avgjorde 26.12.2026 (e0431b1b). */
export const BREAD_OIL_PER_100_G = 8;

/** Kilden bak tallet, ordrett i forslaget, så kontrolløren kan etterprøve det. */
export const BREAD_OIL_CITATION =
  "Matvaretabellen, «Bruschetta, med tomat og basilikum» (05.504: 3,4 g fett, 13,3 g stivelse) mot «Loff, fint brød, kjøpt» (05.060: 3,4 g fett, 44,8 g stivelse): 29,7 g brød og 2,4 g olje per 100 g bruschetta, altså 8 g olje per 100 g brød (6–9 g med andre brød)";

/** Oljen i hele gram når den helles over brød. `null` når brødet mangler vekt eller oljen er under et halvt gram. */
export function breadOilGrams(breadGrams: number): number | null {
  if (!(breadGrams > 0)) return null;
  return Math.round((breadGrams * BREAD_OIL_PER_100_G) / 100) || null;
}

/**
 * Gram olje per porsjon når olje dryppes over en salat eller en annen ferdig rett, slik repo-eier avgjorde
 * 26.12.2026 (92d106c8). Et skjønn, ikke et kildetall: omtrent en teskje.
 */
export const DISH_OIL_GRAMS_PER_SERVING = 5;

/** Grunnlaget for tallet, ordrett i forslaget, så kontrolløren ser at det er et skjønn. */
export const DISH_OIL_BASIS =
  "Avgjort av repo-eier som et skjønn, omtrent en teskje. Ingen godkjent kilde oppgir hvor mye olje som dryppes over en ferdig rett";

/** Sier teksten at noe dryppes, ringles eller drysses over? Bare til å finne riktig regel for olje. */
export function mentionsDrizzling(texts: readonly string[]): boolean {
  return texts.some((text) => /(?<!\p{L})(?:dryss|drypp|ringl|drizzl)/iu.test(text));
}

/** Er varen mykt brød (loff, pitabrød, baguette)? Knekkebrød, flatbrød og brødsmuler er ikke med. */
export function isBread(name: string): boolean {
  return (
    /(?:brød|loff|baguett(?:e|er)?|ciabatta|focaccia|rundstykker?|naan)(?!\p{L})/iu.test(name) &&
    !/(?:knekke|flat)brød/iu.test(name)
  );
}

const ESTIMATED_NOTE = "anslått mengde";

/**
 * Notatet leseren ser på en linje med anslått mengde, foran notatet linjen hadde. `standIn` er den
 * lignende retten tallet er hentet fra, når kilden ikke har denne retten.
 */
export function estimatedQuantityNote(
  existingNote: string | null | undefined,
  standIn?: string,
): string {
  const estimate = standIn ? `${ESTIMATED_NOTE} ut fra ${standIn}` : ESTIMATED_NOTE;
  return existingNote ? `${estimate}; ${existingNote}` : estimate;
}

export const WEIGHED_DRY = "veid tørr";

/** Matvarens navn sier at den er tørr («Ris, polert, langkornet, tørr»), så vekten gjelder før koking. */
const DRY_FOOD_NAME = /(?<!\p{L})tørre?(?!\p{L})/iu;

/**
 * Notatet på en linje med én standardporsjon per person (#770). Kilden oppgir ikke mengden, så leseren skal se
 * at den er et anslag. `foodName` er matvaren porsjonen er hentet fra: er den tørr, sier notatet det, for kokt
 * ris veier omtrent tre ganger så mye (#900). Er vekten lånt fra `foodName` (`borrowed`), sier notatet det
 * (#922). `portion` beskriver porsjonen når den ikke er en vanlig en. Et notat som alt sier dette, står urørt.
 */
export function standardPortionNote(
  existingNote?: string | null,
  foodName = "",
  borrowed = false,
  portion = "én vanlig porsjon",
): string {
  const loan = borrowed ? `vekten er lånt fra «${foodName}»` : "";
  if (existingNote && hasEstimatedQuantityNote({ note: existingNote })) {
    return existingNote.includes(loan) ? existingNote : `${existingNote}; ${loan}`;
  }
  const dry = DRY_FOOD_NAME.test(foodName) ? `, ${WEIGHED_DRY}` : "";
  const estimate =
    `${ESTIMATED_NOTE}${dry} (kilden oppgir ingen), ${portion} per person` + (loan && `, ${loan}`);
  return existingNote ? `${estimate}; ${existingNote}` : estimate;
}

/** Er mengden på linjen et anslag? Da sier notatet det, og mengden vises med «ca.». */
export function hasEstimatedQuantityNote(line: { note?: string | null | undefined }): boolean {
  return line.note?.startsWith(ESTIMATED_NOTE) ?? false;
}

/**
 * Deler notatet på en linje med anslått mengde i det kokken trenger og det som bare forklarer regnestykket. «Rikelig,
 * til steking» er en opplysning om matlagingen. Hvordan mengden er anslått, hører til beregningen, og mengden skal
 * ikke måles opp. `undefined` når mengden ikke er et anslag.
 */
export function splitEstimatedNote(line: {
  note?: string | null | undefined;
}): { basis: string; note?: string } | undefined {
  if (!hasEstimatedQuantityNote(line)) return undefined;
  const [estimate = "", ...rest] = line.note!.split("; ");
  const note = rest.join("; ");
  return {
    basis: estimate.slice(ESTIMATED_NOTE.length).replace(" (kilden oppgir ingen)", "").trimStart(),
    ...(note ? { note } : {}),
  };
}

/**
 * Er anslaget en porsjon noen skal spise (ris og brød til servering), eller bare det maten tar opp av fett? En porsjon
 * sier omtrent hvor mye man trenger. Opptatt fett sier ikke hvor mye som skal i pannen eller frityrgryten.
 */
export const isEstimatedPortion = (line: { note?: string | null | undefined }): boolean =>
  /per person/u.test(splitEstimatedNote(line)?.basis ?? "");

/** Hvordan en anslått porsjon er veid, når det ikke er som den serveres: «ca. 330 g ris, veid tørr». */
export const portionWeighing = (line: { note?: string | null | undefined }): string | undefined =>
  isEstimatedPortion(line) && splitEstimatedNote(line)?.basis.includes(WEIGHED_DRY)
    ? WEIGHED_DRY
    : undefined;
