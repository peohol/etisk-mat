/**
 * Sier ferdighetstegnet noe instruksen ikke alt sier? «Til kakene er gjennomstekt» under «Stek kakene til de er
 * gjennomstekte» er støy. Ren funksjon: ordene i tegnet sammenlignes med ordene i instruksen, uten hensyn til
 * bøyning, sammensetning («skivene» og «brødskivene») og ord som betyr det samme («gylne» og «gyllenbrune»).
 */

/** Ord uten eget innhold i et ferdighetstegn. */
const FILLER = new Set(
  (
    "til og i på av er har skal være blir de den det dem en et ei som når du mens men eller så at alt alle " +
    "begynner begynt å helt ganske godt fint med over rundt under for " +
    "noe noen bare lenger sin sitt sine seg hver hele grader celsius c"
  ).split(" "),
);

/** Ord som sier det samme om når maten er klar. */
const SYNONYMS = [
  "gyllen gylne gyllenbrun gyllenbrunt gyldenbrun",
  "brun brunet lysebrun gyllenbrun",
  "mør myk mykne gjennomkokt ferdigkokt",
  "gjennomstekt ferdigstekt",
  "blank gjennomsiktig",
  "tykk tykne",
  "glatt jevn",
  "kok fosskok",
  "boble putre småkoke",
  "varm gjennomvarm",
  "blande kjøre røre",
];

const words = (text: string): string[] =>
  text
    .toLowerCase()
    .normalize("NFC")
    .match(/\p{L}+/gu) ?? [];

/** Ordet uten vanlige norske endelser. Bare til sammenligning, aldri til visning. */
function stem(word: string): string {
  const trimmed = word.replace(/(?:ende|ene|ane|ede|ete|te|de|ne|en|et|er|ar|e|a|n|r|t)$/u, "");
  const base = trimmed.length >= 3 ? trimmed : word;
  return base.length >= 5 ? base.replace(/[et]$/u, "") : base;
}

const SYNONYM_STEMS = SYNONYMS.map((group) => new Set(group.split(" ").map(stem)));

const sameMeaning = (a: string, b: string): boolean =>
  a === b ||
  // «Skivene» i «brødskivene», «oljen» i «olivenoljen».
  (a.length >= 3 && b.length > a.length + 2 && b.endsWith(a)) ||
  SYNONYM_STEMS.some((group) => group.has(a) && group.has(b));

/**
 * Det som sies OM maten i tegnet: «gylne på begge sider» i «til skivene er gylne på begge sider». Hvilken mat det
 * gjelder, står i steget fra før. Uten et slikt verb («til vannet koker») er alt etter det første ordet med.
 */
function stateWords(cue: string): string[] {
  const all = words(cue);
  const verb = all.findIndex((word) => /^(?:er|har|blir|skal|begynner)$/u.test(word));
  const content = (verb === -1 ? all : all.slice(verb + 1)).filter((word) => !FILLER.has(word));
  return verb === -1 && content.length > 1 ? content.slice(1) : content;
}

/**
 * Det som avgjør når man skal stoppe: tallene med enheten sin («70 °»), nektelser og forbehold («nesten»). Mangler ett av
 * dem i instruksen, sier tegnet noe eget.
 */
const decisive = (text: string): string[] =>
  [
    ...text
      .toLowerCase()
      .normalize("NFC")
      .replace(/(?<=\d)\s*(?:°\s*c?|grader|celsius)(?!\p{L})/gu, "°")
      .matchAll(
        /(?<number>\d+(?:[.,]\d+)?)\s*(?<unit>°|\p{L}{1,3})?|(?<!\p{L})(?:ikke|ingen|uten|aldri|nesten|akkurat|vidt|knapt|litt|lett|delvis|halvveis|fortsatt|fremdeles)(?!\p{L})/gu,
      ),
  ].map(({ 0: all, groups }) =>
    groups?.number ? `${groups.number.replace(",", ".")} ${groups.unit ?? ""}` : all,
  );

export function isRedundantSensoryCue(cue: string, instruction: string): boolean {
  const stated = new Set(decisive(instruction));
  if (decisive(cue).some((value) => !stated.has(value))) return false;
  const said = words(instruction).map(stem);
  return stateWords(cue)
    .map(stem)
    .every((word) => said.some((other) => sameMeaning(word, other)));
}
