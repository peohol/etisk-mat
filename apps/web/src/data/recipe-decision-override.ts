/**
 * Redaktørens beslutning om en oppskrift til vurdering (ADR 0082/0148/0189). Vanlig «Godkjenn» er
 * avviklet: gaten publiserer selv alt uten blokkere. En godkjenning er derfor alltid en bevisst
 * menneskelig overstyring av publiseringskontrollen, og må være eksplisitt bedt om. Agenter kan aldri
 * godkjenne (review_recipe_decision lagrer bare forkasting).
 */
export type RecipeDecisionCheck =
  { ok: true; marker: string } | { ok: false; status: "approval_retired" };

export function checkRecipeDecision(input: {
  decision: "approved" | "rejected";
  overrideRequested: boolean;
  openBlockerCount: number;
}): RecipeDecisionCheck {
  if (input.decision === "rejected") return { ok: true, marker: "" };
  if (!input.overrideRequested) return { ok: false, status: "approval_retired" };
  const count = input.openBlockerCount;
  return {
    ok: true,
    marker:
      count > 0
        ? `[Overstyrte ${count} uløst${count === 1 ? " blokker" : "e blokkere"} ved publisering]`
        : "[Overstyrte publiseringskontrollen]",
  };
}
