import { statesMassOrVolume } from "./quantityCrossCheck";
import type { RecipeIngredient } from "./recipe";
import type { ServingPortion } from "./standardPortion";

/**
 * Vekten av én hel kyllingfilet når kilden bare oppgir antallet (#957, ADR 0184 pkt. 19). Repo-eier valgte
 * Matvaretabellens mål «porsjon» for rå kyllingfilet uten skinn (195 g). Koden leser tallet av matvareraden.
 * Rene funksjoner.
 */

/** Fileten slik kildene skriver den, med ord som kan følge rett etter uten å gjøre den til en bit. */
const FILLET =
  /(?<!\p{L})(?:(?:breasts?|fill?ets?)(?:[\s-]+(?:half|halves|fill?ets?))*|kylling(?:bryst)?filet(?:er|ene?)?|brystfilet(?:er|ene?)?|filet(?:er|ene?)?)(?!\p{L})/iu;
/** Ordet rett etter sier at antallet teller biter av fileten («4 chicken breast strips»). */
const PART_AFTER =
  /^[\s-]*(?:strips?|tenders?|tenderloins?|pieces?|chunks?|cubes?|slices?|cutlets?|bites?|biter?|strimler?|stykker?|skiver?|terninger?)(?!\p{L})/iu;
/** Ord foran fileten som betyr at den ikke er en vanlig, hel kyllingfilet uten skinn og bein. */
const OTHER_BEFORE =
  /(?<!\p{L})(?:small|little|mini|baby|thin|tiny|små|liten|lita|lite|tynne?|inner|halv(?:t|e|erte?)?|half|halves|halved|double|dobb?elt?|doble|thighs?|legs?|kyllinglår|lår|turkey|duck|goose|kalkun|ande|gås|bone[\s-]in|skin[\s-]on|strips?|pieces?|biter?|strimler?|skiver?)(?!\p{L})/iu;
/** Det samme når det står i resten av linjen («filet av kyllinglår»). */
const OTHER_ANYWHERE =
  /bone[\s-]in|skin[\s-]on|with (?:the )?(?:skin|bone)|med (?:skinn|bein|ben)(?!\p{L})|(?<!\p{L})(?:av|from|of) (?:the )?(?:\p{L}+ )?(?:\p{L}*lår|thighs?|legs?)(?!\p{L})/iu;
/** På amerikansk er en «whole chicken breast» ofte begge filetene. */
const DOUBLE_BREAST = /(?<!\p{L})whole(?!\p{L})(?!.*(?:half|halves|fill?ets?)(?!\p{L}))/iu;

function countsWholeFillets(sourceLine: string): boolean {
  const match = FILLET.exec(sourceLine);
  if (!match) return false;
  const before = sourceLine.slice(0, match.index);
  const after = sourceLine.slice(match.index + match[0].length);
  return !(
    OTHER_BEFORE.test(before) ||
    PART_AFTER.test(after) ||
    OTHER_ANYWHERE.test(sourceLine) ||
    DOUBLE_BREAST.test(before + match[0])
  );
}

/**
 * Teller linjen hele kyllingfileter? Kildens ord avgjør: små stykker, strimler, biter og filet av andre fugler
 * er noe annet. At fileten deles etterpå («thinly sliced»), endrer ikke hva som telles.
 */
export function countsWholeChickenFillets(
  line: Pick<RecipeIngredient, "sourceLines"> & {
    displayUnit?: string | null;
    countedUnit?: string | null;
  },
): boolean {
  const { sourceLines = [], displayUnit, countedUnit } = line;
  if (displayUnit !== "stk" || (countedUnit && !/filet/iu.test(countedUnit))) return false;
  return sourceLines.length > 0 && sourceLines.every(countsWholeFillets);
}

/** Matvaretabellens mål for én rå kyllingfilet, når ingrediensens egen matvare er det. */
export function chickenFilletPortion(
  portion: ServingPortion | undefined,
): ServingPortion | undefined {
  return portion && /^kylling, filet,.*(?<!\p{L})rå(?!\p{L})/iu.test(portion.foodName)
    ? portion
    : undefined;
}

/** Notatet leseren ser: antallet er kildens, og bare vekten er anslått. */
export function chickenFilletNote(gramsPerFillet: number, existingNote?: string | null): string {
  const own = `anslått vekt, ${gramsPerFillet} g per filet`;
  return existingNote ? `${own}; ${existingNote}` : own;
}

/** Er vekten på linjen nøyaktig den regelen gir, og ikke kildens egen eller et annet anslag? */
export function hasChickenFilletWeight(
  line: RecipeIngredient,
  portion: ServingPortion | undefined,
): boolean {
  const fillet = chickenFilletPortion(portion);
  return (
    fillet !== undefined &&
    line.displayQuantity != null &&
    countsWholeChickenFillets(line) &&
    !(line.sourceLines ?? []).some(statesMassOrVolume) &&
    line.canonicalUnit === "g" &&
    line.canonicalQuantity === line.displayQuantity * fillet.grams &&
    (line.note ?? "").startsWith(chickenFilletNote(fillet.grams))
  );
}
