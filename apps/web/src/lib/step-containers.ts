import type { RecipeStep } from "@etisk-mat/domain";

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

/** Distinkte beholder-etiketter i innførings-rekkefølge (til utstyr-sjekklista). */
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
 * Beholder-etiketter som IKKE allerede står i den oppgitte utstyrslista (case-/mellomrom-insensitiv),
 * slik at «Finn frem utstyret»-sjekklista kan utfylles med beholderne uten å duplisere dem agenten
 * allerede har ført opp som utstyr (R8/R12, ADR 0052/0145).
 */
export function missingContainerLabels(
  steps: readonly RecipeStep[],
  equipment: readonly string[],
): string[] {
  const present = new Set(equipment.map((item) => item.trim().toLowerCase()));
  return distinctContainerLabels(steps).filter(
    (label) => !present.has(label.trim().toLowerCase()),
  );
}
