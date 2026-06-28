import type { IngredientCategory } from "@etisk-mat/domain";
import { kostradAnchor, type KostradDirection } from "./kostradAnchors";

/**
 * Matgruppe-samsvar med kostrådene – den rene avbildningen for den vedtatte matgruppe-komponenten i
 * helseskåren (`health@1.3.0`, ADR 0108; vedtatt vekt 10 %). FORELØPIG og frittstående: dette laget
 * KLASSIFISERER en ingrediens til en kostråd-matgruppe og gir et samsvars-signal i `[1, 100]` (høyere
 * = bedre kostråd-samsvar). Det er ENNÅ IKKE koblet inn i selve helse-formelen – formel-byttet (med
 * re-skåring) er et eget, senere steg. Ingen publisert skår endres av denne fila.
 *
 * Designprinsipper (ADR 0108):
 *  - RETNINGEN per matgruppe er kildebelagt (kostrådene; se `kostradAnchors.ts`).
 *  - STØRRELSEN er en ORDINAL, guideline-forankret skala (ikke falsk presisjon avledet av et tall):
 *    rekkefølgen er bekreftet av repo-eier, og de eksakte båndverdiene er kalibrerbare og
 *    sanity-sjekkes mot Matvaretabellen-korpuset før formel-byttet.
 *  - ORTOGONAL til sammensetnings­modellen: salt/sukker telles IKKE her (de straffes i `health@1.2.1`).
 *    Denne komponenten vurderer kun MATVAREVALGET (hvilken matgruppe), ikke næringstallene.
 *  - Manglende info gjettes ikke til det verste/beste: ukjent kjøtttype → nøytral + lav sikkerhet.
 */

export const FOOD_GROUP_ALIGNMENT_VERSION = "food-group-alignment@1.0.0";

/** Vedtatt vekt for matgruppe-komponenten i helseskåren (D-slottet, ADR 0108). */
export const FOOD_GROUP_ALIGNMENT_WEIGHT = 10;

/** Kostråd-matgruppene matgruppe-komponenten kjenner. */
export type KostradFoodGroup =
  | "vegetables_fruit_berries"
  | "legumes"
  | "wholegrain"
  | "fish_seafood"
  | "nuts_seeds"
  | "neutral"
  | "red_meat"
  | "processed_meat";

/**
 * Ordinal samsvars-skala per matgruppe, `[1, 100]`. Rekkefølgen er repo-eier-bekreftet (ADR 0108):
 * belgvekster sterkest opp, bearbeidet kjøtt sterkest ned, nøytral = 50. Båndverdiene er FORELØPIGE
 * og kalibrerbare (sanity-sjekkes mot korpuset før formel-byttet). Endres her, ett sted.
 */
export const FOOD_GROUP_ALIGNMENT_VALUE: Readonly<Record<KostradFoodGroup, number>> = {
  legumes: 95,
  vegetables_fruit_berries: 88,
  fish_seafood: 85,
  wholegrain: 82,
  nuts_seeds: 75,
  neutral: 50,
  red_meat: 35,
  processed_meat: 12,
};

/** Norske etiketter for forklaringen. */
export const FOOD_GROUP_LABELS_NB: Readonly<Record<KostradFoodGroup, string>> = {
  vegetables_fruit_berries: "grønnsaker, frukt og bær",
  legumes: "belgvekster",
  wholegrain: "fullkorn",
  fish_seafood: "fisk og sjømat",
  nuts_seeds: "nøtter og frø",
  neutral: "nøytral matgruppe",
  red_meat: "rødt kjøtt",
  processed_meat: "bearbeidet kjøtt",
};

/**
 * Forfininger `IngredientCategory` ikke fanger, men kostrådene krever. Begge er data med provenans
 * (deterministisk fra Matvaretabellen der mulig, ellers kuratert) – ikke LLM-gjetting.
 */
export interface FoodGroupRefinement {
  /** Sant hvis korn-/bakevaren er FULLKORN (ellers regnes korn som nøytral, ikke fullkorn-positiv). */
  readonly wholegrain?: boolean;
  /** Kjøtttype: kostrådene skiller rødt (begrenses), bearbeidet (minst mulig) og hvitt (nøytralt). */
  readonly meatType?: "red" | "white" | "processed";
  /**
   * Sant hvis grønnsaken er POTET. Helsedirektoratet ekskluderer eksplisitt poteter fra «500 g frukt/
   * grønt»-anbefalingen, så potet regnes som nøytral stivelses­vare, ikke som oppmuntret grønnsak.
   */
  readonly isPotato?: boolean;
}

export interface FoodGroupAlignment {
  readonly group: KostradFoodGroup;
  /** Samsvarsverdi `[1, 100]` (høyere = bedre kostråd-samsvar). */
  readonly value: number;
  /** Retning utledet av verdien mot nøytral (50). */
  readonly direction: KostradDirection;
  /** Klassifiseringssikkerhet `[0, 1]` (lav når en nødvendig forfining mangler). */
  readonly confidence: number;
  /** Klartekst-forklaring. */
  readonly note: string;
  /** Kostråd-anker-nøkkelen signalet bygger på (når ikke nøytral), for sporbarhet. */
  readonly anchorKey?: string;
}

function direction(value: number): KostradDirection {
  if (value > 50) return "encouraged";
  if (value < 50) return "limited";
  return "neutral";
}

function alignment(
  group: KostradFoodGroup,
  confidence: number,
  extra?: string,
): FoodGroupAlignment {
  const value = FOOD_GROUP_ALIGNMENT_VALUE[group];
  const anchorKey = group === "neutral" ? undefined : group;
  const anchor = anchorKey ? kostradAnchor(anchorKey) : undefined;
  const base = `${FOOD_GROUP_LABELS_NB[group]} → ${value}/100`;
  const dir = direction(value);
  const dirText =
    dir === "encouraged"
      ? "oppmuntret i kostrådene"
      : dir === "limited"
        ? "begrenses i kostrådene"
        : "verken fremhevet eller begrenset";
  const note = [base, dirText, anchor ? `(${anchor.target})` : undefined, extra]
    .filter((s): s is string => Boolean(s))
    .join("; ");
  return { group, value, direction: dir, confidence, note, anchorKey };
}

/** Én ingrediens' bidrag til rettens massevektede matgruppe-signal. */
export interface FoodGroupMassPart {
  /** Matgruppe-samsvar for ingrediensen `[1, 100]`. */
  readonly value: number;
  /** Ingrediensens masse i retten (gram) – vekten i den massevektede aggregeringen. */
  readonly massGrams: number;
  /** Klassifiseringssikkerhet `[0, 1]`. */
  readonly confidence: number;
}

export interface AggregatedFoodGroupAlignment {
  /** Massevektet matgruppe-signal `[1, 100]` (null hvis ingen masse). */
  readonly value: number | null;
  /** Massevektet klassifiseringssikkerhet `[0, 1]`. */
  readonly confidence: number;
  /** Andel av massen som faktisk ble klassifisert (mot total oppgitt masse). */
  readonly coverage: number;
}

/**
 * Massevektet aggregering av matgruppe-signalet over rettens ingredienser (ADR 0108, prinsipp 8 –
 * aldri et naivt snitt av ferdige ingrediensskårer). Vekter hver ingrediens' samsvarsverdi med massen
 * sin. Ren funksjon. `totalMassGrams` (når oppgitt) brukes til å rapportere dekning; ellers er
 * dekning 1.
 */
export function aggregateFoodGroupAlignment(
  parts: readonly FoodGroupMassPart[],
  totalMassGrams?: number,
): AggregatedFoodGroupAlignment {
  let massSum = 0;
  let weightedValue = 0;
  let weightedConfidence = 0;
  for (const part of parts) {
    if (part.massGrams <= 0) continue;
    massSum += part.massGrams;
    weightedValue += part.massGrams * part.value;
    weightedConfidence += part.massGrams * part.confidence;
  }
  if (massSum <= 0) return { value: null, confidence: 0, coverage: 0 };
  const denom = totalMassGrams !== undefined && totalMassGrams > 0 ? totalMassGrams : massSum;
  return {
    value: weightedValue / massSum,
    confidence: weightedConfidence / massSum,
    coverage: Math.min(1, massSum / denom),
  };
}

/**
 * Klassifiserer en ingrediens-kategori (+ valgfrie forfininger) til en kostråd-matgruppe og gir
 * samsvars-signalet. Ren funksjon. Salt/sukker er bevisst utenfor (sammensetnings­modellens domene).
 */
export function mapFoodGroupAlignment(
  category: IngredientCategory,
  refinement: FoodGroupRefinement = {},
): FoodGroupAlignment {
  switch (category) {
    case "grønnsak":
      // Potet er IKKE med i «500 g frukt/grønt»-anbefalingen (Helsedir) – nøytral stivelsesvare.
      return refinement.isPotato === true
        ? alignment(
            "neutral",
            1,
            "potet – utenfor «500 g frukt/grønt»-anbefalingen (Helsedir), nøytral",
          )
        : alignment("vegetables_fruit_berries", 1);
    case "frukt":
      return alignment("vegetables_fruit_berries", 1);
    case "belgfrukt":
      return alignment("legumes", 1);
    case "fisk_skalldyr":
      return alignment("fish_seafood", 1);
    case "nøtter_frø":
      return alignment("nuts_seeds", 1);
    case "korn":
    case "tørrvarer_bakevarer":
      // Kun FULLKORN er oppmuntret; raffinert korn er nøytralt. Uten flagg: nøytral (gjetter ikke).
      return refinement.wholegrain === true
        ? alignment("wholegrain", 1)
        : alignment(
            "neutral",
            refinement.wholegrain === false ? 1 : 0.5,
            "korntype/fullkorn ikke bekreftet – nøytral",
          );
    case "kjøtt":
      // Kostrådene skiller rødt/bearbeidet/hvitt. Uten kjøtttype: nøytral + lav sikkerhet (gjetter ikke
      // til verste utfall).
      switch (refinement.meatType) {
        case "processed":
          return alignment("processed_meat", 1);
        case "red":
          return alignment("red_meat", 1);
        case "white":
          return alignment("neutral", 1, "hvitt kjøtt – nøytralt i v1");
        default:
          return alignment(
            "neutral",
            0.3,
            "kjøtttype ukjent – nøytral (ingen antagelse om rødt/bearbeidet)",
          );
      }
    // Bevisst nøytrale i v1 (ADR 0108): meieri, egg, fett/olje, krydder/urter, sauser, annet.
    case "meieri":
    case "egg":
    case "fett_olje":
    case "krydder_urter":
    case "sauser_smakstilsetninger":
    case "annet":
      return alignment("neutral", 1);
    default: {
      // Uttømmende sjekk: nye kategorier må håndteres eksplisitt.
      const _exhaustive: never = category;
      return alignment("neutral", 0.5, `ukjent kategori (${String(_exhaustive)})`);
    }
  }
}
