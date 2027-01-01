import type { EvidenceValueUnit } from "@etisk-mat/domain";

/**
 * Referanseverdier for «% av anbefalt daglig inntak» (ADR 0102).
 *
 * Dette er DETERMINISTISK referansedata (transkribert fra en kilde, ikke produsert av en LLM, jf.
 * CLAUDE.md-prinsipp 9) som lar oss vise hvor stor andel av det anbefalte daglige inntaket en
 * næringsmengde utgjør – ved siden av den absolutte verdien. Referansen er Matvaretabellens
 * «anbefalt inntak», som igjen bygger på Helsedirektoratets «Referanseverdier for energi og
 * næringsstoffer» (Nordic Nutrition Recommendations 2023).
 *
 * MULTI-KATEGORI FRA START: verdiene er organisert som en liste av KATEGORIER (alder/kjønn/livsfase),
 * slik at brukeren etter hvert skal kunne velge hvilken kategori referanseverdiene tilpasses til. I
 * første omgang er kun «Generell (18–70 år)» fylt ut (DEFAULT). Nye kategorier legges til ved å føye
 * en `ReferenceIntakeCategory` til {@link REFERENCE_INTAKE_CATEGORIES} – ingen kodeendringer kreves
 * i konsumentene, som tar kategorien som parameter.
 *
 * Forbehold: tallene er manuelt transkribert (moderat sikkerhet – bør verifiseres mot kilden), og
 * referanser oppgitt som energiprosent-intervall (fett/karbo/protein) eller øvre grense (mettet fett,
 * tilsatt sukker, salt) er regnet om til gram ved kategoriens referanse-energinivå. «% av anbefalt
 * inntak» for slike stoffer skal leses som «andel av referansenivået/-grensen», ikke et mål man skal
 * fylle. Se docs/scoring/reference-intake-1.1.0.md.
 */

/**
 * Type referanse en daglig verdi representerer (for korrekt tolkning/forbehold i visningen):
 * - `RI`  anbefalt inntak (recommended intake)
 * - `AI`  tilstrekkelig inntak (adequate intake)
 * - `max` øvre anbefalt grense (f.eks. mettet fett, tilsatt sukker, salt) – «% av grensen»
 * - `energy` referanse-energinivå
 * - `interval` midtpunkt i et anbefalt energiprosent-intervall (fett/karbohydrat/protein)
 */
export type ReferenceKind = "RI" | "AI" | "max" | "energy" | "interval";

export interface NutrientReferenceValue {
  /** Daglig referanse i næringsstoffets fysiske enhet (kcal, kJ, g, mg, µg). */
  readonly amount: number;
  readonly kind: ReferenceKind;
  /** Kort norsk forbehold/utdyping (valgfri), f.eks. «øvre grense» eller «kjønnsavhengig (snitt)». */
  readonly note?: string;
}

export interface ReferenceIntakeCategory {
  /** Stabil id (brukes i URL/innstilling), f.eks. «general-18-70». */
  readonly id: string;
  /** Norsk visningsetikett, f.eks. «Generell (18–70 år)». */
  readonly label: string;
  /** Referanse-energinivå (kcal) kategorien bygger på – grunnlag for de E%-avledede makroene. */
  readonly referenceEnergyKcal: number;
  /**
   * Daglig referanse per næringsenhet. Manglende enhet = ingen %-visning for det stoffet (vi
   * antar ALDRI en referanse vi ikke har). Nøklene er domenets `EvidenceValueUnit`, så de matcher
   * enhetene næringsradene allerede er bygget med.
   */
  readonly values: Partial<Record<EvidenceValueUnit, NutrientReferenceValue>>;
}

export interface ReferencePercentResult {
  /** Andel av referanseverdien i prosent (kan være > 100). */
  readonly percent: number;
  /** Referanseverdien som ble brukt (for forbehold/forklaring). */
  readonly reference: NutrientReferenceValue;
}

/**
 * Andelen `amount` (i næringsstoffets fysiske enhet) utgjør av den daglige referanseverdien for
 * `unit` i `category`. Ren funksjon. Returnerer `null` når kategorien ikke har en referanse for
 * enheten, eller når inndata ikke er et gyldig ikke-negativt tall – da vises ingen prosent.
 */
export function percentOfReferenceIntake(
  unit: EvidenceValueUnit,
  amountInPhysicalUnit: number,
  category: ReferenceIntakeCategory,
): ReferencePercentResult | null {
  const reference = category.values[unit];
  if (!reference || reference.amount <= 0) return null;
  if (!Number.isFinite(amountInPhysicalUnit) || amountInPhysicalUnit < 0) return null;
  return { percent: (amountInPhysicalUnit / reference.amount) * 100, reference };
}

/**
 * Runder `value` til `digits` gjeldende siffer (significant figures). Speiler bevisst
 * `roundToSignificantDigits` i apps/web/src/lib/format-quantity.ts (samme algoritme): denne lavere
 * pakken kan ikke importere app-laget, og prosentkolonnen skal rundes med NØYAKTIG samme regel som de
 * absolutte næringstallene (repo-eier-ønske: «to gjeldende siffer»). Eksponent-trikset i streng gir
 * forutsigbar «halvveis»-avrunding (9,95 → 10) uten flyttalls-støy; 0/ikke-endelige tall returneres urørt.
 */
function roundToSignificantDigits(value: number, digits = 2): number {
  if (!Number.isFinite(value) || value === 0) return value;
  const magnitude = Math.floor(Math.log10(Math.abs(value)));
  const power = digits - 1 - magnitude;
  return Number(`${Math.round(Number(`${value}e${power}`))}e${-power}`);
}

/**
 * Formaterer en prosentandel til «to gjeldende siffer» med norsk desimalkomma («4,2 %», «35 %»,
 * «1100 %») – samme avrundingsregel som de absolutte næringstallene. En liten, men positiv andel
 * vises som «<1 %» (aldri «0 %», som ville sett ut som ingenting). Tom streng for ugyldige/negative
 * tall. Brukes likt av oppskrifts- og ingrediensvisningen.
 */
export function formatReferencePercent(percent: number): string {
  if (!Number.isFinite(percent) || percent < 0) return "";
  if (percent > 0 && percent < 1) return "<1 %";
  return `${String(roundToSignificantDigits(percent, 2)).replace(".", ",")} %`;
}

// --- Kategoridata -----------------------------------------------------------------------------
// Kilde: Matvaretabellen «anbefalt inntak» / Helsedirektoratet «Referanseverdier for energi og
// næringsstoffer» (NNR 2023). Manuelt transkribert (moderat sikkerhet). Makroer oppgitt som
// energiprosent-intervall er regnet om ved referanse-energinivået (se hver `note`). For
// kjønnsavhengige mikronæringsstoffer brukes ett representativt voksenanslag (note: «kjønnssnitt»).

/**
 * «Generell (18–70 år)» – voksen referanseperson. Energi 2250 kcal (Helsedirektoratets vanlige
 * referansenivå for en voksen; NNR/Helsedir oppgir ikke ett tall for kategorien). Makrogram er
 * avledet ved dette nivået: fett 32,5 E%, mettet fett <10 E% (grense), karbohydrat 52,5 E%, tilsatt
 * sukker <10 E% (grense), protein 15 E%. Salt = Helsedirektoratets råd (høyst 5,75 g/dag). Fiber =
 * norsk kostråd (~3 g/MJ). Mikronæring = NNR 2023 RI/AI for voksne; der kvinner/menn skiller seg
 * brukes ett kjønnssnitt (begge tall i `note`). Verdiene er manuelt transkribert (moderat sikkerhet).
 */
const GENERAL_18_70: ReferenceIntakeCategory = {
  id: "general-18-70",
  label: "Generell (18–70 år)",
  referenceEnergyKcal: 2250,
  values: {
    kcal: { amount: 2250, kind: "energy", note: "referanse-energinivå for voksne" },
    kJ: { amount: 9420, kind: "energy", note: "referanse-energinivå for voksne" },
    // Makroer – avledet fra referanse-energinivået (E% → gram), kilde Helsedirektoratet.
    g_protein: { amount: 84, kind: "interval", note: "15 E% (anbefalt 10–20 E%)" },
    g_fat: { amount: 81, kind: "interval", note: "32,5 E% (anbefalt 25–40 E%)" },
    g_saturated_fat: { amount: 25, kind: "max", note: "øvre grense, <10 E%" },
    g_carbohydrate: { amount: 295, kind: "interval", note: "52,5 E% (anbefalt 45–60 E%)" },
    // Sukker: TOTALT sukker måles mot EU-referanseinntaket for sukker (90 g/dag, Forordning (EF)
    // 1169/2011) – den daglige referansen for sukker som brukes på matvareetiketter, uavhengig av om
    // sukkeret er naturlig eller tilsatt (det er totalen som er avgjørende). TILSATT sukker beholder
    // den strammere NNR-grensen (<10 E%) for matvarene som har et eget tall for det.
    g_total_sugar: {
      amount: 90,
      kind: "max",
      note: "EU-referanseinntak for sukker (totalt), 90 g/dag",
    },
    g_sugar: { amount: 90, kind: "max", note: "EU-referanseinntak for sukker (totalt), 90 g/dag" },
    g_added_sugar: { amount: 56, kind: "max", note: "tilsatt sukker, NNR <10 E%" },
    g_fiber: { amount: 30, kind: "RI", note: "norsk kostråd, ~3 g/MJ (kjønnssnitt ~25–35 g/dag)" },
    g_salt: {
      amount: 5.75,
      kind: "max",
      note: "Helsedirektoratet, høyst 5,75 g/dag (2,3 g natrium)",
    },
    // Mikronæringsstoffer – RI/AI for voksne (NNR 2023). Kjønnsavhengige verdier som ett kjønnssnitt.
    mg_iron: {
      amount: 12,
      kind: "RI",
      note: "kjønnssnitt (menn/ikke-menstruerende 9 / menstruerende 15 mg)",
    },
    mg_zinc: { amount: 11, kind: "RI", note: "kjønnssnitt (kvinner 10 / menn 13 mg)" },
    mg_calcium: { amount: 950, kind: "RI" },
    mg_magnesium: { amount: 325, kind: "AI", note: "kjønnssnitt (kvinner 300 / menn 350 mg)" },
    mg_potassium: { amount: 3500, kind: "AI" },
    µg_folate: { amount: 330, kind: "RI" },
    µg_b12: { amount: 4, kind: "AI" },
    µg_vitamin_d: { amount: 10, kind: "RI", note: "20 µg for voksne over 75 år" },
    mg_vitamin_c: { amount: 100, kind: "RI", note: "kjønnssnitt (kvinner 95 / menn 110 mg)" },
    mg_vitamin_e: { amount: 10.5, kind: "AI", note: "kjønnssnitt (kvinner 10 / menn 11 mg α-TE)" },
    // Referansen er i RE, så innholdet må også være i RE. RAE gir omtrent halvparten for grønnsaker (#846).
    µg_vitamin_a_re: {
      amount: 750,
      kind: "RI",
      note: "kjønnssnitt (kvinner 700 / menn 800 µg RE)",
    },
    µg_iodine: { amount: 150, kind: "AI" },
    µg_selenium: { amount: 80, kind: "AI", note: "kjønnssnitt (kvinner 75 / menn 90 µg)" },
  },
};

/** Alle referansekategorier. Første element er gjeldende standard (se {@link DEFAULT_REFERENCE_CATEGORY_ID}). */
export const REFERENCE_INTAKE_CATEGORIES: readonly ReferenceIntakeCategory[] = [GENERAL_18_70];

/** Id-en til standardkategorien som brukes inntil brukeren kan velge selv. */
export const DEFAULT_REFERENCE_CATEGORY_ID = GENERAL_18_70.id;

/** Slår opp en kategori på id. Returnerer standardkategorien når id mangler/ikke finnes. */
export function referenceCategoryById(id?: string): ReferenceIntakeCategory {
  if (id) {
    const found = REFERENCE_INTAKE_CATEGORIES.find((category) => category.id === id);
    if (found) return found;
  }
  return GENERAL_18_70;
}

/** Standard referansekategori («Generell (18–70 år)»). */
export const DEFAULT_REFERENCE_CATEGORY = GENERAL_18_70;
