/** Gjør første tegn til liten bokstav (for ingredienslister: «Gulrot» → «gulrot»). */
export function lowerFirst(text: string): string {
  if (text.length === 0) return text;
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/** Gjør første tegn til stor bokstav, når navnet står alene på linjen: «smør til steking» → «Smør til steking». */
export function upperFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Navn på én linje med stor forbokstav først: «Stor bolle», «Visp» → «Stor bolle, visp». */
export function commaList(names: readonly string[]): string {
  return upperFirst(names.map(lowerFirst).join(", "));
}

const NORWEGIAN_LIST = new Intl.ListFormat("nb-NO", { style: "long", type: "conjunction" });

/** «ris», «poteter» → «ris og poteter». */
export function wordList(words: readonly string[]): string {
  return NORWEGIAN_LIST.format(words);
}

/** Navneliste på bokmål med små forbokstaver: «Yoghurt», «Agurk» → «yoghurt og agurk». */
export function ingredientNameList(names: readonly string[]): string {
  return wordList(names.map(lowerFirst));
}
