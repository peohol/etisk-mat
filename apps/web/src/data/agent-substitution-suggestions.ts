import generated from "./agent-substitution-suggestions.generated.json";

/**
 * Leser de innebakte agent-substitusjonsforslagene (ADR 0124/0140, spor A).
 *
 * Agent-håndtrykket (`pnpm agent substitutions`) skriver validerte forslag til
 * `data/pipeline/agent/substitutions/`, og `sync:substitution-suggestions` baker dem inn som
 * `agent-substitution-suggestions.generated.json`. Dette modulen leser bundlet og knytter hvert
 * forslag til den VISTE oppskriften (linjeposisjon → linjenavn) + løser alternativ-navn, så
 * admin-review-UI-et kan vise og godkjenne dem. Et forslag som ikke matcher en vist oppskrift, eller
 * peker på en linjeposisjon utenfor den, merkes `invalid` (vises ikke som godkjennbart).
 */

/** Ett alternativ i et agent-forslag (modell-vurdering – ingen egen kilde, ADR 0124). */
export interface AgentSuggestionAlternative {
  ingredientId: string;
  ratio?: number;
  note?: string;
}

/** Ett forslag for én oppskriftslinje, slik det ble bakt inn fra agent-kjøringen. */
export interface AgentSuggestion {
  recipeIngredientPosition: number;
  alternatives: AgentSuggestionAlternative[];
  rationale?: string;
  confidence: number;
}

/** Én bundlet agent-kjøring: forslagene for én oppskrift + sporbarhet til kjøringen. */
export interface AgentSuggestionEntry {
  key: string;
  recipeId: string;
  recipeTitle: string;
  provenanceRunId: string;
  suggestions: AgentSuggestion[];
}

/** Et forslag beriket for visning + godkjenning (linjenavn + alternativ-navn løst). */
export interface ResolvedAgentSuggestion {
  recipeId: string;
  recipeTitle: string;
  provenanceRunId: string;
  position: number;
  /** Navnet på linjen forslaget gjelder (fra den viste oppskriften), eller null når posisjonen er ugyldig. */
  lineName: string | null;
  alternatives: { ingredientId: string; name: string; ratio?: number; note?: string }[];
  rationale?: string;
  confidence: number;
  /** Forslaget kan godkjennes: oppskriften vises og posisjonen finnes i den. */
  valid: boolean;
  /** Forslaget er ALLEREDE godkjent/lagret (samme kjøring + linje finnes i DB) – ikke godkjennbart igjen. */
  alreadyApplied: boolean;
  suggestion: AgentSuggestion;
}

/** Nøkkel for et allerede lagret forslag: oppskrift + linje + kjøring (idempotens på tvers av økter). */
export function appliedSuggestionKey(
  recipeId: string,
  position: number,
  provenanceRunId: string,
): string {
  return `${recipeId}:${position}:${provenanceRunId}`;
}

/** Den viste oppskriften forslag knyttes mot (id + antall linjer + linjenavn). */
export interface DisplayRecipeLines {
  lineNames: string[];
}

/** Returnerer de rå, innebakte agent-forslagene (kjøringene). */
export function loadAgentSubstitutionEntries(): AgentSuggestionEntry[] {
  const source = generated as { entries?: AgentSuggestionEntry[] };
  return Array.isArray(source.entries) ? source.entries : [];
}

/**
 * Ren resolver: beriker hvert bundlet forslag med linjenavn (fra den viste oppskriften) og
 * alternativ-navn (fra korpuset), og markerer om det kan godkjennes. Ingen I/O – testbar.
 */
export function resolveAgentSuggestions(
  entries: AgentSuggestionEntry[],
  recipesById: ReadonlyMap<string, DisplayRecipeLines>,
  ingredientNameById: ReadonlyMap<string, string>,
  appliedKeys: ReadonlySet<string> = new Set(),
): ResolvedAgentSuggestion[] {
  const resolved: ResolvedAgentSuggestion[] = [];
  for (const entry of entries) {
    const recipe = recipesById.get(entry.recipeId);
    for (const suggestion of entry.suggestions) {
      const lineName =
        recipe && suggestion.recipeIngredientPosition < recipe.lineNames.length
          ? (recipe.lineNames[suggestion.recipeIngredientPosition] ?? null)
          : null;
      const alreadyApplied = appliedKeys.has(
        appliedSuggestionKey(
          entry.recipeId,
          suggestion.recipeIngredientPosition,
          entry.provenanceRunId,
        ),
      );
      resolved.push({
        recipeId: entry.recipeId,
        recipeTitle: entry.recipeTitle,
        provenanceRunId: entry.provenanceRunId,
        position: suggestion.recipeIngredientPosition,
        lineName,
        alternatives: suggestion.alternatives.map((alternative) => ({
          ingredientId: alternative.ingredientId,
          name: ingredientNameById.get(alternative.ingredientId) ?? alternative.ingredientId,
          ...(alternative.ratio !== undefined ? { ratio: alternative.ratio } : {}),
          ...(alternative.note !== undefined ? { note: alternative.note } : {}),
        })),
        ...(suggestion.rationale !== undefined ? { rationale: suggestion.rationale } : {}),
        confidence: suggestion.confidence,
        valid: recipe !== undefined && lineName !== null,
        alreadyApplied,
        suggestion,
      });
    }
  }
  return resolved;
}
