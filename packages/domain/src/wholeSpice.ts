import { foldDiacritics, norwegianStemPattern } from "./common";

/**
 * Hele krydder som telles i stykk og tas ut før servering (ADR 0190 pkt. 8, regel 4ea97974): laurbærblad,
 * kanelstang, stjerneanis o.l. Bare disse kan slippe gramvekt etter regelen. Ferske urter (basilikum,
 * dill …) spises og skal alltid ha vekt, selv om de står i samme kategori. Stammene er foldet (a-z) og
 * bøyningstolerante, så nye ingredienser med samme navn fanges uten kodeendring.
 */
const WHOLE_SPICE_STEMS = [
  "laurbaer",
  "laurbaerblad",
  "kanelstang",
  "kanelstenger",
  "stjerneanis",
  "nellik",
  "nellikspiker",
  "kardemommekapsel",
  "kardemommekapsler",
  "enebaer",
  "allehande",
  "vaniljestang",
  "vaniljestenger",
  "sitrongress",
  "kaffirlimeblad",
  "limeblad",
].join("|");

const WHOLE_SPICE_PATTERN = norwegianStemPattern(WHOLE_SPICE_STEMS);

/** Er ingrediensen et helt krydder som tas ut før servering? Leses av navnet (og slug som reserve). */
export function isWholeSpiceRemovedBeforeServing(
  ...names: Array<string | null | undefined>
): boolean {
  return names.some(
    (name) =>
      !!name && WHOLE_SPICE_PATTERN.test(foldDiacritics(name.toLowerCase()).replace(/-/g, " ")),
  );
}
