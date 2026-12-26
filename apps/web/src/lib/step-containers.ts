import type { EquipmentGroup, RecipeStep } from "@etisk-mat/domain";
import { completeEquipmentList, groupEquipment, isSameEquipment } from "@etisk-mat/domain";

/**
 * Rene hjelpere for å VISE navngitte mellomlagringsbeholdere koblet til steg (ADR 0145) i den
 * veiledede matlagingsmodusen. Beholderen får etikett DER den innføres (`introducesContainers`);
 * senere steg refererer den kun på `id` (`usesContainerIds`), så visningen må slå opp etiketten.
 *
 * Rene funksjoner (ingen I/O), delt mellom cook-siden (server) og cook-UI-et (klient via prop).
 */

/**
 * Bygger id→etikett for alle beholdere som INNFØRES i stegene. Første innføring vinner (konsistent med
 * `checkStepContainerConsistency`), slik at en (feilaktig) dobbelt-innføring ikke bytter etikett.
 */
export function containerLabelsById(steps: readonly RecipeStep[]): Record<string, string> {
  const labels: Record<string, string> = {};
  for (const step of steps) {
    for (const container of step.introducesContainers) {
      if (labels[container.id] === undefined) labels[container.id] = container.label;
    }
  }
  return labels;
}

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

/** Stegets utstyr uten beholderne som alt står i «Ha klart i»/«Hent fra» for steget. */
export function stepEquipmentWithoutContainers(
  step: RecipeStep,
  labelsById: Readonly<Record<string, string>>,
): string[] {
  const containers = [
    ...step.introducesContainers.map((container) => container.label),
    ...step.usesContainerIds.map((id) => labelsById[id] ?? id),
  ];
  return step.equipment.filter((name) => !containers.some((label) => isSameEquipment(name, label)));
}
