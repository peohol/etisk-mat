import type { IngredientCategory } from "./ingredient";
import type { WelfareSourceAnimal } from "./welfareSource";

/**
 * Hvorfor kildedyret er feil for kategorien, eller null når det kan brukes (#760). Kjøtt og melk fra storfe
 * har hver sin velferdsrubrikk: over halve kjøttvekten kommer fra okser, som lever annerledes enn melkekyr.
 */
export function welfareAnimalRejection(
  category: IngredientCategory | undefined,
  sourceAnimal: WelfareSourceAnimal,
): string | null {
  if (category === undefined) return null;
  if (sourceAnimal === "melkeku" && category === "kjøtt") {
    return "Melkeku gjelder bare melk og meierivarer, ikke kjøtt. Er dette storfekjøtt, bruk storfe.";
  }
  if (sourceAnimal === "storfe" && category !== "kjøtt") {
    return "Storfe gjelder bare kjøtt. Er varen laget av kumelk, bruk melkeku.";
  }
  return null;
}
