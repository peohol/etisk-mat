import type { RecipeStep } from "./recipeStep";

/**
 * Deterministisk konsistenssjekk for NAVNGITTE mellomlagringsbeholdere koblet til steg (ADR 0145,
 * siste punkt i Fase 8). Ren funksjon, ingen KI/nettverk – speiler mønsteret i `reviewIssueDetection`.
 *
 * Modellen (se `RecipeStep`): et forberedelsessteg INNFØRER en beholder (`introducesContainers`, med
 * etikett), og et senere tilberedingssteg HENTER FRA den (`usesContainerIds`, kun `id`). Denne
 * funksjonen verifiserer at koblingen henger sammen, slik at seksjonene Forberedelser/Tilbereding/
 * Utstyr/cook aldri motsier hverandre:
 *
 *  - `unknown_container`: et steg henter fra en beholder som ALDRI innføres (skrivefeil / manglende
 *    forberedelsessteg).
 *  - `used_before_introduced`: et steg henter fra en beholder som først innføres i et SENERE steg
 *    (høyere `order`) – brukeren ville hatt en tom beholder. Innføring + bruk i SAMME steg er greit.
 *  - `duplicate_introduction`: samme beholder-`id` innføres av to steg (tvetydig etikett/opphav).
 *  - `unused_container`: en innført beholder hentes aldri fra (etterlatt mise en place).
 *
 * Funksjonen bedømmer bare STRUKTUREN (id-koblingen), ikke fritekst-formuleringen. Tom/uten
 * beholder-felter ⇒ ingen funn (bakoverkompatibelt).
 */
export type ContainerConsistencyProblemKind =
  | "unknown_container"
  | "used_before_introduced"
  | "duplicate_introduction"
  | "unused_container";

export interface ContainerConsistencyProblem {
  kind: ContainerConsistencyProblemKind;
  /** Beholderen problemet gjelder. */
  containerId: string;
  /** Etikett der vi kjenner den (fra innføringen); ellers `undefined` (ukjent beholder). */
  label?: string;
  /** `order` på steget som utløser funnet (bruks-steget, eller innføringssteget for `unused`/`duplicate`). */
  stepOrder: number;
}

interface Introduction {
  label: string;
  order: number;
}

/** Sjekker beholder-konsistensen for ett stegsett. Returnerer funnene i `order`-rekkefølge. */
export function checkStepContainerConsistency(
  steps: readonly RecipeStep[],
): ContainerConsistencyProblem[] {
  const ordered = [...steps].sort((a, b) => a.order - b.order);

  // Første pass: registrer innføringer (og flagg duplikater ved første gjentakelse).
  const introductions = new Map<string, Introduction>();
  const problems: ContainerConsistencyProblem[] = [];
  for (const step of ordered) {
    for (const container of step.introducesContainers) {
      const existing = introductions.get(container.id);
      if (existing) {
        problems.push({
          kind: "duplicate_introduction",
          containerId: container.id,
          label: existing.label,
          stepOrder: step.order,
        });
        continue; // Behold den FØRSTE innføringen som referanse for bruks-sjekken.
      }
      introductions.set(container.id, { label: container.label, order: step.order });
    }
  }

  // Andre pass: sjekk hver bruk mot innføringene.
  const usedIds = new Set<string>();
  for (const step of ordered) {
    for (const containerId of step.usesContainerIds) {
      usedIds.add(containerId);
      const introduced = introductions.get(containerId);
      if (!introduced) {
        problems.push({ kind: "unknown_container", containerId, stepOrder: step.order });
        continue;
      }
      if (introduced.order > step.order) {
        problems.push({
          kind: "used_before_introduced",
          containerId,
          label: introduced.label,
          stepOrder: step.order,
        });
      }
    }
  }

  // Tredje pass: innførte beholdere som aldri hentes fra.
  for (const [containerId, introduced] of introductions) {
    if (!usedIds.has(containerId)) {
      problems.push({
        kind: "unused_container",
        containerId,
        label: introduced.label,
        stepOrder: introduced.order,
      });
    }
  }

  return problems.sort((a, b) => a.stepOrder - b.stepOrder);
}
