// Ren sjekk av redaksjonens regler for hull (ADR 0184). Ingen database her, så den kan enhetstestes.
import { rulesGranting, type Clarification } from "@etisk-mat/domain";

/**
 * Gir en avgjort regel eksplisitt lov (`grants: ["fill_environment_hole"]` på det valgte svaret) til at
 * agenter fyller dette ærlige miljøhullet? Målet er hullet som `fill_gap`-oppgave, så en regel avgrenset
 * til andre oppgavetyper gir ingen lov. Svarteksten tolkes aldri.
 */
export function ruleAllowsEnvironmentHole(
  rules: readonly Clarification[],
  gap: { ingredientId: string; slug: string; category: string },
): boolean {
  return (
    rulesGranting(rules, "fill_environment_hole", {
      ingredientKeys: [gap.ingredientId, gap.slug],
      category: gap.category,
      dimension: "environment",
      taskKind: "fill_gap",
    }).length > 0
  );
}
