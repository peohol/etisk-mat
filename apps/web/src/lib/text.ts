/** Gjør første tegn til liten bokstav (for ingredienslister: «Gulrot» → «gulrot»). */
export function lowerFirst(text: string): string {
  if (text.length === 0) return text;
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/** Navn på én linje med stor forbokstav først: «Stor bolle», «Visp» → «Stor bolle, visp». */
export function commaList(names: readonly string[]): string {
  const text = names.map(lowerFirst).join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const NORWEGIAN_LIST = new Intl.ListFormat("nb-NO", { style: "long", type: "conjunction" });

/** Navneliste på bokmål med små forbokstaver: «Yoghurt», «Agurk» → «yoghurt og agurk». */
export function ingredientNameList(names: readonly string[]): string {
  return NORWEGIAN_LIST.format(names.map(lowerFirst));
}
