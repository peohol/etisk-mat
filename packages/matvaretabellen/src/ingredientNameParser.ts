/**
 * Trekker et rent ingrediensnavn ut av en rå oppskriftslinje (ADR 0076), f.eks.
 * «800 g poteter» → «poteter», «2 ss olivenolje» → «olivenolje», «20 g hvitløk, finhakket»
 * → «hvitløk». REN logikk, ingen nettverk.
 *
 * Best-effort: målet er å gi `bestAutoMatch` et rimelig navn for de enkle linjene. Vi gjør IKKE
 * norsk entallsnormalisering – det er for risikabelt (et blunt «-er»-strip gjør «sukker» → «sukk»,
 * «pepper» → «pepp»). Flertallsformer som ikke matcher entydig faller heller trygt gjennom til
 * kanonisering/review (matcheren nekter å gjette), og de fleste flertalls-ingrediensene er uansett
 * variant-tvetydige (potet = høst/tidlig/lagring) som SKAL til review.
 */

/** Måleenheter + vanlige mengdeord som skal strippes fra starten av en linje. */
const UNIT_WORDS = new Set([
  "g",
  "gram",
  "kg",
  "mg",
  "hg",
  "ml",
  "cl",
  "dl",
  "l",
  "liter",
  "ts",
  "tsk",
  "ss",
  "spiseskje",
  "teskje",
  "stk",
  "stykk",
  "stykker",
  "boks",
  "bokser",
  "pakke",
  "pakker",
  "pose",
  "poser",
  "kopp",
  "kopper",
  "glass",
  "fedd",
  "never",
  "klype",
  "klyper",
  "dråpe",
  "dråper",
  "skive",
  "skiver",
  "bunt",
  "bunter",
  "kvast",
  "neve",
  "porsjon",
  "porsjoner",
  "del",
  "deler",
]);

/** Mengdetokens: rene tall, desimaltall (1,5 / 1.5), brøk (1/2), unicode-brøk, intervaller (2-3). */
const QUANTITY_TOKEN = /^[0-9]+([.,][0-9]+)?(-[0-9]+([.,][0-9]+)?)?$|^[0-9]+\/[0-9]+$|^[¼½¾⅓⅔⅛]+$/;

/** Etterstilte doseringsfraser som ikke er del av navnet. */
const TRAILING_DOSE = /\b(etter\s+(smak|behov|ønske)|til\s+(servering|pynt|steking))\b.*$/;

/**
 * Renser én oppskriftslinje til et navn, eller `undefined` hvis det ikke blir noe brukbart igjen.
 * Strategien: fjern parenteser, strip ledende mengde-/enhetstokens, kutt etterstilt notat (etter
 * komma) og doseringsfraser. Navnet beholdes som det står (ingen entallsnormalisering).
 */
export function parseIngredientName(sourceLine: string): string | undefined {
  let text = sourceLine.toLowerCase().normalize("NFC").trim();
  if (text.length === 0) return undefined;

  // Fjern parentes-innhold, f.eks. «(400 g)», «(ca. 2 stk)».
  text = text.replace(/\([^)]*\)/g, " ");
  // Kutt etterstilt notat etter komma («hvitløk, finhakket» → «hvitløk») og doseringsfraser.
  text = text.split(",")[0] ?? text;
  text = text.replace(TRAILING_DOSE, " ");

  // Strip ledende mengde-/enhetstokens (gjentatt, f.eks. «2 ss», «1 1/2 dl»).
  const tokens = text.split(/\s+/).filter(Boolean);
  let i = 0;
  while (i < tokens.length) {
    const token = tokens[i]!;
    if (QUANTITY_TOKEN.test(token) || UNIT_WORDS.has(token) || token === "ca." || token === "ca") {
      i += 1;
      continue;
    }
    break;
  }
  const name = tokens.slice(i).join(" ").trim();
  return name.length > 0 ? name : undefined;
}
