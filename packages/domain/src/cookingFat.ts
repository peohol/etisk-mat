import { z } from "zod";
import type { ClarificationGrant } from "./agentClarification";

/**
 * Smør og olje til steking i panne eller på brød når kilden ikke oppgir mengden (ADR 0184 pkt. 13 og 16).
 * Når en avgjort regel gir lov (`cookingFatGrant`), sier agenten hva fettet brukes til og hvilke
 * linjer det brukes på, og koden regner ut mengden. Aldri fra en LLM (prinsipp 9). Rene funksjoner.
 */

/** Hva fettet på linjen brukes til. Frityr er ikke med: det har egen regel (`fryingOilUptake`). */
export const CookingFatUse = z.enum([
  "pan_frying",
  "scrambled_eggs",
  "bread_spread",
  "bread_drizzle",
]);
export type CookingFatUse = z.infer<typeof CookingFatUse>;
export type FryingFatUse = Exclude<CookingFatUse, "bread_spread" | "bread_drizzle">;

/** Tillatelsen en avgjort regel må gi for bruken. Olje over brød har egen regel, for alle oljer. */
export function cookingFatGrant(
  use: CookingFatUse,
): Extract<ClarificationGrant, "cooking_fat_estimate" | "bread_oil_estimate"> {
  return use === "bread_drizzle" ? "bread_oil_estimate" : "cooking_fat_estimate";
}

/** Gram fett maten tar opp per 100 g mat som stekes, slik repo-eier avgjorde 26.12.2026. */
export const FAT_UPTAKE_PER_100_G: Readonly<Record<FryingFatUse, number>> = {
  pan_frying: 3,
  scrambled_eggs: 10,
};

/** Kilden bak tallene, ordrett i forslaget, så kontrolløren kan etterprøve dem. */
export const FAT_UPTAKE_CITATION: Readonly<Record<FryingFatUse, string>> = {
  pan_frying:
    "Matvaretabellen, «stekt i fett» mot «stekt uten fett», justert for vanntap med proteininnholdet: omelett (02.006/02.007) 3,3 g, pannekaker (05.514/05.515) 2,9 g og kyllingfilet (03.242/03.481) 2,9 g fett per 100 g",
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

/** Er mengden på linjen et anslag? Da sier notatet det, og mengden vises med «ca.». */
export function hasEstimatedQuantityNote(line: { note?: string | null | undefined }): boolean {
  return line.note?.startsWith(ESTIMATED_NOTE) ?? false;
}
