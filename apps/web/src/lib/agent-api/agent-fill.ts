import type { EvidenceItem, IngredientWelfareSource } from "@etisk-mat/domain";
import { buildPooreNemecekEvidence } from "@etisk-mat/impact";

/**
 * Hvordan en agentfylling ser ut når den er lagret (ADR 0177, tillegg om «fyll hull»), og hvordan vi
 * kjenner den igjen. Ren logikk uten server-avhengigheter, så den kan enhetstestes. En underkjent fylling
 * fjernes bare når det som er lagret fortsatt er nøyaktig den – aldri data en redaktør har lagt inn eller endret.
 */

/** Merker agentvalget i bevisene, så det kan spores og kjennes igjen. */
export const AGENT_FILL_NOTE_PREFIX = "Valgt av agent: ";

export function agentEnvironmentEvidence(
  ingredientId: string,
  label: string,
  product: string,
  rationale: string,
): EvidenceItem[] {
  return buildPooreNemecekEvidence({ ingredientId, product, label, rationale }).map((item) => ({
    ...item,
    notes: `${item.notes ?? ""} ${AGENT_FILL_NOTE_PREFIX}${product}. ${rationale.trim()}`.trim(),
  }));
}

/**
 * Er klimatallene som er lagret for ingrediensen en agentfylling? Sant bare når det finnes bevis og ALLE
 * bærer agentmerknaden, så en redaktør aldri fjerner data et menneske har lagt inn via denne veien.
 */
export function isAgentEnvironmentFill(stored: readonly EvidenceItem[]): boolean {
  return (
    stored.length > 0 && stored.every((item) => (item.notes ?? "").includes(AGENT_FILL_NOTE_PREFIX))
  );
}

/** Samme fylling: nøyaktig de samme bevisene (id, tall, enhet og agentmerknad). Navnet kan ha endret seg. */
export function isSameAgentEnvironmentFill(
  stored: readonly EvidenceItem[],
  ingredientId: string,
  product: string,
  rationale: string,
): boolean {
  let expected: EvidenceItem[];
  try {
    expected = agentEnvironmentEvidence(ingredientId, "", product, rationale);
  } catch {
    return false;
  }
  const signature = (items: readonly EvidenceItem[]) =>
    items
      .map((item) => [item.id, item.value, item.valueUnit, item.notes ?? ""].join("|"))
      .sort()
      .join("\n");
  return stored.length === expected.length && signature(stored) === signature(expected);
}

export function isSameAgentWelfareFill(
  stored: Pick<IngredientWelfareSource, "sourceAnimal" | "rationale"> | undefined,
  sourceAnimal: string,
  rationale: string,
): boolean {
  return (
    stored !== undefined &&
    stored.sourceAnimal === sourceAnimal &&
    stored.rationale.trim() === rationale.trim()
  );
}
