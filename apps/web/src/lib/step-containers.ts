import type { EquipmentGroup, RecipeStep } from "@etisk-mat/domain";
import { completeEquipmentList, groupEquipment } from "@etisk-mat/domain";

/** Distinkte beholder-etiketter i innførings-rekkefølge (til utstyrsoversikten). */
export function distinctContainerLabels(steps: readonly RecipeStep[]): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const step of steps) {
    for (const container of step.introducesContainers) {
      if (seen.has(container.id)) continue;
      seen.add(container.id);
      ordered.push(container.label);
    }
  }
  return ordered;
}

/**
 * Utstyrsoversikten for en oppskrift (#613): utstyrslista med beholderne fra stegene, hver ting én
 * gang, gruppert i faste kategorier. Samme oversikt på oppskriftssiden og i matlagingsmodusen.
 */
export function recipeEquipmentGroups(
  equipment: readonly string[],
  steps: readonly RecipeStep[],
): EquipmentGroup[] {
  return groupEquipment(completeEquipmentList(equipment, distinctContainerLabels(steps)));
}
