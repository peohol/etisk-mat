import { z } from "zod";
import type { DeforestationRisk } from "@etisk-mat/scoring";
import { foldDiacritics, NORWEGIAN_INFLECTION_SUFFIX } from "@etisk-mat/domain";
import type { IngredientCategory } from "@etisk-mat/domain";

/**
 * Foreslår en avskogings-/biodiversitets-risikotier for en ingrediens (ADR 0076). REN logikk –
 * speiler tiltakene i `BIO_ROWS` (ADR 0074). Det STERKESTE signalet er Poore & Nemecek-produktet
 * (en varekategori, og avskoging er nettopp varedrevet): soya/palme → very_high; kaffe/kakao/
 * drøvtygger → high; øvrige animalske (fôr, indirekte) → moderate; tempererte plantevekster → low.
 * Uten produkt faller den tilbake på navne-nøkkelord og kategori. Best-effort kvalitetsgate:
 * returnerer `undefined` når ingenting passer trygt (→ manuell review, ikke en gjettet tier).
 */

/** Grunnlaget for et trinn, når det ikke er DeDuCE-rangeringen alene. */
const BiodiversityBasis = z.object({
  /** Hvorfor trinnet er valgt. Uten den brukes trinnets faste tekst. */
  rationale: z.string().min(1).optional(),
  /** Kilden trinnet bygger på. Uten den er det DeDuCE. */
  source: z.enum(["poore-nemecek", "agribalyse"]).optional(),
});

/** Én auto-hentet biodiversitets-mapping – validerer `acquired-biodiversity-selection.json`. */
export const BiodiversitySelectionSchema = BiodiversityBasis.extend({
  ingredientId: z.string().min(1),
  risk: z.enum(["very_high", "high", "moderate", "low", "negligible"]),
  /** Råvaren risikoen knyttes til (for sporbarhet i claim-teksten). */
  commodity: z.string().min(1),
});
export type BiodiversitySelection = z.infer<typeof BiodiversitySelectionSchema>;

export interface BiodiversitySuggestion extends z.infer<typeof BiodiversityBasis> {
  risk: DeforestationRisk;
  commodity: string;
}

// P&N-produkt → (risiko, vare). HELE den faste snapshot-listen er klassifisert eksplisitt: kjente
// avskogingsdrivere (soya/palme/kaffe/kakao/drøvtygger) og animalske (fôr, indirekte), og tempererte
// lav-risiko-plantevekster (LOW_PRODUCTS under). Banan og rørsukker er vurdert av Kunnskap (#805).
// Cassava er ikke vurdert og er bevisst UTELATT → `undefined` → manuell review. «low» skal aldri gjettes –
// derfor er defaulten review, ikke low (code-review).
const PRODUCT_RISK: Readonly<Record<string, BiodiversitySuggestion>> = {
  Tofu: { risk: "very_high", commodity: "soya" },
  "Soybean Oil": { risk: "very_high", commodity: "soya" },
  Soymilk: { risk: "very_high", commodity: "soya" },
  "Palm Oil": { risk: "very_high", commodity: "palmeolje" },
  Coffee: { risk: "high", commodity: "kaffe (tropisk)" },
  "Dark Chocolate": { risk: "high", commodity: "kakao (tropisk)" },
  "Bovine Meat (beef herd)": { risk: "high", commodity: "storfe (beite/avskoging)" },
  "Bovine Meat (dairy herd)": { risk: "high", commodity: "storfe (beite/avskoging)" },
  "Lamb & Mutton": { risk: "high", commodity: "sau/lam (beite)" },
  Milk: { risk: "moderate", commodity: "melk (storfe, soyafôr indirekte)" },
  Cheese: { risk: "moderate", commodity: "ost (storfe, soyafôr indirekte)" },
  Eggs: { risk: "moderate", commodity: "egg (soyafôr, indirekte)" },
  "Fish (farmed)": { risk: "moderate", commodity: "oppdrettsfisk (soyafôr, indirekte)" },
  "Crustaceans (farmed)": { risk: "moderate", commodity: "oppdrett (fôr, indirekte)" },
  "Poultry Meat": { risk: "moderate", commodity: "fjørfe (soyafôr, indirekte)" },
  "Pig Meat": { risk: "moderate", commodity: "svin (soyafôr, indirekte)" },
  Bananas: {
    risk: "low",
    commodity: "banan (tropisk)",
    rationale: "0,6 % av avskogingen i DeDuCE, og per tonn omtrent som raps",
  },
  "Cane Sugar": {
    risk: "moderate",
    commodity: "rørsukker (tropisk)",
    rationale: "Arealbruksendring gir 1,25 kg CO2e per kg i Poore & Nemecek, mellom egg og svin",
    source: "poore-nemecek",
  },
};

// Tempererte / lav-avskogingsrisiko plantevekster (resten av snapshot-listen). Eksplisitt opplistet
// så vi ikke gjetter «low» for ukjente/utelatte produkter.
const LOW_PRODUCTS: ReadonlySet<string> = new Set([
  "Apples",
  "Barley (Beer)",
  "Beet Sugar",
  "Berries & Grapes",
  "Brassicas",
  "Citrus Fruit",
  "Groundnuts",
  "Maize (Meal)",
  "Nuts",
  "Oatmeal",
  "Olive Oil",
  "Onions & Leeks",
  "Other Fruit",
  "Other Pulses",
  "Other Vegetables",
  "Peas",
  "Potatoes",
  "Rapeseed Oil",
  "Rice",
  "Root Vegetables",
  "Sunflower Oil",
  "Tomatoes",
  "Wheat & Rye (Bread)",
  "Wine",
]);

/** Avokado har egen regel: både kategorien og P&N-produktet ville gitt lav risiko (#805). */
const AVOCADO: BiodiversitySuggestion = {
  risk: "moderate",
  commodity: "avokado (tropisk)",
  rationale: "0,4 % av avskogingen i DeDuCE, mest i eksportland. Per tonn ca. ti ganger banan",
};

/** Cashew er tropisk, mens P&N-produktet «Nuts» og nøttekategorien gjelder tempererte nøtter (#935). */
const CASHEW: BiodiversitySuggestion = {
  risk: "high",
  commodity: "cashewnøtter (tropisk)",
  rationale: "0,4 % av avskogingen i DeDuCE, mest i Vest-Afrika. Per tonn omtrent som kaffe",
};

/** Varer med egen regel på navnet. De går foran P&N-produktet, som er en samlekategori. */
const NAME_RULES: ReadonlyArray<readonly [RegExp, BiodiversitySuggestion]> = [
  [/\bavokado/, AVOCADO],
  [/\bcashew/, CASHEW],
];

// Nøkkelord (norsk) → (risiko, vare), brukt KUN når P&N-produkt ikke er kjent. Avskogings-stammene
// matches som PREFIKS for å fange sammensatte ord («soyabønner», «palmeolje», «sjokoladekake»); korte
// kjøtt-ord må være avgrensede ord, ellers ville «saus»/«lampe» bommet. Kjøtt-ordene er bøynings-
// tolerante (ADR 0091): «sau»→«sauer», «lam»→«lammet», «okse»→«okser», «ku»→«kuer» – men avgrenset, så
// «saus»/«lampe» fortsatt IKKE treffer (`s`/`pe` er ikke bøyningsendelser etter `sau`/`lam` slik at
// hele ordet dekkes). Flagget skiller PREFIKS- fra BØYNINGS-ledd.
const KEYWORD_RISK: ReadonlyArray<
  readonly [string, DeforestationRisk, string, "prefix" | "inflected"]
> = [
  ["soya|tofu|tempeh|edamame|miso|plantebasert", "very_high", "soya", "prefix"],
  ["palme", "very_high", "palmeolje", "prefix"],
  ["kakao|sjokolade", "high", "kakao (tropisk)", "prefix"],
  ["kaffe", "high", "kaffe (tropisk)", "prefix"],
  ["storfe|biff|oksekjøtt|okse|ku|kalv|lam|sau", "high", "drøvtygger (beite/fôr)", "inflected"],
];

// Diakritikk-foldede mønstre (ADR 0086/0091): ASCII-slugger («oksekjott») skal treffe samme regel som
// det aksentuerte navnet («oksekjøtt»), og kjøtt-ord skal treffe sine norske bøyninger. Stammene
// foldes (én gang) før de pakkes; prefiks-ledd får ingen avslutning, bøynings-ledd får
// `<bøyning>` (NORWEGIAN_INFLECTION_SUFFIX, ender på `\b`). Søkenavnet foldes per kall.
const FOLDED_KEYWORD_RISK: ReadonlyArray<readonly [RegExp, DeforestationRisk, string]> =
  KEYWORD_RISK.map(([stems, risk, commodity, mode]) => {
    const folded = foldDiacritics(stems);
    const source =
      mode === "prefix" ? `\\b(?:${folded})` : `\\b(?:${folded})${NORWEGIAN_INFLECTION_SUFFIX}`;
    return [new RegExp(source), risk, commodity] as const;
  });

// Fallback per ingredienskategori. Animalske → moderate (fôr, indirekte); tempererte plantevekster
// → low. Krydder/urter og «annet» er for usikre → undefined (review).
const CATEGORY_RISK: Partial<Record<IngredientCategory, BiodiversitySuggestion>> = {
  meieri: { risk: "moderate", commodity: "meieri (storfe, soyafôr indirekte)" },
  egg: { risk: "moderate", commodity: "egg (soyafôr, indirekte)" },
  fisk_skalldyr: { risk: "moderate", commodity: "oppdrett (soyafôr, indirekte)" },
  kjøtt: { risk: "moderate", commodity: "kjøtt (soyafôr, indirekte)" },
  korn: { risk: "low", commodity: "korn (temperert)" },
  grønnsak: { risk: "low", commodity: "grønnsak (temperert)" },
  frukt: { risk: "low", commodity: "frukt (temperert)" },
  belgfrukt: { risk: "low", commodity: "belgvekster (temperert)" },
  nøtter_frø: { risk: "low", commodity: "nøtter/frø (temperert)" },
  fett_olje: { risk: "low", commodity: "vegetabilsk olje (temperert)" },
};

/** Tropiske varer og blandinger der oljen er ukjent: kategorien kan ikke si at risikoen er lav (#1112). */
const NO_CATEGORY_FALLBACK = /\b(?:kokos|margarin|bremykt|brelett|matfett|matlagingsfett|frityr)/;
/** Smør og ghee ligger blant spisefettet i Matvaretabellen, men er ikke planteolje. */
const DAIRY_FAT = new RegExp(`\\b(?:smor|ghee)${NORWEGIAN_INFLECTION_SUFFIX}`);

/**
 * @param pooreNemecekProduct det allerede valgte P&N-produktet (sterkest signal; anbefalt).
 */
export function suggestBiodiversityRisk(
  ingredientName: string,
  category?: IngredientCategory,
  pooreNemecekProduct?: string,
): BiodiversitySuggestion | undefined {
  // Diakritikk-folde søkenavn + mønstre (ADR 0086-oppfølging) så ASCII-slugger treffer aksentregler.
  const normalized = foldDiacritics(ingredientName.toLowerCase().normalize("NFC"));
  // P&N legger avokado og cashew i samlekategorier med lav risiko, så navnet går foran (#805, #935).
  const named = NAME_RULES.find(([pattern]) => pattern.test(normalized));
  if (named) return named[1];
  // Ellers sterkest: kjent P&N-produkt. Eksplisitt klassifisert (drivere/animalske), ellers low-listen,
  // ellers `undefined` (usikkert produkt → review – «low» gjettes aldri).
  if (pooreNemecekProduct !== undefined) {
    const explicit = PRODUCT_RISK[pooreNemecekProduct];
    if (explicit) return explicit;
    if (LOW_PRODUCTS.has(pooreNemecekProduct)) {
      return { risk: "low", commodity: "temperert/lav-risiko plantevekst" };
    }
    return undefined;
  }
  for (const [pattern, risk, commodity] of FOLDED_KEYWORD_RISK) {
    if (pattern.test(normalized)) return { risk, commodity };
  }
  const unsafe =
    NO_CATEGORY_FALLBACK.test(normalized) ||
    (category === "fett_olje" && DAIRY_FAT.test(normalized));
  if (category && !unsafe) {
    const fallback = CATEGORY_RISK[category];
    if (fallback) return fallback;
  }
  return undefined;
}
