import { z } from "zod";

/**
 * Smør og olje til steking i panne eller på brød når kilden ikke oppgir mengden (ADR 0184 pkt. 13, #728).
 * Når en avgjort regel gir lov (`cooking_fat_estimate`), sier agenten hva fettet brukes til og hvilke
 * linjer det brukes på, og koden regner ut mengden. Aldri fra en LLM (prinsipp 9). Rene funksjoner.
 */

/** Hva fettet på linjen brukes til. Frityr er ikke med: det har egen regel (`fryingOilUptake`). */
export const CookingFatUse = z.enum(["pan_frying", "scrambled_eggs", "bread_spread"]);
export type CookingFatUse = z.infer<typeof CookingFatUse>;
export type FryingFatUse = Exclude<CookingFatUse, "bread_spread">;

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
