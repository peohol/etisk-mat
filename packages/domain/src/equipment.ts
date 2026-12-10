/**
 * Utstyrslaget (ADR 0154, produksjonsklargjøring Fase 3): et kuratert, kanonisk vokabular for
 * kjøkkenutstyr + ren kanonisering av de frie utstyrsstrengene agentene produserer.
 *
 * Bakgrunn: utstyr har vært frie strenger unionert fra stegene (`deriveRecipeEquipment`), og
 * review-detektoren sammenlignet dem naivt mot stegteksten. Ekte kjøringer ga to feilklasser:
 *   1. FALSKE «ubrukt utstyr»-varsler for standardredskap (kniv, skjærefjøl, kjøkkenvekt, måleskjeer)
 *      som prompt-reglene R10/R11 BEVISST holder ute av trinnteksten – de er implisert av handlingene
 *      («hakk», «vei opp»), ikke navngitt.
 *   2. Ingen deteksjon i MOTSATT retning: utstyr som brukes i et trinn («stek i panne») men mangler på
 *      utstyrslista (brudd på R8-kompletthet) ble aldri flagget.
 *
 * Vokabularet gir hver utstyrstype: stabile stammer for navne-/tekstmatching (bøyningstolerant),
 * et valgfritt handlingsmønster som gjør redskapet LEGITIMT uten tekstomtale (R10), og et
 * `requireListed`-flagg for kjernekokekar/-beholdere der tekstomtale uten listeoppføring er et
 * kompletthetsbrudd. Ren logikk – ingen I/O. Matching skjer på norsk bokmål med æ/ø/å intakt
 * (utstyrsnavn kommer fra agent-/admin-tekst, ikke fra ASCII-slugger).
 */

export type CanonicalEquipmentKind = "container" | "cookware" | "tool" | "appliance";

export interface CanonicalEquipment {
  /** Stabil nøkkel, f.eks. «bolle». */
  id: string;
  /** Visningsnavn på bokmål. */
  label: string;
  kind: CanonicalEquipmentKind;
  /**
   * Grunnform-stammer som identifiserer utstyret i et navn eller en stegtekst. Matching er
   * bøyningstolerant (valgfri norsk endelse) og krever ordgrense foran/bak (unicode-bevisst), så
   * «panne» treffer «pannen» men ikke «langpanne».
   */
  stems: readonly string[];
  /**
   * Handlinger i stegteksten som impliserer redskapet uten at det navngis (R10/R11): «hakk» →
   * kniv + skjærefjøl, «vei» → kjøkkenvekt. Testes mot hele stegteksten (små bokstaver).
   */
  impliedByActions?: RegExp;
  /**
   * Kjerneutstyr der omtale i et tilberedingstrinn KREVER en oppføring på utstyrslista (R8):
   * mangler den, er det et kompletthetsbrudd (`missing_equipment`, blocker). Holdes til presise,
   * entydige substantiv (kokekar, beholdere, ovn) for å unngå falske positive.
   */
  requireListed?: boolean;
}

/**
 * Valgfrie norske bøyningsendelser (utvidet variant av NORWEGIAN_INFLECTION_SUFFIX med «n»/«ne»,
 * som trengs for e-stammer: kjele→kjelen, bolle→bollene). Unicode-ordgrenser (æ/ø/å-trygt).
 */
const INFLECTION = "(?:ene|ane|ne|en|et|er|ar|e|a|n|r)?";

/** Ordgrense-bevisst (unicode) mønster for én stamme-liste, bøyningstolerant. */
function stemPattern(stems: readonly string[]): RegExp {
  const alternatives = stems
    .map((stem) => stem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .sort((a, b) => b.length - a.length)
    .join("|");
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives})${INFLECTION}(?![\\p{L}\\p{N}])`, "iu");
}

/** Kuttehandlinger → kniv + skjærefjøl (R10). */
const CUTTING_ACTIONS =
  /(?<![\p{L}])(hakk|finhakk|grovhakk|kutt|skjær|del|snitt|skiv|tern|strimle)/iu;
/** Røre-/blandehandlinger → sleiv/slikkepott. */
const STIRRING_ACTIONS = /(?<![\p{L}])(rør|bland|vend)/iu;
/**
 * «Mål opp …»-fraser UTEN eksplisitt tall rett etter impliserer et måleredskap (Fase B-funn 2):
 * mengden ligger da i `ingredientRefs`, ikke i trinnteksten. Står det et tall etter («mål opp
 * 200 g» / «mål opp 2 dl»), avgjør enhets-grenene i stedet HVILKET redskap som impliseres – da
 * skal ikke frasen alene dekke f.eks. et målebeger ved ren veiing. Tolererer presens/preteritum
 * («måler/målte opp»).
 */
const MEASURE_UP_PHRASE = String.raw`(?<![\p{L}])mål(?:e|er|te)?\s+opp(?!\s*\d)(?![\p{L}])`;

/**
 * Det kuraterte utstyrsvokabularet. Bevisst avgrenset til det R10 nevner + det som faktisk har
 * dukket opp i pipeline-kjøringer; nye typer legges til ved dokumenterte behov. Rekkefølgen er
 * uvesentlig – kanonisering velger lengste matchende stamme på tvers av oppføringene.
 */
export const EQUIPMENT_VOCABULARY: readonly CanonicalEquipment[] = [
  { id: "kniv", label: "kniv", kind: "tool", stems: ["kniv"], impliedByActions: CUTTING_ACTIONS },
  {
    id: "skjaerefjol",
    label: "skjærefjøl",
    kind: "tool",
    stems: ["skjærefjøl", "skjærebrett", "fjøl"],
    impliedByActions: CUTTING_ACTIONS,
  },
  {
    id: "kjele",
    label: "kjele",
    kind: "cookware",
    stems: ["kjele", "kasserolle"],
    impliedByActions: /(?<![\p{L}])kok/iu,
    requireListed: true,
  },
  {
    id: "gryte",
    label: "gryte",
    kind: "cookware",
    stems: ["gryte"],
    impliedByActions: /(?<![\p{L}])kok/iu,
    requireListed: true,
  },
  {
    id: "stekepanne",
    label: "stekepanne",
    kind: "cookware",
    stems: ["stekepanne", "panne"],
    impliedByActions: /(?<![\p{L}])stek/iu,
    requireListed: true,
  },
  { id: "wok", label: "wok", kind: "cookware", stems: ["wok"], requireListed: true },
  {
    id: "stekebrett",
    label: "stekebrett",
    kind: "cookware",
    stems: ["stekebrett", "bakebrett"],
    requireListed: true,
  },
  {
    id: "langpanne",
    label: "langpanne",
    kind: "cookware",
    stems: ["langpanne"],
    requireListed: true,
  },
  {
    id: "ildfast-form",
    label: "ildfast form",
    kind: "cookware",
    stems: ["ildfast form", "ildfastform"],
    requireListed: true,
  },
  { id: "bolle", label: "bolle", kind: "container", stems: ["bolle"], requireListed: true },
  {
    id: "skal",
    label: "skål",
    kind: "container",
    stems: ["skål", "småskål"],
    requireListed: true,
  },
  {
    id: "malebeger",
    label: "målebeger",
    kind: "container",
    stems: ["målebeger", "målebegre", "litermål"],
    // Volumtall i teksten ELLER en tallfri «mål opp»-frase (se MEASURE_UP_PHRASE).
    impliedByActions: new RegExp(
      String.raw`(?<![\p{L}\p{N}])\d+(?:[.,]\d+)?\s*(?:dl|ml|cl|liter)(?![\p{L}])|` +
        MEASURE_UP_PHRASE,
      "iu",
    ),
  },
  {
    id: "maleskjeer",
    label: "måleskjeer",
    kind: "tool",
    stems: ["måleskje"],
    // Skjemåltall i teksten ELLER en tallfri «mål opp»-frase (se MEASURE_UP_PHRASE). Merk:
    // måleskjeer er et standard håndredskap (tool + impliedByActions uten requireListed) og flagges
    // i dag ALDRI som ubrukt av detektoren – frasen her er belte-og-bukser som holder vokabularets
    // semantikk riktig hvis den skjermingen senere snevres inn.
    impliedByActions: new RegExp(
      String.raw`(?<![\p{L}\p{N}])\d+(?:[.,]\d+)?\s*(?:ts|ss|teskje|spiseskje)(?![\p{L}])|` +
        MEASURE_UP_PHRASE,
      "iu",
    ),
  },
  {
    id: "kjokkenvekt",
    label: "kjøkkenvekt",
    kind: "tool",
    stems: ["kjøkkenvekt", "vekt"],
    impliedByActions:
      /(?<![\p{L}])(vei)(?![\p{L}])|(?<![\p{L}\p{N}])\d+(?:[.,]\d+)?\s*(?:g|gram|kg)(?![\p{L}])/iu,
  },
  {
    id: "dorslag",
    label: "dørslag",
    kind: "tool",
    stems: ["dørslag"],
    impliedByActions: /(?<![\p{L}])(skyll|avrenn|hell av|slå av vannet|la .{0,20}renne av)/iu,
    requireListed: true,
  },
  { id: "sil", label: "sil", kind: "tool", stems: ["sil"], impliedByActions: /(?<![\p{L}])sil/iu },
  {
    id: "rivjern",
    label: "rivjern",
    kind: "tool",
    stems: ["rivjern"],
    impliedByActions: /(?<![\p{L}])riv/iu,
  },
  {
    id: "visp",
    label: "visp",
    kind: "tool",
    stems: ["visp"],
    impliedByActions: /(?<![\p{L}])visp/iu,
  },
  {
    id: "sleiv",
    label: "sleiv",
    kind: "tool",
    stems: ["sleiv"],
    impliedByActions: STIRRING_ACTIONS,
  },
  {
    id: "slikkepott",
    label: "slikkepott",
    kind: "tool",
    stems: ["slikkepott"],
    impliedByActions: STIRRING_ACTIONS,
  },
  {
    id: "stekespade",
    label: "stekespade",
    kind: "tool",
    stems: ["stekespade", "spade"],
    impliedByActions: /(?<![\p{L}])(stek|vend)/iu,
  },
  {
    id: "stamper",
    label: "stamper",
    kind: "tool",
    stems: ["stamper", "potetstapper", "stapper"],
    impliedByActions: /(?<![\p{L}])mos/iu,
  },
  {
    id: "ovn",
    label: "ovn",
    kind: "appliance",
    stems: ["stekeovn", "ovn"],
    impliedByActions: /(?<![\p{L}])(forvarm|grader|°)/iu,
    requireListed: true,
  },
  {
    id: "blender",
    label: "blender",
    kind: "appliance",
    stems: ["blender", "stavmikser", "foodprosessor", "kjøkkenmaskin", "hurtigmikser"],
    requireListed: true,
  },
  {
    // Spesialutstyr: bruken er IKKE implisitt (ingen `impliedByActions`), så den MÅ omtales i et
    // trinn og stå på lista (R8/R11). Uten mandolin gjøres finsnitting for hånd, så den skal ikke
    // antas stilltiende.
    id: "mandolin",
    label: "mandolin",
    kind: "appliance",
    stems: ["mandolin", "mandolinjern"],
    requireListed: true,
  },
  {
    id: "kjevle",
    label: "kjevle",
    kind: "tool",
    stems: ["kjevle"],
    impliedByActions: /(?<![\p{L}])kjevl/iu,
  },
  {
    id: "serveringsfat",
    label: "serveringsfat",
    kind: "container",
    stems: ["serveringsfat", "fat"],
    impliedByActions: /(?<![\p{L}])server/iu,
  },
  { id: "tallerken", label: "tallerken", kind: "container", stems: ["tallerken"] },
  { id: "glass", label: "glass", kind: "container", stems: ["glass"] },
  { id: "boks", label: "boks", kind: "container", stems: ["boks"] },
  { id: "bakepapir", label: "bakepapir", kind: "tool", stems: ["bakepapir"] },
  {
    id: "folie",
    label: "aluminiumsfolie",
    kind: "tool",
    stems: ["aluminiumsfolie", "folie"],
  },
  {
    id: "skreller",
    label: "potetskreller",
    kind: "tool",
    stems: ["potetskreller", "skreller"],
    impliedByActions: /(?<![\p{L}])skrell/iu,
  },
  {
    id: "hvitlokspresse",
    label: "hvitløkspresse",
    kind: "tool",
    stems: ["hvitløkspresse"],
    impliedByActions: /(?<![\p{L}])press/iu,
  },
  { id: "ose", label: "øse", kind: "tool", stems: ["øse", "ause", "suppeøse"] },
  { id: "gaffel", label: "gaffel", kind: "tool", stems: ["gaffel"] },
  { id: "lokk", label: "lokk", kind: "tool", stems: ["lokk"] },
  {
    id: "steketermometer",
    label: "steketermometer",
    kind: "tool",
    stems: ["steketermometer", "termometer"],
  },
];

/** Forhåndskompilerte tekstmønstre per vokabular-oppføring (navne-/stegtekst-matching). */
const VOCABULARY_PATTERNS: readonly { entry: CanonicalEquipment; pattern: RegExp }[] =
  EQUIPMENT_VOCABULARY.map((entry) => ({ entry, pattern: stemPattern(entry.stems) }));

/** Formåls-/koblingsledd i frie utstyrsnavn («bolle til hakket løk», «tallerken med papir»). */
const PURPOSE_SPLIT = /\s+(?:til|med|for)\s+/u;

/**
 * Normaliserer et fritt utstyrsnavn til selve GJENSTANDS-frasen: små bokstaver, parenteser og
 * formålshale («… til krydder») fjernet, ledende antall/størrelse strippet («2 små skåler» → «skåler»).
 */
export function equipmentHeadPhrase(name: string): string {
  let phrase = name
    .toLowerCase()
    .normalize("NFC")
    .replace(/\([^)]*\)/gu, " ");
  phrase = phrase.split(PURPOSE_SPLIT)[0] ?? phrase;
  const tokens = phrase.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const SKIP = new Set([
    "en",
    "et",
    "ei",
    "to",
    "tre",
    "fire",
    "fem",
    "seks",
    "par",
    "noen",
    "stk",
    "stor",
    "store",
    "liten",
    "lita",
    "lite",
    "små",
    "middels",
    "romslig",
    "dyp",
    "dype",
    "vid",
    "vide",
  ]);
  let start = 0;
  while (start < tokens.length && (SKIP.has(tokens[start]!) || /^\d+$/u.test(tokens[start]!))) {
    start += 1;
  }
  return tokens.slice(start).join(" ");
}

/**
 * Kanoniserer et fritt utstyrsnavn mot vokabularet: «1 stor bolle til gulrøtter» → `bolle`,
 * «kjelen» → `kjele`, «3 småskåler til krydder» → `skål`. Lengste matchende stamme vinner
 * («måleskjeer» → måleskjeer, ikke skje). `undefined` for ukjente navn (beholdes som fri streng).
 */
export function canonicalizeEquipmentName(name: string): CanonicalEquipment | undefined {
  const phrase = equipmentHeadPhrase(name);
  if (phrase.length === 0) return undefined;
  let best: { entry: CanonicalEquipment; stemLength: number } | undefined;
  for (const { entry, pattern } of VOCABULARY_PATTERNS) {
    const match = phrase.match(pattern);
    if (!match) continue;
    const stemLength = match[0].length;
    if (best === undefined || stemLength > best.stemLength) {
      best = { entry, stemLength };
    }
  }
  return best?.entry;
}

/**
 * Vokabular-oppføringer hvis stammer omtales i teksten (unicode-ordgrense, bøyningstolerant).
 * Brukes av review-detektoren til å finne utstyr som BRUKES i tilberedingstrinn.
 */
export function equipmentMentionedInText(text: string): CanonicalEquipment[] {
  const normalized = text.toLowerCase().normalize("NFC");
  return VOCABULARY_PATTERNS.filter(({ pattern }) => pattern.test(normalized)).map(
    ({ entry }) => entry,
  );
}

/** Tester om ETT vokabular-utstyr omtales i teksten (ordgrense, bøyningstolerant). */
export function isEquipmentMentioned(entry: CanonicalEquipment, text: string): boolean {
  const compiled = VOCABULARY_PATTERNS.find((candidate) => candidate.entry.id === entry.id);
  return compiled !== undefined && compiled.pattern.test(text.toLowerCase().normalize("NFC"));
}
