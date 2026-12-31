import { foldDiacritics } from "./common";
import type { EquipmentCategoryId } from "./equipmentCategory";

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
  /** Kategorien utstyret vises under i alle oppskrifter (`EQUIPMENT_CATEGORIES`). */
  category: EquipmentCategoryId;
  /**
   * Grunnform-stammer som identifiserer utstyret i et navn eller en stegtekst. Matching er
   * bøyningstolerant (valgfri norsk endelse) og krever ordgrense foran/bak (unicode-bevisst), så
   * «panne» treffer «pannen» men ikke «langpanne».
   */
  stems: readonly string[];
  /**
   * Endeledd som bare brukes til å KATEGORISERE navn (`equipmentTypeOf`), aldri til å lete i
   * stegtekst, fordi ordet også er et verb der: «form» i «paiform», men ikke i «form deigen».
   */
  nameEndings?: readonly string[];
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
  /**
   * Finnes i ethvert kjøkken og følger av det man gjør («hakk løken», «kok pastaen»). Slikt utstyr står i den
   * samlede oversikten, men gjentas ikke under hvert steg (`presentSteps`). Alt annet vises der det brukes.
   */
  everyday?: true;
  /**
   * Flertallsformen av `label`, bare for ting en oppskrift kan trenge flere av samtidig. Da teller koden hvor mange
   * stegene tar i bruk («i en bolle», «i en annen bolle»), så oversikten viser riktig antall.
   */
  plural?: string;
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
 * dukket opp i pipeline-kjøringer, pluss vanlig utstyr som trenger en kategori; nye typer legges til
 * ved dokumenterte behov. Rekkefølgen er visningsrekkefølgen innen hver kategori; kanoniseringen
 * bryr seg ikke om den (lengste matchende stamme vinner på tvers av oppføringene).
 */
export const EQUIPMENT_VOCABULARY: readonly CanonicalEquipment[] = [
  {
    id: "kniv",
    everyday: true,
    label: "kniv",
    kind: "tool",
    category: "cutting",
    stems: ["kniv"],
    impliedByActions: CUTTING_ACTIONS,
  },
  {
    id: "skjaerefjol",
    everyday: true,
    label: "skjærefjøl",
    kind: "tool",
    category: "cutting",
    stems: ["skjærefjøl", "skjærebrett", "fjøl"],
    impliedByActions: CUTTING_ACTIONS,
  },
  {
    id: "kjele",
    everyday: true,
    label: "kjele",
    plural: "kjeler",
    kind: "cookware",
    category: "pots",
    stems: ["kjele", "kasserolle"],
    impliedByActions: /(?<![\p{L}])kok/iu,
    requireListed: true,
  },
  {
    id: "gryte",
    everyday: true,
    label: "gryte",
    kind: "cookware",
    category: "pots",
    stems: ["gryte"],
    impliedByActions: /(?<![\p{L}])kok/iu,
    requireListed: true,
  },
  {
    id: "stekepanne",
    everyday: true,
    label: "stekepanne",
    kind: "cookware",
    category: "pots",
    stems: ["stekepanne", "panne"],
    impliedByActions: /(?<![\p{L}])stek/iu,
    requireListed: true,
  },
  {
    id: "wok",
    label: "wok",
    kind: "cookware",
    category: "pots",
    stems: ["wok"],
    requireListed: true,
  },
  {
    id: "stekebrett",
    everyday: true,
    label: "stekebrett",
    kind: "cookware",
    category: "bakeware",
    stems: ["stekebrett", "bakebrett"],
    requireListed: true,
  },
  {
    id: "langpanne",
    label: "langpanne",
    kind: "cookware",
    category: "bakeware",
    stems: ["langpanne"],
    requireListed: true,
  },
  {
    id: "ildfast-form",
    label: "ildfast form",
    kind: "cookware",
    category: "bakeware",
    stems: ["ildfast form", "ildfastform"],
    requireListed: true,
  },
  {
    id: "bolle",
    everyday: true,
    label: "bolle",
    plural: "boller",
    kind: "container",
    category: "bowls",
    stems: ["bolle"],
    requireListed: true,
  },
  {
    id: "skal",
    everyday: true,
    label: "skål",
    plural: "skåler",
    kind: "container",
    category: "bowls",
    stems: ["skål", "småskål"],
    requireListed: true,
  },
  {
    id: "malebeger",
    everyday: true,
    label: "målebeger",
    plural: "målebegre",
    kind: "container",
    category: "measuring",
    stems: ["målebeger", "målebegre", "litermål", "desilitermål", "målekopp"],
    nameEndings: ["beger", "begre"],
    // Volumtall i teksten ELLER en tallfri «mål opp»-frase (se MEASURE_UP_PHRASE).
    impliedByActions: new RegExp(
      String.raw`(?<![\p{L}\p{N}])\d+(?:[.,]\d+)?\s*(?:dl|ml|cl|liter)(?![\p{L}])|` +
        MEASURE_UP_PHRASE,
      "iu",
    ),
  },
  {
    id: "maleskjeer",
    everyday: true,
    label: "måleskjeer",
    kind: "tool",
    category: "measuring",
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
    everyday: true,
    label: "kjøkkenvekt",
    kind: "tool",
    category: "measuring",
    stems: ["kjøkkenvekt", "vekt"],
    impliedByActions:
      /(?<![\p{L}])(vei)(?![\p{L}])|(?<![\p{L}\p{N}])\d+(?:[.,]\d+)?\s*(?:g|gram|kg)(?![\p{L}])/iu,
  },
  {
    id: "dorslag",
    everyday: true,
    label: "dørslag",
    kind: "tool",
    category: "tools",
    stems: ["dørslag"],
    impliedByActions: /(?<![\p{L}])(skyll|avrenn|hell av|slå av vannet|la .{0,20}renne av)/iu,
    requireListed: true,
  },
  {
    id: "sil",
    everyday: true,
    label: "sil",
    kind: "tool",
    category: "tools",
    stems: ["sil"],
    impliedByActions: /(?<![\p{L}])sil/iu,
  },
  {
    id: "rivjern",
    everyday: true,
    label: "rivjern",
    kind: "tool",
    category: "cutting",
    stems: ["rivjern"],
    impliedByActions: /(?<![\p{L}])riv/iu,
  },
  {
    id: "visp",
    everyday: true,
    label: "visp",
    kind: "tool",
    category: "tools",
    stems: ["visp"],
    impliedByActions: /(?<![\p{L}])visp/iu,
  },
  {
    id: "sleiv",
    everyday: true,
    label: "sleiv",
    kind: "tool",
    category: "tools",
    stems: ["sleiv"],
    impliedByActions: STIRRING_ACTIONS,
  },
  {
    id: "slikkepott",
    everyday: true,
    label: "slikkepott",
    kind: "tool",
    category: "tools",
    stems: ["slikkepott"],
    impliedByActions: STIRRING_ACTIONS,
  },
  {
    id: "stekespade",
    everyday: true,
    label: "stekespade",
    kind: "tool",
    category: "tools",
    stems: ["stekespade", "spade"],
    impliedByActions: /(?<![\p{L}])(stek|vend)/iu,
  },
  {
    id: "stamper",
    everyday: true,
    label: "stamper",
    kind: "tool",
    category: "tools",
    stems: ["stamper", "potetstapper", "stapper"],
    impliedByActions: /(?<![\p{L}])mos/iu,
  },
  {
    id: "ovn",
    everyday: true,
    label: "ovn",
    kind: "appliance",
    category: "appliances",
    stems: ["stekeovn", "ovn"],
    impliedByActions: /(?<![\p{L}])(forvarm|grader|°)/iu,
    requireListed: true,
  },
  {
    id: "blender",
    label: "blender",
    kind: "appliance",
    category: "appliances",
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
    category: "cutting",
    stems: ["mandolin", "mandolinjern"],
    requireListed: true,
  },
  {
    id: "kjevle",
    label: "kjevle",
    kind: "tool",
    category: "tools",
    stems: ["kjevle"],
    impliedByActions: /(?<![\p{L}])kjevl/iu,
  },
  {
    id: "serveringsfat",
    everyday: true,
    label: "serveringsfat",
    kind: "container",
    category: "bowls",
    stems: ["serveringsfat", "fat"],
    impliedByActions: /(?<![\p{L}])server/iu,
  },
  {
    id: "tallerken",
    everyday: true,
    label: "tallerken",
    plural: "tallerkener",
    kind: "container",
    category: "bowls",
    stems: ["tallerken"],
  },
  {
    id: "glass",
    everyday: true,
    label: "glass",
    kind: "container",
    category: "bowls",
    stems: ["glass"],
  },
  {
    id: "boks",
    everyday: true,
    label: "boks",
    kind: "container",
    category: "bowls",
    stems: ["boks"],
  },
  { id: "bakepapir", label: "bakepapir", kind: "tool", category: "other", stems: ["bakepapir"] },
  {
    id: "folie",
    label: "aluminiumsfolie",
    kind: "tool",
    category: "other",
    stems: ["aluminiumsfolie", "folie"],
  },
  {
    id: "skreller",
    everyday: true,
    label: "potetskreller",
    kind: "tool",
    category: "cutting",
    stems: ["potetskreller", "skreller"],
    impliedByActions: /(?<![\p{L}])skrell/iu,
  },
  {
    id: "hvitlokspresse",
    everyday: true,
    label: "hvitløkspresse",
    kind: "tool",
    category: "tools",
    stems: ["hvitløkspresse"],
    impliedByActions: /(?<![\p{L}])press/iu,
  },
  {
    id: "ose",
    everyday: true,
    label: "øse",
    kind: "tool",
    category: "tools",
    stems: ["øse", "ause", "suppeøse"],
  },
  {
    id: "gaffel",
    everyday: true,
    label: "gaffel",
    kind: "tool",
    category: "tools",
    stems: ["gaffel", "gafler"],
  },
  { id: "lokk", everyday: true, label: "lokk", kind: "tool", category: "pots", stems: ["lokk"] },
  {
    id: "steketermometer",
    label: "steketermometer",
    kind: "tool",
    category: "measuring",
    stems: ["steketermometer", "termometer"],
  },
  // Utstyr under er bare med for kategoriseringen: ingen krav til liste eller stegtekst.
  {
    id: "saks",
    everyday: true,
    label: "kjøkkensaks",
    kind: "tool",
    category: "cutting",
    stems: ["saks", "kjøkkensaks"],
  },
  {
    id: "ostehovel",
    everyday: true,
    label: "ostehøvel",
    kind: "tool",
    category: "cutting",
    stems: ["ostehøvel", "høvel"],
  },
  {
    id: "skje",
    everyday: true,
    label: "skje",
    kind: "tool",
    category: "tools",
    stems: ["skje", "spiseskje", "teskje", "treskje"],
  },
  {
    id: "presse",
    everyday: true,
    label: "presse",
    kind: "tool",
    category: "tools",
    stems: ["potetpresse", "sitronpresse", "sitruspresse"],
    nameEndings: ["presse"],
  },
  {
    id: "pensel",
    label: "pensel",
    kind: "tool",
    category: "tools",
    stems: ["pensel", "bakepensel"],
  },
  {
    id: "tang",
    label: "tang",
    kind: "tool",
    category: "tools",
    stems: ["tang", "steketang", "grilltang"],
  },
  { id: "morter", label: "morter", kind: "tool", category: "tools", stems: ["morter"] },
  { id: "trakt", label: "trakt", kind: "tool", category: "tools", stems: ["trakt"] },
  {
    id: "deigskrape",
    label: "deigskrape",
    kind: "tool",
    category: "tools",
    stems: ["deigskrape"],
    nameEndings: ["skrape"],
  },
  {
    id: "salatslynge",
    label: "salatslynge",
    kind: "tool",
    category: "tools",
    stems: ["salatslynge"],
  },
  {
    id: "apner",
    everyday: true,
    label: "boksåpner",
    kind: "tool",
    category: "tools",
    stems: ["boksåpner", "flaskeåpner"],
  },
  {
    id: "kvern",
    label: "kvern",
    kind: "tool",
    category: "tools",
    stems: ["pepperkvern", "krydderkvern"],
    nameEndings: ["kvern"],
  },
  {
    id: "gryteklut",
    label: "gryteklut",
    kind: "tool",
    category: "tools",
    stems: ["gryteklut", "grytelapp", "grillvott", "ovnsvott", "grytevott"],
  },
  { id: "spyd", label: "grillspyd", kind: "tool", category: "tools", stems: ["spyd", "grillspyd"] },
  {
    id: "klokke",
    everyday: true,
    label: "stoppeklokke",
    kind: "tool",
    category: "measuring",
    stems: ["stoppeklokke", "eggeklokke"],
  },
  {
    id: "kopp",
    everyday: true,
    label: "kopp",
    kind: "container",
    category: "bowls",
    stems: ["kopp", "krus", "mugge", "kanne"],
  },
  {
    id: "dampinnsats",
    label: "dampinnsats",
    kind: "cookware",
    category: "pots",
    stems: ["dampinnsats", "dampkurv", "trykkoker", "takke"],
  },
  {
    id: "form",
    label: "form",
    plural: "former",
    kind: "cookware",
    category: "bakeware",
    stems: ["brødform", "kakeform", "springform", "paiform", "muffinsform"],
    nameEndings: ["form"],
  },
  {
    id: "rist",
    label: "rist",
    kind: "cookware",
    category: "bakeware",
    stems: ["rist", "stekerist"],
  },
  {
    id: "bakestein",
    label: "bakestein",
    kind: "cookware",
    category: "bakeware",
    stems: ["bakestein", "pizzastein"],
  },
  {
    id: "apparat",
    label: "kjøkkenapparat",
    kind: "appliance",
    category: "appliances",
    stems: [
      "brødrister",
      "vannkoker",
      "riskoker",
      "frityrkoker",
      "airfryer",
      "vaffeljern",
      "håndmikser",
      "elektrisk visp",
      "kaffetrakter",
      "kaffekvern",
      "ismaskin",
      "bakemaskin",
      "grill",
      "kokeplate",
    ],
    nameEndings: ["mikser", "maskin"],
  },
  {
    id: "plastfolie",
    label: "plastfolie",
    kind: "tool",
    category: "other",
    // Noe å dekke bollen med hører sammen med folien, ikke med grytelokkene.
    stems: ["plastfolie", "matfolie", "lokk eller plastfolie"],
  },
  {
    id: "papir",
    label: "kjøkkenpapir",
    kind: "tool",
    category: "other",
    stems: ["kjøkkenpapir", "husholdningspapir", "matpapir"],
  },
  {
    id: "klede",
    label: "klede",
    kind: "tool",
    category: "other",
    stems: ["klede", "osteklede", "kjøkkenhåndkle", "håndkle"],
  },
  { id: "tannpirker", label: "tannpirker", kind: "tool", category: "other", stems: ["tannpirker"] },
  {
    id: "pose",
    label: "pose",
    kind: "container",
    category: "other",
    stems: ["pose", "frysepose", "plastpose"],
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

/** Mønster for navn som ENDER på en stamme, også som siste ledd i et sammensatt ord. */
const NAME_ENDING_PATTERNS: readonly { entry: CanonicalEquipment; pattern: RegExp }[] =
  EQUIPMENT_VOCABULARY.map((entry) => ({
    entry,
    pattern: new RegExp(
      `(?:${[...entry.stems, ...(entry.nameEndings ?? [])].join("|")})${INFLECTION}$`,
      "u",
    ),
  }));

export interface EquipmentType {
  entry: CanonicalEquipment;
  /** Det som står foran typen i et sammensatt navn: «hvitløks» i «hvitløksskål». Tom ellers. */
  compoundPrefix: string;
}

/**
 * Hvilken type utstyr et navn på lista er. Norske utstyrsnavn slutter på typen («eggebolle»,
 * «liten slippbelagt stekepanne»), så navnet slås opp på endelsen; lengste treff vinner («brødrister»
 * er ikke «rist»). «A eller B» følger A. Brukes til visning; review-detektoren bruker den strengere
 * `canonicalizeEquipmentName`, som krever hele ord.
 */
export function equipmentTypeOf(name: string): EquipmentType | undefined {
  const phrase = equipmentHeadPhrase(name);
  const exact = EQUIPMENT_VOCABULARY.find((entry) => entry.stems.includes(phrase));
  if (exact) return { entry: exact, compoundPrefix: "" };
  const first = phrase.split(" eller ")[0] ?? phrase;
  let best: { entry: CanonicalEquipment; index: number } | undefined;
  for (const { entry, pattern } of NAME_ENDING_PATTERNS) {
    const index = first.search(pattern);
    if (index !== -1 && (best === undefined || index < best.index)) best = { entry, index };
  }
  if (!best) return undefined;
  return { entry: best.entry, compoundPrefix: first.slice(0, best.index).split(" ").at(-1) ?? "" };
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

/** Typene en utstyrsliste dekker. «Salatbolle» dekker også «bollen» i teksten. */
export function coveredEquipmentIds(names: readonly string[]): Set<string> {
  return new Set(
    names.flatMap((name) =>
      [canonicalizeEquipmentName(name)?.id, equipmentTypeOf(name)?.entry.id].filter(
        (id) => id !== undefined,
      ),
    ),
  );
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

/**
 * Heuristikk: nevnes utstyret i fremgangsmåten? Matcher hele navnet eller GJENSTANDS-frasens hovedord
 * (formålshale «… til krydder» strippet først – ellers ble «gulrøtter» hovedordet i «bolle til
 * gulrøtter»). Substring (ikke ordgrense): «bolle» skal matche «bollen»/«krydderbollen». For ord
 * utenfor vokabularet prøves i tillegg en enkel entall/flertall-stammetrim (-er/-ene), så
 * «suppeboller» på lista matcher «suppebolle» i steget (Fase B-funn 3).
 */
export function isEquipmentNameInText(equipmentName: string, text: string): boolean {
  const foldedStepsText = foldDiacritics(text.toLowerCase());
  const folded = foldDiacritics(equipmentName.toLowerCase()).trim();
  if (folded.length === 0) return true; // tomt navn – ikke flagg
  if (foldedStepsText.includes(folded)) return true;
  const headPhrase = foldDiacritics(equipmentHeadPhrase(equipmentName));
  const words = headPhrase.split(/[^a-z0-9]+/).filter((word) => word.length >= 3);
  const headNoun = words[words.length - 1];
  if (headNoun === undefined) return false;
  if (foldedStepsText.includes(headNoun)) return true;
  // Entall/flertall-gap: «suppeboller»/«suppebollene» ↔ «suppebolle». Trim kun de to vanlige
  // flertallsendelsene, og krev en stamme på minst 5 tegn: korte stammer kolliderer med verb
  // («former» → «form deigen», «rister» → «rist brødet») og ville skjult ekte ubrukt utstyr;
  // ordene utenfor vokabularet er i praksis sammensetninger og godt lengre.
  for (const suffix of ["ene", "er"]) {
    if (!headNoun.endsWith(suffix)) continue;
    const stem = headNoun.slice(0, -suffix.length);
    if (stem.length >= 5 && foldedStepsText.includes(stem)) return true;
  }
  return false;
}
