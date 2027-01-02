import type { FoodGroupRefinement } from "./foodGroupAlignment";

/**
 * Kuraterte matgruppe-FORFININGER per ingrediens (`kostrad-food-group-refinements@1.0.0`) –
 * informasjonen kostrådene krever, men som `IngredientCategory` ikke fanger: fullkorn vs. raffinert
 * korn, kjøtttype (rødt/bearbeidet/hvitt) og potet (utenfor «500 g frukt/grønt»-anbefalingen).
 *
 * Dette er DATA med provenans, ikke skåringslogikk. Verdiene er kuratert manuelt fra ingrediensens
 * identitet (deterministisk der Matvaretabellen bærer det, ellers åpenbart fra varenavnet) og bør
 * kvalitetssikres/utvides før produksjon (`isExampleData`-regimet). Kun ingredienser som TRENGER en
 * forfining står her; alle andre klassifiseres trygt fra kategorien alene (ukjent → nøytral, ADR 0108).
 *
 * Utvides ved å føye til en linje. Brukes av matgruppe-komponenten i `health@1.3.0` (formel-byttet er
 * et eget steg); selve aggregeringen er ren (`aggregateFoodGroupAlignment`).
 */
export const KOSTRAD_FOOD_GROUP_REFINEMENTS_VERSION = "kostrad-food-group-refinements@1.0.0";

export const KOSTRAD_FOOD_GROUP_REFINEMENTS: Readonly<Record<string, FoodGroupRefinement>> = {
  // Grønnsak-kategorien rommer potet, som Helsedirektoratet holder utenfor 500 g-anbefalingen.
  "ing-mvt-potet": { isPotato: true },
  // Korn: skill fullkorn fra raffinert (kostrådet gjelder fullkorn).
  "ing-mvt-bulgurgryn": { wholegrain: true },
  "ing-kokt-brun-ris": { wholegrain: true },
  "ing-mvt-loff": { wholegrain: false },
  "ing-hamburgerbrod": { wholegrain: false },
  // Kjøtt: fjørfe er hvitt kjøtt og teller ikke i grensen for rødt og bearbeidet kjøtt.
  "ing-kalkunkjottdeig": { meatType: "white" },
  "ing-kyllingkjottdeig": { meatType: "white" },
  "ing-entrecote": { meatType: "red" },
  "ing-kjottdeig": { meatType: "red" },
  // Saltet og røkt svin er bearbeidet kjøtt.
  "ing-rokt-svinenakke": { meatType: "processed" },
  "ing-kokt-bayonneskinke": { meatType: "processed" },
  "ing-bacon": { meatType: "processed" },
};

/** Slår opp forfiningen for én ingrediens (tom forfining hvis ingen er kuratert). */
export function foodGroupRefinementFor(ingredientId: string): FoodGroupRefinement {
  return KOSTRAD_FOOD_GROUP_REFINEMENTS[ingredientId] ?? {};
}
